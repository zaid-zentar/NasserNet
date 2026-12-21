"""Dashboard recommendations: a small, deterministic rule engine.

Every rule reads the same inputs (per-product activity over the dashboard range,
plus per-city order outcomes) and returns :class:`Recommendation` items with a
translation key, parameters for that text, and a severity. No text is hardcoded:
the admin UI translates ``messageKey`` in ar, fr and en.

Rules:

(a) ``review_price_or_photos``: views above the 75th percentile but conversion
    (units sold / views) below the median.
(b) ``restock_now``: stock at or below 5 and above-average sales.
(c) ``feature_on_home``: rating at least 4.5 from at least 5 reviews, not featured.
(d) ``promote_or_archive``: no views in the last 14 days (products older than that).
(e) ``check_city_delivery``: in a city with at least 5 orders, cancellations or
    no-answers above 30%.
"""

from __future__ import annotations

import statistics
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta

from app.schemas import Product, Recommendation, Severity

LOW_STOCK_THRESHOLD = 5
TOP_RATING = 4.5
MIN_REVIEWS_FOR_FEATURE = 5
IDLE_DAYS = 14
CITY_MIN_ORDERS = 5
CITY_MAX_FAILURE_RATE = 0.30
# Percentiles over fewer products than this would be noise.
MIN_PRODUCTS_FOR_PERCENTILES = 4

_SEVERITY_ORDER: dict[Severity, int] = {"high": 0, "medium": 1, "low": 2}


@dataclass(frozen=True)
class ProductActivity:
    product: Product
    views: int = 0
    sold: int = 0
    views_last_14_days: int = 0

    @property
    def conversion(self) -> float:
        return self.sold / self.views if self.views else 0.0


@dataclass(frozen=True)
class CityActivity:
    name: str
    orders: int
    cancelled: int = 0
    no_answer: int = 0


def _recommendation(
    kind: str,
    key: str,
    severity: Severity,
    *,
    product_id: str | None = None,
    **params: str | int | float,
) -> Recommendation:
    return Recommendation(
        type=kind,
        product_id=product_id,
        message_key=f"dashboard.recommendations.{key}",
        params=params,
        severity=severity,
    )


def review_price_or_photos(products: list[ProductActivity]) -> list[Recommendation]:
    viewed = [p for p in products if p.views > 0]
    if len(viewed) < MIN_PRODUCTS_FOR_PERCENTILES:
        return []
    p75_views = statistics.quantiles([p.views for p in viewed], n=4, method="inclusive")[2]
    median_conversion = statistics.median(p.conversion for p in viewed)
    return [
        _recommendation(
            "review_price_or_photos",
            "reviewPriceOrPhotos",
            "medium",
            product_id=p.product.id,
            views=p.views,
            conversionRate=round(p.conversion, 4),
            medianConversionRate=round(median_conversion, 4),
        )
        for p in viewed
        if p.views > p75_views and p.conversion < median_conversion
    ]


def restock_now(products: list[ProductActivity]) -> list[Recommendation]:
    if not products:
        return []
    average_sold = sum(p.sold for p in products) / len(products)
    return [
        _recommendation(
            "restock_now",
            "restockNow",
            "high",
            product_id=p.product.id,
            stock=p.product.stock,
            sold=p.sold,
            averageSold=round(average_sold, 2),
        )
        for p in products
        if p.product.stock <= LOW_STOCK_THRESHOLD and p.sold > average_sold
    ]


def feature_on_home(products: list[ProductActivity]) -> list[Recommendation]:
    return [
        _recommendation(
            "feature_on_home",
            "featureOnHome",
            "low",
            product_id=p.product.id,
            ratingAvg=p.product.rating_avg,
            ratingCount=p.product.rating_count,
        )
        for p in products
        if p.product.rating_avg >= TOP_RATING
        and p.product.rating_count >= MIN_REVIEWS_FOR_FEATURE
        and not p.product.is_featured
    ]


def promote_or_archive(products: list[ProductActivity], *, now: datetime) -> list[Recommendation]:
    cutoff = now - timedelta(days=IDLE_DAYS)
    return [
        _recommendation(
            "promote_or_archive",
            "promoteOrArchive",
            "low",
            product_id=p.product.id,
            days=IDLE_DAYS,
        )
        for p in products
        if p.views_last_14_days == 0 and p.product.created_at <= cutoff
    ]


def check_city_delivery(cities: Iterable[CityActivity]) -> list[Recommendation]:
    found = []
    for city in cities:
        if city.orders < CITY_MIN_ORDERS:
            continue
        cancellation_rate = city.cancelled / city.orders
        no_answer_rate = city.no_answer / city.orders
        if max(cancellation_rate, no_answer_rate) > CITY_MAX_FAILURE_RATE:
            found.append(
                _recommendation(
                    "check_city_delivery",
                    "checkCityDelivery",
                    "high",
                    city=city.name,
                    orders=city.orders,
                    cancellationRate=round(cancellation_rate, 4),
                    noAnswerRate=round(no_answer_rate, 4),
                )
            )
    return found


def recommend(
    products: list[ProductActivity], cities: list[CityActivity], *, now: datetime
) -> list[Recommendation]:
    """Every rule's findings, most severe first, then by rule and product."""
    rules: list[Callable[[], list[Recommendation]]] = [
        lambda: review_price_or_photos(products),
        lambda: restock_now(products),
        lambda: feature_on_home(products),
        lambda: promote_or_archive(products, now=now),
        lambda: check_city_delivery(cities),
    ]
    found = [item for rule in rules for item in rule()]
    return sorted(
        found,
        key=lambda r: (_SEVERITY_ORDER[r.severity], r.type, r.product_id or "", str(r.params)),
    )
