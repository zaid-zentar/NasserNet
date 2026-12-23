from __future__ import annotations

from typing import Any, Protocol

from google.cloud.firestore_v1 import Client, DocumentSnapshot, FieldFilter

from app.schemas import Category
from app.utils.ids import is_document_id

COLLECTION = "categories"


class CategoryRepository(Protocol):
    def get(self, category_id: str) -> Category | None: ...

    def get_by_slug(self, slug: str) -> Category | None: ...

    def list_all(self) -> list[Category]: ...

    def create(self, data: dict[str, Any]) -> Category: ...

    def update(self, category_id: str, changes: dict[str, Any]) -> None: ...

    def delete(self, category_id: str) -> None: ...


def category_from_snapshot(snapshot: DocumentSnapshot) -> Category:
    """Map a Firestore document to the schema, taking ``id`` from the document ID."""
    return Category.model_validate({**(snapshot.to_dict() or {}), "id": snapshot.id})


class FirestoreCategoryRepository:
    """``categories/{id}`` in Firestore. ``data`` dicts use camelCase field names."""

    def __init__(self, db: Client) -> None:
        self._collection = db.collection(COLLECTION)

    def get(self, category_id: str) -> Category | None:
        if not is_document_id(category_id):
            return None
        snapshot = self._collection.document(category_id).get()
        return category_from_snapshot(snapshot) if snapshot.exists else None

    def get_by_slug(self, slug: str) -> Category | None:
        query = self._collection.where(filter=FieldFilter("slug", "==", slug)).limit(1)
        for snapshot in query.stream():
            return category_from_snapshot(snapshot)
        return None

    def list_all(self) -> list[Category]:
        return [category_from_snapshot(s) for s in self._collection.order_by("order").stream()]

    def create(self, data: dict[str, Any]) -> Category:
        ref = self._collection.document()
        ref.set(data)
        return Category.model_validate({**data, "id": ref.id})

    def update(self, category_id: str, changes: dict[str, Any]) -> None:
        self._collection.document(category_id).update(changes)

    def delete(self, category_id: str) -> None:
        self._collection.document(category_id).delete()
