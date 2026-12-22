"""``reviews/{id}``, plus the transaction that keeps product ratings in step.

Moderation (approve, reject, delete) reads the review and its product inside one
Firestore transaction, so two admins acting at once can never count a review
twice. As in ``orders``, writes are buffered until the work function returns.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import Any, Protocol, TypeVar

from google.cloud.firestore_v1 import Client, DocumentSnapshot, FieldFilter, Query

from app.repositories.firestore import run_in_transaction
from app.repositories.products import COLLECTION as PRODUCTS
from app.repositories.products import (
    InvalidCursorError,
    active_products_cache,
    product_from_snapshot,
)
from app.schemas import Product, Review, ReviewStatus
from app.utils.ids import is_document_id

COLLECTION = "reviews"

T = TypeVar("T")


class ReviewTransaction(Protocol):
    def get_review(self, review_id: str) -> Review | None: ...

    def get_product(self, product_id: str) -> Product | None: ...

    def update_review(self, review_id: str, changes: dict[str, Any]) -> None: ...

    def delete_review(self, review_id: str) -> None: ...

    def update_product(self, product_id: str, changes: dict[str, Any]) -> None: ...


class ReviewRepository(Protocol):
    def create(self, data: dict[str, Any]) -> Review: ...

    def get(self, review_id: str) -> Review | None: ...

    def iter_by_status(
        self, status: ReviewStatus | None, *, after_id: str | None = None
    ) -> Iterator[Review]:
        """Newest first; every status when ``status`` is None."""
        ...

    def iter_approved_for_product(
        self, product_id: str, *, after_id: str | None = None
    ) -> Iterator[Review]:
        """Approved reviews of one product, newest first."""
        ...

    def run_transaction(self, work: Callable[[ReviewTransaction], T]) -> T: ...


def review_from_snapshot(snapshot: DocumentSnapshot) -> Review:
    return Review.model_validate({**(snapshot.to_dict() or {}), "id": snapshot.id})


class _FirestoreReviewTransaction:
    def __init__(self, db: Client, transaction: Any) -> None:
        self._db = db
        self._transaction = transaction
        self._writes: list[Callable[[], None]] = []

    def get_review(self, review_id: str) -> Review | None:
        if not is_document_id(review_id):
            return None
        ref = self._db.collection(COLLECTION).document(review_id)
        snapshot = ref.get(transaction=self._transaction)
        return review_from_snapshot(snapshot) if snapshot.exists else None

    def get_product(self, product_id: str) -> Product | None:
        ref = self._db.collection(PRODUCTS).document(product_id)
        snapshot = ref.get(transaction=self._transaction)
        return product_from_snapshot(snapshot) if snapshot.exists else None

    def update_review(self, review_id: str, changes: dict[str, Any]) -> None:
        ref = self._db.collection(COLLECTION).document(review_id)
        self._writes.append(lambda: self._transaction.update(ref, changes))

    def delete_review(self, review_id: str) -> None:
        ref = self._db.collection(COLLECTION).document(review_id)
        self._writes.append(lambda: self._transaction.delete(ref))

    def update_product(self, product_id: str, changes: dict[str, Any]) -> None:
        ref = self._db.collection(PRODUCTS).document(product_id)
        self._writes.append(lambda: self._transaction.update(ref, changes))

    def flush(self) -> None:
        for write in self._writes:
            write()


class FirestoreReviewRepository:
    def __init__(self, db: Client) -> None:
        self._db = db
        self._collection = db.collection(COLLECTION)

    def create(self, data: dict[str, Any]) -> Review:
        ref = self._collection.document()
        review = Review.model_validate({**data, "id": ref.id})  # never store what we cannot read
        ref.set(data)
        return review

    def get(self, review_id: str) -> Review | None:
        if not is_document_id(review_id):
            return None
        snapshot = self._collection.document(review_id).get()
        return review_from_snapshot(snapshot) if snapshot.exists else None

    def iter_by_status(
        self, status: ReviewStatus | None, *, after_id: str | None = None
    ) -> Iterator[Review]:
        """Uses the composite index ``status ASC, createdAt DESC``."""
        query: Any = self._collection
        if status is not None:
            query = query.where(filter=FieldFilter("status", "==", status))
        yield from self._stream(query, after_id)

    def iter_approved_for_product(
        self, product_id: str, *, after_id: str | None = None
    ) -> Iterator[Review]:
        """Uses the composite index ``productId ASC, status ASC, createdAt DESC``."""
        query = self._collection.where(filter=FieldFilter("productId", "==", product_id)).where(
            filter=FieldFilter("status", "==", "approved")
        )
        yield from self._stream(query, after_id)

    def run_transaction(self, work: Callable[[ReviewTransaction], T]) -> T:
        def attempt(transaction: Any) -> T:
            unit = _FirestoreReviewTransaction(self._db, transaction)
            result = work(unit)
            unit.flush()
            return result

        result = run_in_transaction(self._db, attempt)
        active_products_cache.clear()  # the product's rating may have changed
        return result

    def _stream(self, query: Any, after_id: str | None) -> Iterator[Review]:
        query = query.order_by("createdAt", direction=Query.DESCENDING)
        if after_id:
            if not is_document_id(after_id):
                raise InvalidCursorError(after_id)
            cursor_snapshot = self._collection.document(after_id).get()
            if not cursor_snapshot.exists:
                raise InvalidCursorError(after_id)
            query = query.start_after(cursor_snapshot)
        for snapshot in query.stream():
            yield review_from_snapshot(snapshot)
