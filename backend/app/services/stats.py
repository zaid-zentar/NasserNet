"""Pre-aggregated daily statistics: ``dailyStats/{YYYY-MM-DD}`` (UTC days).

The dashboard reads at most 90 of these small documents instead of scanning
orders and events. Writers add *deltas*: nested maps whose integers are applied
as atomic Firestore increments (no read, so no transaction contention) and whose
strings are stored as-is. A day document looks like::

    {
      "date": "2026-12-21",
      "statusCounts": {"new": 3, "confirmed": 5, "cancelled": 1},
      "revenue": 4280,               # MAD, orders neither cancelled nor returned
      "sold": {"<productId>": 7},    # units, cancelled and returned taken back out
      "views": {"<productId>": 120},
      "clicks": {"<productId>": 14},
      "viewSessions": 85,            # sessions with at least one product view
      "cities": {"casablanca": {"new": 2, "cancelled": 1}},
      "cityNames": {"casablanca": "Casablanca"}
    }

Orders count on the day they were *placed*: a later status change adjusts that
same day, so "orders placed in the last 7 days" stays correct.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from app.schemas import CLOSED_STATUSES, Order
from app.utils.slugs import slugify

COLLECTION = "dailyStats"

Delta = dict[str, Any]


def day_key(moment: datetime) -> str:
    return moment.date().isoformat()


def city_key(city: str) -> str:
    return slugify(city, fallback="unknown")


def _units(order: Order, sign: int) -> dict[str, int]:
    units: dict[str, int] = {}
    for item in order.items:
        units[item.product_id] = units.get(item.product_id, 0) + sign * item.qty
    return units


def order_placed_delta(order: Order) -> Delta:
    key = city_key(order.customer.city)
    return {
        "date": day_key(order.created_at),
        "statusCounts": {order.status: 1},
        "revenue": order.total,
        "sold": _units(order, +1),
        "cities": {key: {order.status: 1}},
        "cityNames": {key: order.customer.city},
    }


def status_change_delta(order: Order, new_status: str) -> Delta:
    """Move the order between status buckets; a cancelled or returned order also takes
    back its revenue and units."""
    if new_status == order.status:
        return {}
    key = city_key(order.customer.city)
    delta: Delta = {
        "date": day_key(order.created_at),
        "statusCounts": {order.status: -1, new_status: 1},
        "cities": {key: {order.status: -1, new_status: 1}},
    }
    if new_status in CLOSED_STATUSES and order.status not in CLOSED_STATUSES:
        delta["revenue"] = -order.total
        delta["sold"] = _units(order, -1)
    return delta


def order_removed_delta(order: Order) -> Delta:
    key = city_key(order.customer.city)
    delta: Delta = {
        "date": day_key(order.created_at),
        "statusCounts": {order.status: -1},
        "cities": {key: {order.status: -1}},
    }
    if order.status not in CLOSED_STATUSES:
        delta["revenue"] = -order.total
        delta["sold"] = _units(order, -1)
    return delta


def merge_delta(target: dict[str, Any], delta: Delta) -> None:
    """Apply ``delta`` to a plain dict the way Firestore applies it (used by fakes
    and by the dashboard when summing days)."""
    for name, value in delta.items():
        if isinstance(value, dict):
            merge_delta(target.setdefault(name, {}), value)
        elif isinstance(value, bool) or not isinstance(value, int | float):
            target[name] = value
        else:
            target[name] = target.get(name, 0) + value
