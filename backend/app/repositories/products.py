from __future__ import annotations

import builtins
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from enum import StrEnum
from typing import Any, Protocol

from google.cloud.firestore_v1 import Client, DocumentSnapshot, FieldFilter, Query

from app.schemas import Product
from app.utils.ids import is_document_id

COLLECTION = "products"


class ProductSort(StrEnum):
    NEWEST = "newest"
    PRICE_ASC = "price_asc"
    PRICE_DESC = "price_desc"
    BEST_SELLING = "best_selling"


# (Firestore field, direction) for each sort.
_SORT_ORDER: dict[ProductSort, tuple[str, str]] = {
    ProductSort.NEWEST: ("createdAt", Query.DESCENDING),
    ProductSort.PRICE_ASC: ("priceAfter", Query.ASCENDING),
    ProductSort.PRICE_DESC: ("priceAfter", Query.DESCENDING),
    ProductSort.BEST_SELLING: ("soldCount", Query.DESCENDING),
}


@dataclass(frozen=True)
class ProductQuery:
    """Filters, sort and page window for listing products.

    Only combinations backed by ``firestore.indexes.json`` should reach Firestore;
    ``ProductService`` checks that before calling ``list``.
    """

    is_active: bool | None = None
    category_id: str | None = None
    is_featured: bool | None = None
    sort: ProductSort = ProductSort.NEWEST
    limit: int = 20
    cursor: str | None = None


class InvalidCursorError(Exception):
    """The cursor does not name an existing product document."""


class ProductRepository(Protocol):
    def get(self, product_id: str) -> Product | None: ...

    def get_by_slug(self, slug: str) -> Product | None: ...

    def list(self, query: ProductQuery) -> tuple[list[Product], str | None]: ...

    def list_active(self) -> list[Product]: ...

    def has_products_in_category(self, category_id: str) -> bool: ...

    def create(self, data: dict[str, Any]) -> Product: ...

    def update(self, product_id: str, changes: dict[str, Any]) -> None: ...

    def delete(self, product_id: str) -> None: ...


def product_from_snapshot(snapshot: DocumentSnapshot) -> Product:
    """Map a Firestore document to the schema, taking ``id`` from the document ID."""
    return Product.model_validate({**(snapshot.to_dict() or {}), "id": snapshot.id})


class ActiveProductsCache:
    """The active catalog, kept in this process for a few seconds.

    Every shop page needs the whole list, so without this each visit costs one Firestore
    read per product. Orders never use it: they read stock and prices in a transaction.
    """

    def __init__(self, ttl_seconds: float, *, clock: Callable[[], float] = time.monotonic) -> None:
        self._ttl = ttl_seconds
        self._clock = clock
        self._products: list[Product] | None = None
        self._expires_at = 0.0
        self._lock = threading.Lock()

    def get(self, load: Callable[[], list[Product]]) -> list[Product]:
        # Loading under the lock: simultaneous visitors share one read.
        with self._lock:
            if self._products is None or self._clock() >= self._expires_at:
                self._products = load()
                self._expires_at = self._clock() + self._ttl
            return list(self._products)

    def clear(self) -> None:
        """Called after every product change made by this process."""
        with self._lock:
            self._products = None


active_products_cache = ActiveProductsCache(ttl_seconds=30)


class FirestoreProductRepository:
    """``products/{id}`` in Firestore. ``data`` dicts use camelCase field names."""

    def __init__(self, db: Client) -> None:
        self._collection = db.collection(COLLECTION)

    def get(self, product_id: str) -> Product | None:
        if not is_document_id(product_id):
            return None
        snapshot = self._collection.document(product_id).get()
        return product_from_snapshot(snapshot) if snapshot.exists else None

    def get_by_slug(self, slug: str) -> Product | None:
        query = self._collection.where(filter=FieldFilter("slug", "==", slug)).limit(1)
        for snapshot in query.stream():
            return product_from_snapshot(snapshot)
        return None

    def list(self, query: ProductQuery) -> tuple[list[Product], str | None]:
        """Return one page and the cursor for the next page (``None`` on the last page).

        The cursor is the ID of the last product returned.
        """
        firestore_query: Any = self._collection
        if query.is_active is not None:
            firestore_query = firestore_query.where(
                filter=FieldFilter("isActive", "==", query.is_active)
            )
        if query.category_id is not None:
            firestore_query = firestore_query.where(
                filter=FieldFilter("categoryId", "==", query.category_id)
            )
        if query.is_featured is not None:
            firestore_query = firestore_query.where(
                filter=FieldFilter("isFeatured", "==", query.is_featured)
            )

        field_path, direction = _SORT_ORDER[query.sort]
        firestore_query = firestore_query.order_by(field_path, direction=direction)

        if query.cursor:
            if not is_document_id(query.cursor):
                raise InvalidCursorError(query.cursor)
            cursor_snapshot = self._collection.document(query.cursor).get()
            if not cursor_snapshot.exists:
                raise InvalidCursorError(query.cursor)
            firestore_query = firestore_query.start_after(cursor_snapshot)

        # Read one extra document to learn whether another page exists.
        snapshots = list(firestore_query.limit(query.limit + 1).stream())
        products = [product_from_snapshot(s) for s in snapshots[: query.limit]]
        next_cursor = products[-1].id if len(snapshots) > query.limit else None
        return products, next_cursor

    def list_active(self) -> builtins.list[Product]:
        """Every product with ``isActive == true``, in no particular order.

        One equality filter, served by Firestore's automatic single-field index.
        The storefront filters, sorts and searches this list in memory (see
        ``app.services.catalog``), which no set of composite indexes could cover.
        """
        query = self._collection.where(filter=FieldFilter("isActive", "==", True))
        return active_products_cache.get(lambda: [product_from_snapshot(s) for s in query.stream()])

    def has_products_in_category(self, category_id: str) -> bool:
        """Whether a product that is not soft-deleted still uses the category.

        Soft-deleted products are ignored: they are hidden for good, so they should
        not keep an empty category alive. The stream stops at the first live one.
        """
        query = self._collection.where(filter=FieldFilter("categoryId", "==", category_id))
        return any(not (s.to_dict() or {}).get("deletedAt") for s in query.stream())

    def create(self, data: dict[str, Any]) -> Product:
        ref = self._collection.document()
        ref.set(data)
        active_products_cache.clear()
        return Product.model_validate({**data, "id": ref.id})

    def update(self, product_id: str, changes: dict[str, Any]) -> None:
        self._collection.document(product_id).update(changes)
        active_products_cache.clear()

    def delete(self, product_id: str) -> None:
        self._collection.document(product_id).delete()
        active_products_cache.clear()
