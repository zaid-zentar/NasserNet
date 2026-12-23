"""``blacklist/{digits}``: phone numbers whose orders are flagged in the admin.

The document ID is the normalized number without "+", so a number can only be
listed once, whatever format it was typed in.
"""

from __future__ import annotations

from datetime import datetime
from typing import Protocol

from google.api_core.exceptions import AlreadyExists
from google.cloud.firestore_v1 import Client, Query

from app.schemas import BlacklistEntry
from app.utils.ids import is_document_id

COLLECTION = "blacklist"


class AlreadyListedError(Exception):
    """The number is already on the blacklist."""


def entry_id(phone: str) -> str:
    return phone.lstrip("+")


class BlacklistRepository(Protocol):
    def list_all(self) -> list[BlacklistEntry]:
        """Newest first."""
        ...

    def add(self, *, phone: str, reason: str, created_at: datetime) -> BlacklistEntry:
        """Raises :class:`AlreadyListedError` for a number already listed."""
        ...

    def remove(self, entry_id: str) -> bool:
        """False when there is no such entry."""
        ...


class FirestoreBlacklistRepository:
    def __init__(self, db: Client) -> None:
        self._collection = db.collection(COLLECTION)

    def list_all(self) -> list[BlacklistEntry]:
        query = self._collection.order_by("createdAt", direction=Query.DESCENDING)
        return [
            BlacklistEntry.model_validate({**(s.to_dict() or {}), "id": s.id})
            for s in query.stream()
        ]

    def add(self, *, phone: str, reason: str, created_at: datetime) -> BlacklistEntry:
        data = {"phone": phone, "reason": reason, "createdAt": created_at}
        try:
            self._collection.document(entry_id(phone)).create(data)
        except AlreadyExists as exc:
            raise AlreadyListedError(entry_id(phone)) from exc
        return BlacklistEntry.model_validate({**data, "id": entry_id(phone)})

    def remove(self, entry_id: str) -> bool:
        if not is_document_id(entry_id):
            return False
        ref = self._collection.document(entry_id)
        if not ref.get().exists:
            return False
        ref.delete()
        return True
