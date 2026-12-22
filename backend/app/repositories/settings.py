from __future__ import annotations

from typing import Protocol

from google.cloud.firestore_v1 import Client

from app.schemas import Settings

COLLECTION = "settings"
DOCUMENT_ID = "store"


class SettingsRepository(Protocol):
    def get(self) -> Settings | None: ...

    def save(self, settings: Settings) -> None: ...


class FirestoreSettingsRepository:
    """The single store-settings document at ``settings/store``."""

    def __init__(self, db: Client) -> None:
        self._document = db.collection(COLLECTION).document(DOCUMENT_ID)

    def get(self) -> Settings | None:
        snapshot = self._document.get()
        if not snapshot.exists:
            return None
        return Settings.model_validate(snapshot.to_dict() or {})

    def save(self, settings: Settings) -> None:
        """Replace the whole document (created on first save)."""
        self._document.set(settings.model_dump(mode="python"))
