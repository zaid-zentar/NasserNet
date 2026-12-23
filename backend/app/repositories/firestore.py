"""Helpers shared by the Firestore repositories."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, TypeVar

from google.api_core.exceptions import GoogleAPICallError
from google.cloud.firestore_v1 import Client, transactional

T = TypeVar("T")

# Every checkout updates the year's order counter, so busy moments conflict there.
# More attempts than Firestore's default of 5 absorb a burst of simultaneous orders.
MAX_TRANSACTION_ATTEMPTS = 10


class TransactionContentionError(Exception):
    """Every attempt lost against concurrent writes. Nothing was written: retry later."""


def run_in_transaction(db: Client, attempt: Callable[[Any], T]) -> T:
    """Run ``attempt(transaction)``, retried on contention.

    The Firestore client reports exhausted retries as a bare ``ValueError``; it is
    turned into :class:`TransactionContentionError` so the API can answer 503.
    """
    try:
        result: T = transactional(attempt)(db.transaction(max_attempts=MAX_TRANSACTION_ATTEMPTS))
    except ValueError as exc:
        if isinstance(exc.__cause__, GoogleAPICallError):
            raise TransactionContentionError("Too many concurrent changes.") from exc
        raise
    return result
