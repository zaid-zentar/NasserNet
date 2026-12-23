"""Phone numbers the admin flags after refused parcels.

Orders from a listed number are still accepted: the admin sees the flag in the
orders list and the call queue and decides on the phone. Refusing them at checkout
would tell a prankster to switch numbers.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime

from app.repositories.blacklist import AlreadyListedError, BlacklistRepository
from app.schemas import BlacklistCreate, BlacklistEntry
from app.services.errors import ConflictError, NotFoundError


class AlreadyBlacklistedError(ConflictError):
    code = "already_blacklisted"


def _utcnow() -> datetime:
    return datetime.now(UTC)


class BlacklistService:
    def __init__(
        self, entries: BlacklistRepository, *, clock: Callable[[], datetime] = _utcnow
    ) -> None:
        self._entries = entries
        self._clock = clock

    def list(self) -> list[BlacklistEntry]:
        return self._entries.list_all()

    def add(self, payload: BlacklistCreate) -> BlacklistEntry:
        try:
            return self._entries.add(
                phone=payload.phone, reason=payload.reason, created_at=self._clock()
            )
        except AlreadyListedError as exc:
            raise AlreadyBlacklistedError("This number is already blacklisted.") from exc

    def remove(self, entry_id: str) -> None:
        if not self._entries.remove(entry_id):
            raise NotFoundError("Blacklist entry not found.")
