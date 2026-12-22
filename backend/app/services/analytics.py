"""Storefront analytics events: bot filter, 30-minute dedupe, counters, retention."""

from __future__ import annotations

import hashlib
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from app.repositories.analytics import AnalyticsRepository, EventTransaction
from app.schemas import EventBatch, EventInput, EventsAccepted
from app.services.stats import day_key
from app.utils.bots import is_bot

DEDUPE_WINDOW = timedelta(minutes=30)
EVENT_RETENTION = timedelta(days=90)

# Counter bumped by each event type, both on the product (atomic increment) and
# per day for the dashboard (dailyStats.{views|clicks}.{productId}).
_COUNTERS = {"product_view": "views", "product_click": "clicks"}


def _utcnow() -> datetime:
    return datetime.now(UTC)


def dedupe_key(session_id: str, product_id: str | None, event_type: str) -> str:
    raw = f"{session_id}|{product_id or ''}|{event_type}"
    return hashlib.sha256(raw.encode()).hexdigest()


def view_session_key(session_id: str, day: str) -> str:
    """Marker for "this session viewed a product on this day" (conversion rate)."""
    return hashlib.sha256(f"{session_id}|{day}|view-session".encode()).hexdigest()


def is_duplicate(marker_at: datetime | None, now: datetime) -> bool:
    return marker_at is not None and now - marker_at < DEDUPE_WINDOW


class EventService:
    def __init__(
        self, analytics: AnalyticsRepository, *, clock: Callable[[], datetime] = _utcnow
    ) -> None:
        self._analytics = analytics
        self._clock = clock

    def record(self, batch: EventBatch, *, user_agent: str | None) -> EventsAccepted:
        """Store the batch's new events; returns how many were kept.

        Skipped, silently: every event from a bot, events for products that do
        not exist, and repeats of the same (session, product, type) within 30
        minutes, both inside the batch and against earlier requests.
        """
        total = len(batch.events)
        if is_bot(user_agent):
            return EventsAccepted(accepted=0, skipped=total)

        known = self._analytics.existing_product_ids(
            sorted({e.product_id for e in batch.events if e.product_id})
        )
        candidates: list[tuple[str, EventInput]] = []
        seen: set[str] = set()
        for event in batch.events:
            if event.product_id is not None and event.product_id not in known:
                continue
            key = dedupe_key(batch.session_id, event.product_id, event.type)
            if key not in seen:
                seen.add(key)
                candidates.append((key, event))
        if not candidates:
            return EventsAccepted(accepted=0, skipped=total)

        now = self._clock()
        day = day_key(now)
        session_key = view_session_key(batch.session_id, day)

        def work(tx: EventTransaction) -> int:
            markers = tx.get_markers([key for key, _ in candidates] + [session_key])
            fresh = [(key, e) for key, e in candidates if not is_duplicate(markers.get(key), now)]
            delta: dict[str, Any] = {}

            for key, event in fresh:
                tx.create_event(
                    {
                        "type": event.type,
                        "productId": event.product_id,
                        "sessionId": batch.session_id,
                        "lang": batch.lang,
                        "createdAt": now,
                        "expiresAt": now + EVENT_RETENTION,
                    }
                )
                tx.set_marker(key, at=now, expires_at=now + DEDUPE_WINDOW)
                counter = _COUNTERS.get(event.type)
                if counter and event.product_id:
                    tx.increment_product(event.product_id, counter, 1)
                    daily = delta.setdefault(counter, {})
                    daily[event.product_id] = daily.get(event.product_id, 0) + 1

            viewed = any(e.type == "product_view" for _, e in fresh)
            if viewed and session_key not in markers:
                tx.set_marker(session_key, at=now, expires_at=now + timedelta(days=2))
                delta["viewSessions"] = 1
            if delta:
                tx.add_daily_stats(day, {"date": day, **delta})
            return len(fresh)

        accepted = self._analytics.run_transaction(work)
        return EventsAccepted(accepted=accepted, skipped=total - accepted)
