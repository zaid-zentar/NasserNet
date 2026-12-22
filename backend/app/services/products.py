from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from pydantic import ValidationError

from app.repositories import (
    CategoryRepository,
    InvalidCursorError,
    OrderRepository,
    ProductQuery,
    ProductRepository,
    ProductSort,
)
from app.schemas import (
    Page,
    Product,
    ProductCreate,
    ProductDeleted,
    ProductReplace,
    ProductUpdate,
)
from app.services.errors import (
    BusinessRuleError,
    ConflictError,
    InvalidReferenceError,
    InvalidRequestError,
    NotFoundError,
)
from app.utils.slugs import slugify, unique_slug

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
    """Admin product use cases. Storefront reads live in ``CatalogService``."""

    def __init__(
        self,
        products: ProductRepository,
        categories: CategoryRepository,
        orders: OrderRepository,
        *,
        clock: Callable[[], datetime] = _utcnow,
    ) -> None:
        self._products = products
        self._categories = categories
        self._orders = orders
        self._clock = clock

    def list_admin(
        self,
        *,
        is_active: bool | None = None,
        category_id: str | None = None,
        limit: int = 20,
        cursor: str | None = None,
    ) -> Page[Product]:
        """All products (soft-deleted ones included, with ``deletedAt``), newest first."""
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
        """New product. Without a slug, one is made from the French title."""
        self._ensure_category_exists(payload.category_id)
        if payload.slug is None:
            slug = unique_slug(slugify(payload.title.fr, fallback="produit"), self._slug_taken)
        else:
            self._ensure_slug_available(payload.slug)
            slug = payload.slug

        now = self._clock()
        data = payload.model_dump(mode="python")
        data.update(_INITIAL_COUNTERS)
        data["slug"] = slug
        data["discountPercent"] = compute_discount_percent(
            payload.price_before, payload.price_after
        )
        data["deletedAt"] = None
        data["createdAt"] = now
        data["updatedAt"] = now
        return self._products.create(data)

    def replace(self, product_id: str, payload: ProductReplace) -> Product:
        """PUT: overwrite every admin-editable field. Counters and ``createdAt`` stay.

        Omitting ``slug`` keeps the current one, so a renamed product keeps its URL.
        """
        current = self._get_editable(product_id)
        changes = payload.model_dump(mode="python")
        changes["slug"] = payload.slug or current.slug
        if changes["slug"] != current.slug:
            self._ensure_slug_available(changes["slug"], exclude_id=product_id)
        if payload.category_id != current.category_id:
            self._ensure_category_exists(payload.category_id)
        changes["discountPercent"] = compute_discount_percent(
            payload.price_before, payload.price_after
        )
        changes["updatedAt"] = self._clock()
        return self._save(product_id, current, changes)

    def update(self, product_id: str, payload: ProductUpdate) -> Product:
        """PATCH: write only the fields sent, so counters that other requests
        increment (views, clicks, ...) are never overwritten."""
        current = self._get_editable(product_id)
        changes = payload.sent_fields()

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
        return self._save(product_id, current, changes)

    def set_active(self, product_id: str, is_active: bool) -> Product:
        current = self._get_editable(product_id)
        return self._save(product_id, current, {"isActive": is_active, "updatedAt": self._clock()})

    def delete(self, product_id: str) -> ProductDeleted:
        """Remove the product, or hide it for good if past orders contain it.

        Orders keep their own snapshot of title and price, but the admin can still
        open the product from an order, so such products are soft-deleted:
        ``isActive=false``, ``isFeatured=false`` and ``deletedAt`` set.
        """
        current = self.get(product_id)
        if not self._orders.has_orders_for_product(product_id):
            self._products.delete(product_id)
            return ProductDeleted(id=product_id, soft_deleted=False)
        if current.deleted_at is None:
            now = self._clock()
            self._products.update(
                product_id,
                {"isActive": False, "isFeatured": False, "deletedAt": now, "updatedAt": now},
            )
        return ProductDeleted(id=product_id, soft_deleted=True)

    # --- Helpers ------------------------------------------------------------

    def _list(self, query: ProductQuery) -> Page[Product]:
        if not 1 <= query.limit <= MAX_PAGE_SIZE:
            raise InvalidRequestError(f"limit must be between 1 and {MAX_PAGE_SIZE}.")
        try:
            items, next_cursor = self._products.list(query)
        except InvalidCursorError as exc:
            raise InvalidRequestError("Invalid cursor.") from exc
        return Page[Product](items=items, next_cursor=next_cursor)

    def _get_editable(self, product_id: str) -> Product:
        product = self.get(product_id)
        if product.deleted_at is not None:
            raise ConflictError("This product was deleted and can no longer be edited.")
        return product

    def _save(self, product_id: str, current: Product, changes: dict[str, Any]) -> Product:
        try:
            updated = Product.model_validate({**current.model_dump(mode="python"), **changes})
        except ValidationError as exc:
            raise BusinessRuleError(f"Updated product is invalid: {exc}") from exc
        self._products.update(product_id, changes)
        return updated

    def _slug_taken(self, slug: str) -> bool:
        return self._products.get_by_slug(slug) is not None

    def _ensure_slug_available(self, slug: str, *, exclude_id: str | None = None) -> None:
        existing = self._products.get_by_slug(slug)
        if existing is not None and existing.id != exclude_id:
            raise ConflictError(f"A product with slug {slug!r} already exists.")

    def _ensure_category_exists(self, category_id: str) -> None:
        if self._categories.get(category_id) is None:
            raise InvalidReferenceError(f"Category {category_id!r} does not exist.")
