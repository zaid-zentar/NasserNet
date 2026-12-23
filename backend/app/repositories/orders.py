"""``orders/{id}`` plus the two helper collections that make checkout atomic.

* ``counters/orders-{year}`` holds ``last``, the last order number used that year,
  so public codes run ``NN-2026-000001``, ``NN-2026-000002``, ...
* ``orderLocks/{hash}`` remembers each recent checkout by a hash of the phone and
  items (no personal data), so the same order submitted twice is refused.

Checkout and cancellation run inside one Firestore transaction through
:class:`OrderTransaction`. Firestore requires every read to happen before any
write, so the transaction buffers writes and sends them only once the work
function returns; if it raises, nothing is written.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Protocol, TypeVar

from google.cloud.firestore_v1 import (
    Client,
    DocumentSnapshot,
    FieldFilter,
    Increment,
    Query,
)

from app.repositories.firestore import run_in_transaction
from app.repositories.products import COLLECTION as PRODUCTS
from app.repositories.products import (
    InvalidCursorError,
    active_products_cache,
    product_from_snapshot,
)
from app.schemas import Order, OrderStatus, Product
from app.utils.ids import is_document_id

COLLECTION = "orders"
COUNTERS = "counters"
LOCKS = "orderLocks"
DAILY_STATS = "dailyStats"
EVENTS = "events"

# Locks only matter for minutes; a Firestore TTL policy on ``expiresAt`` deletes them.
LOCK_RETENTION = timedelta(days=1)


def as_increments(delta: dict[str, Any]) -> dict[str, Any]:
    """Nested delta with every number turned into an atomic ``Increment``."""
    converted: dict[str, Any] = {}
    for name, value in delta.items():
        if isinstance(value, dict):
            converted[name] = as_increments(value)
        elif isinstance(value, int | float) and not isinstance(value, bool):
            converted[name] = Increment(value)
        else:
            converted[name] = value
    return converted


T = TypeVar("T")


@dataclass(frozen=True)
class OrderFilters:
    """Admin list filters. ``created_to`` is exclusive."""

    status: OrderStatus | None = None
    created_from: datetime | None = None
    created_to: datetime | None = None


class OrderTransaction(Protocol):
    """Reads and writes inside one transaction. Read everything before writing."""

    def get_products(self, product_ids: Sequence[str]) -> dict[str, Product]: ...

    def get_order(self, order_id: str) -> Order | None: ...

    def get_duplicate_lock(self, key: str) -> datetime | None: ...

    def get_order_counter(self, year: int) -> int: ...

    def update_product(self, product_id: str, changes: dict[str, Any]) -> None: ...

    def set_order_counter(self, year: int, value: int) -> None: ...

    def set_duplicate_lock(self, key: str, *, created_at: datetime, order_id: str) -> None: ...

    def create_order(self, data: dict[str, Any]) -> str: ...

    def update_order(self, order_id: str, changes: dict[str, Any]) -> None: ...

    def delete_order(self, order_id: str) -> None: ...

    def add_daily_stats(self, day: str, delta: dict[str, Any]) -> None:
        """Merge ``delta`` into ``dailyStats/{day}``; integers become increments."""
        ...

    def create_event(self, data: dict[str, Any]) -> None: ...


class OrderRepository(Protocol):
    def run_transaction(self, work: Callable[[OrderTransaction], T]) -> T: ...

    def get(self, order_id: str) -> Order | None: ...

    def get_by_public_code(self, public_code: str) -> Order | None: ...

    def iter_orders(self, filters: OrderFilters, *, after_id: str | None = None) -> Iterator[Order]:
        """Matching orders, newest first, starting after the order ``after_id``."""
        ...

    def delete(self, order_id: str) -> None: ...

    def has_orders_for_product(self, product_id: str) -> bool: ...

    def count_created_after(self, since: datetime) -> int:
        """Orders with ``createdAt > since`` (an aggregation: no document reads)."""
        ...

    def latest_created_after(self, since: datetime, limit: int) -> list[Order]:
        """At most ``limit`` orders with ``createdAt > since``, newest first."""
        ...


def order_from_snapshot(snapshot: DocumentSnapshot) -> Order:
    return Order.model_validate({**(snapshot.to_dict() or {}), "id": snapshot.id})


def counter_id(year: int) -> str:
    return f"orders-{year}"


class _FirestoreOrderTransaction:
    def __init__(self, db: Client, transaction: Any) -> None:
        self._db = db
        self._transaction = transaction
        self._writes: list[Callable[[], None]] = []

    # Reads ---------------------------------------------------------------

    def get_products(self, product_ids: Sequence[str]) -> dict[str, Product]:
        refs = [self._db.collection(PRODUCTS).document(pid) for pid in product_ids]
        snapshots = self._db.get_all(refs, transaction=self._transaction)
        return {s.id: product_from_snapshot(s) for s in snapshots if s.exists}

    def get_order(self, order_id: str) -> Order | None:
        if not is_document_id(order_id):
            return None
        ref = self._db.collection(COLLECTION).document(order_id)
        snapshot = ref.get(transaction=self._transaction)
        return order_from_snapshot(snapshot) if snapshot.exists else None

    def get_duplicate_lock(self, key: str) -> datetime | None:
        snapshot = self._db.collection(LOCKS).document(key).get(transaction=self._transaction)
        if not snapshot.exists:
            return None
        created_at: datetime | None = (snapshot.to_dict() or {}).get("createdAt")
        return created_at

    def get_order_counter(self, year: int) -> int:
        ref = self._db.collection(COUNTERS).document(counter_id(year))
        snapshot = ref.get(transaction=self._transaction)
        return int((snapshot.to_dict() or {}).get("last", 0)) if snapshot.exists else 0

    # Writes (buffered until the work function returns) -----------------------

    def update_product(self, product_id: str, changes: dict[str, Any]) -> None:
        ref = self._db.collection(PRODUCTS).document(product_id)
        self._writes.append(lambda: self._transaction.update(ref, changes))

    def set_order_counter(self, year: int, value: int) -> None:
        ref = self._db.collection(COUNTERS).document(counter_id(year))
        self._writes.append(lambda: self._transaction.set(ref, {"last": value}))

    def set_duplicate_lock(self, key: str, *, created_at: datetime, order_id: str) -> None:
        ref = self._db.collection(LOCKS).document(key)
        data = {
            "createdAt": created_at,
            "expiresAt": created_at + LOCK_RETENTION,
            "orderId": order_id,
        }
        self._writes.append(lambda: self._transaction.set(ref, data))

    def create_order(self, data: dict[str, Any]) -> str:
        ref = self._db.collection(COLLECTION).document()  # ID is generated locally
        self._writes.append(lambda: self._transaction.set(ref, data))
        order_id: str = ref.id
        return order_id

    def update_order(self, order_id: str, changes: dict[str, Any]) -> None:
        ref = self._db.collection(COLLECTION).document(order_id)
        self._writes.append(lambda: self._transaction.update(ref, changes))

    def delete_order(self, order_id: str) -> None:
        ref = self._db.collection(COLLECTION).document(order_id)
        self._writes.append(lambda: self._transaction.delete(ref))

    def add_daily_stats(self, day: str, delta: dict[str, Any]) -> None:
        ref = self._db.collection(DAILY_STATS).document(day)
        data = as_increments(delta)
        self._writes.append(lambda: self._transaction.set(ref, data, merge=True))

    def create_event(self, data: dict[str, Any]) -> None:
        ref = self._db.collection(EVENTS).document()
        self._writes.append(lambda: self._transaction.set(ref, data))

    def flush(self) -> None:
        for write in self._writes:
            write()


class FirestoreOrderRepository:
    def __init__(self, db: Client) -> None:
        self._db = db
        self._collection = db.collection(COLLECTION)

    def run_transaction(self, work: Callable[[OrderTransaction], T]) -> T:
        """Run ``work`` in a Firestore transaction (retried on contention)."""

        def attempt(transaction: Any) -> T:
            # A fresh buffer per attempt: a retried attempt starts from scratch.
            unit = _FirestoreOrderTransaction(self._db, transaction)
            result = work(unit)
            unit.flush()
            return result

        result = run_in_transaction(self._db, attempt)
        active_products_cache.clear()  # the stock may have changed
        return result

    def get(self, order_id: str) -> Order | None:
        if not is_document_id(order_id):
            return None
        snapshot = self._collection.document(order_id).get()
        return order_from_snapshot(snapshot) if snapshot.exists else None

    def get_by_public_code(self, public_code: str) -> Order | None:
        """Codes are unique: the yearly counter is part of the checkout transaction."""
        query = self._collection.where(filter=FieldFilter("publicCode", "==", public_code)).limit(1)
        for snapshot in query.stream():
            return order_from_snapshot(snapshot)
        return None

    def iter_orders(self, filters: OrderFilters, *, after_id: str | None = None) -> Iterator[Order]:
        """Stream matching orders newest first; Firestore fetches them in batches.

        ``status`` + ``createdAt`` range uses the composite index ``status ASC,
        createdAt DESC``; a date range alone uses the automatic ``createdAt`` index.
        """
        query: Any = self._collection
        if filters.status is not None:
            query = query.where(filter=FieldFilter("status", "==", filters.status))
        if filters.created_from is not None:
            query = query.where(filter=FieldFilter("createdAt", ">=", filters.created_from))
        if filters.created_to is not None:
            query = query.where(filter=FieldFilter("createdAt", "<", filters.created_to))
        query = query.order_by("createdAt", direction=Query.DESCENDING)

        if after_id:
            if not is_document_id(after_id):
                raise InvalidCursorError(after_id)
            cursor_snapshot = self._collection.document(after_id).get()
            if not cursor_snapshot.exists:
                raise InvalidCursorError(after_id)
            query = query.start_after(cursor_snapshot)

        for snapshot in query.stream():
            yield order_from_snapshot(snapshot)

    def delete(self, order_id: str) -> None:
        self._collection.document(order_id).delete()

    def has_orders_for_product(self, product_id: str) -> bool:
        """Whether any order contains the product (``productIds`` array-contains).

        Served by Firestore's automatic array index; reads at most one document.
        """
        query = self._collection.where(
            filter=FieldFilter("productIds", "array_contains", product_id)
        ).limit(1)
        return any(True for _ in query.stream())

    def count_created_after(self, since: datetime) -> int:
        """A count aggregation on the automatic ``createdAt`` index: billed as one read
        per 1,000 matches, so polling it every few seconds stays cheap."""
        query = self._collection.where(filter=FieldFilter("createdAt", ">", since))
        results = query.count(alias="n").get()
        return int(results[0][0].value) if results and results[0] else 0

    def latest_created_after(self, since: datetime, limit: int) -> list[Order]:
        query = (
            self._collection.where(filter=FieldFilter("createdAt", ">", since))
            .order_by("createdAt", direction=Query.DESCENDING)
            .limit(limit)
        )
        return [order_from_snapshot(s) for s in query.stream()]
