from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from pydantic import ValidationError

from app.repositories import (
    CategoryRepository,
    InvalidCursorError,
    ProductQuery,
    ProductRepository,
    ProductSort,
)
from app.schemas import Page, Product, ProductCreate, ProductUpdate
from app.services.errors import (
    BusinessRuleError,
    ConflictError,
    InvalidReferenceError,
    InvalidRequestError,
    NotFoundError,
)

MAX_PAGE_SIZE = 100

# Counters that only backend processes (events, orders, review moderation) change.
_INITIAL_COUNTERS: dict[str, Any] = {
    "views": 0,
    "clicks": 0,
    "soldCount": 0,
    "ratingAvg": 0.0,
    "ratingCount": 0,
}


def compute_discount_percent(price_before: int, price_after: int) -> int:
    """``round((priceBefore - priceAfter) * 100 / priceBefore)``, rounding halves up.

    Integer arithmetic avoids float error and Python's round-half-to-even, so a
    0.5% discount shows as 1% rather than 0%.
    """
    if price_before <= 0:
        return 0
    discount = price_before - price_after
    return (discount * 200 + price_before) // (price_before * 2)


def _utcnow() -> datetime:
    return datetime.now(UTC)


class ProductService:
    """Product use cases for the storefront and the admin dashboard."""

    def __init__(
        self,
        products: ProductRepository,
        categories: CategoryRepository,
        *,
        clock: Callable[[], datetime] = _utcnow,
    ) -> None:
        self._products = products
        self._categories = categories
        self._clock = clock

    # --- Storefront -------------------------------------------------------

    def list_public(
        self,
        *,
        category_slug: str | None = None,
        featured: bool | None = None,
        sort: ProductSort = ProductSort.NEWEST,
        limit: int = 20,
        cursor: str | None = None,
    ) -> Page[Product]:
        """Active products only. Unknown category slugs are a 404."""
        category_id: str | None = None
        if category_slug is not None:
            category = self._categories.get_by_slug(category_slug)
            if category is None:
                raise NotFoundError("Category not found.")
            category_id = category.id

        # Only these combinations have composite indexes in firestore.indexes.json.
        if category_id is not None and featured is not None:
            raise InvalidRequestError("Filter by category or by featured, not both.")
        if featured is not None and sort is not ProductSort.NEWEST:
            raise InvalidRequestError("Featured products can only be sorted by newest.")
        if category_id is not None and sort is ProductSort.BEST_SELLING:
            raise InvalidRequestError("Best-selling sort is not available within a category.")

        return self._list(
            ProductQuery(
                is_active=True,
                category_id=category_id,
                is_featured=featured,
                sort=sort,
                limit=limit,
                cursor=cursor,
            )
        )

    def get_public_by_slug(self, slug: str) -> Product:
        product = self._products.get_by_slug(slug)
        if product is None or not product.is_active:
            raise NotFoundError("Product not found.")
        return product

    # --- Admin --------------------------------------------------------------

    def list_admin(
        self,
        *,
        is_active: bool | None = None,
        category_id: str | None = None,
        limit: int = 20,
        cursor: str | None = None,
    ) -> Page[Product]:
        """All products, newest first, optionally filtered by status and category."""
        return self._list(
            ProductQuery(
                is_active=is_active,
                category_id=category_id,
                sort=ProductSort.NEWEST,
                limit=limit,
                cursor=cursor,
            )
        )

    def get(self, product_id: str) -> Product:
        product = self._products.get(product_id)
        if product is None:
            raise NotFoundError("Product not found.")
        return product

    def create(self, payload: ProductCreate) -> Product:
        self._ensure_slug_available(payload.slug)
        self._ensure_category_exists(payload.category_id)

        now = self._clock()
        data = payload.model_dump(mode="python")
        data.update(_INITIAL_COUNTERS)
        data["discountPercent"] = compute_discount_percent(
            payload.price_before, payload.price_after
        )
        data["createdAt"] = now
        data["updatedAt"] = now
        return self._products.create(data)

    def update(self, product_id: str, payload: ProductUpdate) -> Product:
        """Apply a partial update. Writes only changed fields, so counters that other
        requests increment (views, clicks, ...) are never overwritten."""
        current = self.get(product_id)
        changes = payload.model_dump(mode="python", exclude_unset=True)

        if "slug" in changes and changes["slug"] != current.slug:
            self._ensure_slug_available(changes["slug"], exclude_id=product_id)
        if "categoryId" in changes and changes["categoryId"] != current.category_id:
            self._ensure_category_exists(changes["categoryId"])

        merged = {**current.model_dump(mode="python"), **changes}
        if merged["priceAfter"] > merged["priceBefore"]:
            raise BusinessRuleError("priceAfter must be less than or equal to priceBefore.")
        changes["discountPercent"] = compute_discount_percent(
            merged["priceBefore"], merged["priceAfter"]
        )
        changes["updatedAt"] = self._clock()
        merged.update(changes)

        try:
            updated = Product.model_validate(merged)
        except ValidationError as exc:
            raise BusinessRuleError(f"Updated product is invalid: {exc}") from exc
        self._products.update(product_id, changes)
        return updated

    def delete(self, product_id: str) -> None:
        """Hard delete. Orders keep their own snapshots of the product.

        To hide a product but keep it, set ``isActive`` to false instead.
        """
        self.get(product_id)
        self._products.delete(product_id)

    # --- Helpers ------------------------------------------------------------

    def _list(self, query: ProductQuery) -> Page[Product]:
        if not 1 <= query.limit <= MAX_PAGE_SIZE:
            raise InvalidRequestError(f"limit must be between 1 and {MAX_PAGE_SIZE}.")
        try:
            items, next_cursor = self._products.list(query)
        except InvalidCursorError as exc:
            raise InvalidRequestError("Invalid cursor.") from exc
        return Page[Product](items=items, next_cursor=next_cursor)

    def _ensure_slug_available(self, slug: str, *, exclude_id: str | None = None) -> None:
        existing = self._products.get_by_slug(slug)
        if existing is not None and existing.id != exclude_id:
            raise ConflictError(f"A product with slug {slug!r} already exists.")

    def _ensure_category_exists(self, category_id: str) -> None:
        if self._categories.get(category_id) is None:
            raise InvalidReferenceError(f"Category {category_id!r} does not exist.")
