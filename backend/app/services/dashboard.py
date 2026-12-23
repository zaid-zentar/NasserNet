"""Admin dashboard, built from pre-aggregated daily documents.

One response costs at most 90 small ``dailyStats`` reads, one count aggregation
(new orders waiting), and one read of the active catalog (also needed for low
stock and recommendations). Responses are cached in memory for 60 seconds per
range and per process.
"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any

from app.repositories import ProductRepository
from app.repositories.analytics import AnalyticsRepository
from app.schemas import (
    DailyPoint,
    Dashboard,
    DashboardKpis,
    DashboardRange,
    LowStockItem,
    Product,
    ProductMetric,
)
from app.services.recommendations import (
    IDLE_DAYS,
    LOW_STOCK_THRESHOLD,
    CityActivity,
    ProductActivity,
    recommend,
)
from app.services.stats import merge_delta

RANGE_DAYS: dict[str, int] = {"7d": 7, "30d": 30, "90d": 90}
TOP_N = 10
CACHE_SECONDS = 60.0


def _utcnow() -> datetime:
    return datetime.now(UTC)


class TtlCache:
    """Tiny thread-safe cache: one dashboard per range, per process."""

    def __init__(self, ttl_seconds: float, *, clock: Callable[[], float] = time.monotonic):
        self._ttl = ttl_seconds
        self._clock = clock
        self._items: dict[str, tuple[float, Dashboard]] = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> Dashboard | None:
        with self._lock:
            item = self._items.get(key)
            if item is None or item[0] <= self._clock():
                return None
            return item[1]

    def set(self, key: str, value: Dashboard) -> None:
        with self._lock:
            self._items[key] = (self._clock() + self._ttl, value)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()


dashboard_cache = TtlCache(CACHE_SECONDS)


def _days_back(today: date, count: int) -> list[str]:
    """``count`` day keys ending today, oldest first."""
    return [(today - timedelta(days=offset)).isoformat() for offset in range(count - 1, -1, -1)]


def _sum_days(stats: dict[str, dict[str, Any]], days: list[str]) -> dict[str, Any]:
    totals: dict[str, Any] = {}
    for day in days:
        merge_delta(totals, stats.get(day, {}))
    return totals


def _orders(day_stats: dict[str, Any]) -> int:
    return sum(int(n) for n in day_stats.get("statusCounts", {}).values())


def _rate(part: float, whole: float) -> float:
    return round(part / whole, 4) if whole else 0.0


class DashboardService:
    def __init__(
        self,
        analytics: AnalyticsRepository,
        products: ProductRepository,
        *,
        clock: Callable[[], datetime] = _utcnow,
        cache: TtlCache | None = None,
    ) -> None:
        self._analytics = analytics
        self._products = products
        self._clock = clock
        self._cache = dashboard_cache if cache is None else cache

    def get(self, range_: DashboardRange) -> Dashboard:
        cached = self._cache.get(range_)
        if cached is not None:
            return cached
        dashboard = self._build(range_)
        self._cache.set(range_, dashboard)
        return dashboard

    def _build(self, range_: DashboardRange) -> Dashboard:
        now = self._clock()
        today = now.date()
        range_days = _days_back(today, RANGE_DAYS[range_])
        idle_days = _days_back(today, IDLE_DAYS)
        stats = self._analytics.get_daily_stats(sorted(set(range_days) | set(idle_days)))
        totals = _sum_days(stats, range_days)
        recent = _sum_days(stats, idle_days)

        status_counts: dict[str, int] = totals.get("statusCounts", {})
        orders = sum(int(n) for n in status_counts.values())
        cancelled = int(status_counts.get("cancelled", 0))
        kept = orders - cancelled - int(status_counts.get("returned", 0))
        revenue = int(totals.get("revenue", 0))
        sessions = int(totals.get("viewSessions", 0))
        kpis = DashboardKpis(
            orders=orders,
            revenue=revenue,
            average_order_value=round(revenue / kept) if kept > 0 else 0,
            new_orders_waiting=self._analytics.count_orders_with_status("new"),
            conversion_rate=_rate(orders, sessions),
            cancellation_rate=_rate(cancelled, orders),
            sessions_with_views=sessions,
        )
        series = [
            DailyPoint(
                date=day,
                orders=_orders(stats.get(day, {})),
                revenue=int(stats.get(day, {}).get("revenue", 0)),
            )
            for day in range_days
        ]

        active = self._products.list_active()
        by_id = {p.id: p for p in active}
        sold: dict[str, int] = totals.get("sold", {})
        views: dict[str, int] = totals.get("views", {})
        clicks: dict[str, int] = totals.get("clicks", {})

        activity = [
            ProductActivity(
                product=p,
                views=int(views.get(p.id, 0)),
                sold=int(sold.get(p.id, 0)),
                views_last_14_days=int(recent.get("views", {}).get(p.id, 0)),
            )
            for p in active
        ]
        cities = [
            CityActivity(
                name=str(totals.get("cityNames", {}).get(key, key)),
                orders=sum(int(n) for n in counts.values()),
                cancelled=int(counts.get("cancelled", 0)),
                no_answer=int(counts.get("no_answer", 0)),
            )
            for key, counts in totals.get("cities", {}).items()
        ]

        return Dashboard(
            range=range_,
            generated_at=now,
            kpis=kpis,
            series=series,
            best_selling=self._top(sold, by_id),
            most_clicked=self._top(clicks, by_id),
            most_viewed=self._top(views, by_id),
            low_stock=[
                LowStockItem(product_id=p.id, title=p.title, stock=p.stock)
                for p in sorted(active, key=lambda p: (p.stock, p.title.fr))
                if p.stock <= LOW_STOCK_THRESHOLD
            ],
            recommendations=recommend(activity, cities, now=now),
        )

    def _top(self, counts: dict[str, int], by_id: dict[str, Product]) -> list[ProductMetric]:
        ranked = sorted(
            ((pid, int(n)) for pid, n in counts.items() if int(n) > 0),
            key=lambda item: (-item[1], item[0]),
        )[:TOP_N]
        metrics = []
        for product_id, value in ranked:
            product = by_id.get(product_id) or self._products.get(product_id)
            metrics.append(
                ProductMetric(
                    product_id=product_id,
                    title=product.title if product else None,
                    value=value,
                )
            )
        return metrics
