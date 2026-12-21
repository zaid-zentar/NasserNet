"""Analytics storage: ``events``, ``eventDedupe`` markers and ``dailyStats``.

* ``events/{id}``: one document per accepted event, with ``expiresAt`` (90 days)
  for a Firestore TTL policy.
* ``eventDedupe/{sha256}``: "this session already sent this event for this
  product at ``at``", read inside the transaction so the same event is counted
  once per 30 minutes even across serverless instances. Holds no personal data.
* ``dailyStats/{YYYY-MM-DD}``: see ``app.services.stats``.

Product counters use ``Increment`` transforms, which need no read, so busy
products never make event transactions conflict.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from datetime import datetime
from typing import Any, Protocol, TypeVar

from google.cloud.firestore_v1 import Client, FieldFilter, Increment, transactional

from app.repositories.orders import COLLECTION as ORDERS
from app.repositories.orders import DAILY_STATS, EVENTS, as_increments
from app.repositories.products import COLLECTION as PRODUCTS

DEDUPE = "eventDedupe"

T = TypeVar("T")


class EventTransaction(Protocol):
    def get_markers(self, keys: Sequence[str]) -> dict[str, datetime]:
        """``at`` of each existing dedupe marker."""
        ...

    def set_marker(self, key: str, *, at: datetime, expires_at: datetime) -> None: ...

    def create_event(self, data: dict[str, Any]) -> None: ...

    def increment_product(self, product_id: str, field: str, amount: int) -> None: ...

    def add_daily_stats(self, day: str, delta: dict[str, Any]) -> None: ...


class AnalyticsRepository(Protocol):
    def existing_product_ids(self, product_ids: Sequence[str]) -> set[str]: ...

    def run_transaction(self, work: Callable[[EventTransaction], T]) -> T: ...

    def get_daily_stats(self, days: Sequence[str]) -> dict[str, dict[str, Any]]: ...

    def count_orders_with_status(self, status: str) -> int: ...


class _FirestoreEventTransaction:
    def __init__(self, db: Client, transaction: Any) -> None:
        self._db = db
        self._transaction = transaction
        self._writes: list[Callable[[], None]] = []

    def get_markers(self, keys: Sequence[str]) -> dict[str, datetime]:
        refs = [self._db.collection(DEDUPE).document(key) for key in keys]
        markers: dict[str, datetime] = {}
        for snapshot in self._db.get_all(refs, transaction=self._transaction):
            if snapshot.exists:
                at = (snapshot.to_dict() or {}).get("at")
                if at is not None:
                    markers[snapshot.id] = at
        return markers

    def set_marker(self, key: str, *, at: datetime, expires_at: datetime) -> None:
        ref = self._db.collection(DEDUPE).document(key)
        data = {"at": at, "expiresAt": expires_at}
        self._writes.append(lambda: self._transaction.set(ref, data))

    def create_event(self, data: dict[str, Any]) -> None:
        ref = self._db.collection(EVENTS).document()
        self._writes.append(lambda: self._transaction.set(ref, data))

    def increment_product(self, product_id: str, field: str, amount: int) -> None:
        ref = self._db.collection(PRODUCTS).document(product_id)
        self._writes.append(lambda: self._transaction.update(ref, {field: Increment(amount)}))

    def add_daily_stats(self, day: str, delta: dict[str, Any]) -> None:
        ref = self._db.collection(DAILY_STATS).document(day)
        data = as_increments(delta)
        self._writes.append(lambda: self._transaction.set(ref, data, merge=True))

    def flush(self) -> None:
        for write in self._writes:
            write()


class FirestoreAnalyticsRepository:
    def __init__(self, db: Client) -> None:
        self._db = db

    def existing_product_ids(self, product_ids: Sequence[str]) -> set[str]:
        """One batched read: events for unknown products are dropped, not counted."""
        if not product_ids:
            return set()
        refs = [self._db.collection(PRODUCTS).document(pid) for pid in product_ids]
        return {s.id for s in self._db.get_all(refs) if s.exists}

    def run_transaction(self, work: Callable[[EventTransaction], T]) -> T:
        @transactional
        def attempt(transaction: Any) -> T:
            unit = _FirestoreEventTransaction(self._db, transaction)
            result = work(unit)
            unit.flush()
            return result

        result: T = attempt(self._db.transaction())
        return result

    def get_daily_stats(self, days: Sequence[str]) -> dict[str, dict[str, Any]]:
        """One batched read of up to 90 small documents."""
        refs = [self._db.collection(DAILY_STATS).document(day) for day in days]
        return {s.id: s.to_dict() or {} for s in self._db.get_all(refs) if s.exists}

    def count_orders_with_status(self, status: str) -> int:
        """Count aggregation: billed as one read per 1,000 matching orders."""
        query = self._db.collection(ORDERS).where(filter=FieldFilter("status", "==", status))
        results = query.count(alias="total").get()
        return int(results[0][0].value) if results and results[0] else 0
