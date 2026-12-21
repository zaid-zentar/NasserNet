"""One test group per recommendation rule: positive, boundary and negative cases."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.schemas import Product
from app.services.recommendations import (
    CityActivity,
    ProductActivity,
    check_city_delivery,
    feature_on_home,
    promote_or_archive,
    recommend,
    restock_now,
    review_price_or_photos,
)
from tests.fakes import product_data

NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
OLD = NOW - timedelta(days=60)


def _product(product_id: str, **fields: Any) -> Product:
    fields.setdefault("createdAt", OLD)
    data = product_data(slug=product_id.replace("_", "-"), **fields)
    return Product.model_validate({**data, "id": product_id})


def _activity(
    product_id: str, *, views: int = 0, sold: int = 0, recent: int | None = None, **fields: Any
) -> ProductActivity:
    return ProductActivity(
        product=_product(product_id, **fields),
        views=views,
        sold=sold,
        views_last_14_days=views if recent is None else recent,
    )


def _ids(items: list[Any]) -> list[str | None]:
    return [item.product_id for item in items]


# --- (a) many views, low conversion ---------------------------------------------------


def test_rule_a_flags_high_views_with_low_conversion() -> None:
    products = [
        _activity("a", views=10, sold=2),  # 20%
        _activity("b", views=20, sold=4),  # 20%
        _activity("c", views=30, sold=3),  # 10%
        _activity("d", views=40, sold=8),  # 20%
        _activity("hot", views=500, sold=1),  # 0.2%: way above p75 views, below median
    ]

    (found,) = review_price_or_photos(products)

    assert found.product_id == "hot"
    assert found.type == "review_price_or_photos"
    assert found.message_key == "dashboard.recommendations.reviewPriceOrPhotos"
    assert found.severity == "medium"
    assert found.params["views"] == 500
    assert found.params["medianConversionRate"] == 0.2


def test_rule_a_ignores_high_views_that_convert_well() -> None:
    products = [
        _activity("a", views=10, sold=1),
        _activity("b", views=20, sold=2),
        _activity("c", views=30, sold=3),
        _activity("hot", views=500, sold=200),
    ]

    assert review_price_or_photos(products) == []


def test_rule_a_needs_enough_viewed_products() -> None:
    products = [_activity("a", views=10), _activity("b", views=900), _activity("c")]

    assert review_price_or_photos(products) == []


# --- (b) low stock, selling well ---------------------------------------------------------


def test_rule_b_restock_when_low_stock_sells_above_average() -> None:
    products = [
        _activity("fast", sold=30, stock=5),  # at the threshold
        _activity("slow_low", sold=1, stock=2),  # low stock but below average
        _activity("fast_full", sold=40, stock=6),  # sells well but stock is fine
        _activity("idle", sold=0, stock=0),
    ]  # average sold = 17.75

    (found,) = restock_now(products)

    assert found.product_id == "fast"
    assert found.severity == "high"
    assert found.params == {"stock": 5, "sold": 30, "averageSold": 17.75}


def test_rule_b_nothing_without_products() -> None:
    assert restock_now([]) == []


# --- (c) top rated, not featured --------------------------------------------------------------


@pytest.mark.parametrize(
    ("fields", "expected"),
    [
        ({"ratingAvg": 4.5, "ratingCount": 5, "isFeatured": False}, True),
        ({"ratingAvg": 4.9, "ratingCount": 40, "isFeatured": False}, True),
        ({"ratingAvg": 4.49, "ratingCount": 50, "isFeatured": False}, False),
        ({"ratingAvg": 5.0, "ratingCount": 4, "isFeatured": False}, False),
        ({"ratingAvg": 5.0, "ratingCount": 50, "isFeatured": True}, False),
    ],
)
def test_rule_c_feature_top_rated(fields: dict[str, Any], expected: bool) -> None:
    found = feature_on_home([_activity("p", **fields)])

    assert _ids(found) == (["p"] if expected else [])
    if expected:
        assert found[0].severity == "low"
        assert found[0].message_key == "dashboard.recommendations.featureOnHome"


# --- (d) no views in 14 days -------------------------------------------------------------------


def test_rule_d_flags_products_without_recent_views() -> None:
    products = [
        _activity("idle", views=50, recent=0),  # viewed earlier in the range, not lately
        _activity("busy", recent=3),
        _activity("new", recent=0, createdAt=NOW - timedelta(days=3)),  # too new to judge
        _activity("exactly_14", recent=0, createdAt=NOW - timedelta(days=14)),
    ]

    found = promote_or_archive(products, now=NOW)

    assert _ids(found) == ["idle", "exactly_14"]
    assert found[0].params == {"days": 14}
    assert found[0].message_key == "dashboard.recommendations.promoteOrArchive"


# --- (e) cities with failed deliveries ------------------------------------------------------------


@pytest.mark.parametrize(
    ("city", "flagged"),
    [
        (CityActivity("Fès", orders=10, cancelled=4), True),  # 40% cancelled
        (CityActivity("Tanger", orders=10, no_answer=4), True),  # 40% no answer
        (CityActivity("Rabat", orders=10, cancelled=3), False),  # exactly 30%
        (CityActivity("Agadir", orders=10, cancelled=2, no_answer=2), False),  # 20% each
        (CityActivity("Oujda", orders=4, cancelled=4), False),  # under 5 orders
        (CityActivity("Meknès", orders=5, no_answer=2), True),  # 40% at the minimum
    ],
)
def test_rule_e_checks_cities(city: CityActivity, flagged: bool) -> None:
    found = check_city_delivery([city])

    assert len(found) == int(flagged)
    if flagged:
        assert found[0].product_id is None
        assert found[0].params["city"] == city.name
        assert found[0].severity == "high"
        assert found[0].message_key == "dashboard.recommendations.checkCityDelivery"


# --- Engine -------------------------------------------------------------------------


def test_recommend_runs_every_rule_most_severe_first() -> None:
    products = [
        _activity("star", ratingAvg=4.8, ratingCount=12, recent=1, views=1),
        _activity("runner", sold=20, stock=1, views=1),
        _activity("idle", recent=0),
    ]
    cities = [CityActivity("Fès", orders=6, cancelled=3)]

    found = recommend(products, cities, now=NOW)

    assert [(r.severity, r.type) for r in found] == [
        ("high", "check_city_delivery"),
        ("high", "restock_now"),
        ("low", "feature_on_home"),
        ("low", "promote_or_archive"),
    ]
    assert all(r.message_key.startswith("dashboard.recommendations.") for r in found)
    # Keys only: no sentence anywhere in the output.
    assert all(" " not in r.message_key for r in found)


def test_recommend_is_empty_for_a_quiet_healthy_store() -> None:
    products = [_activity("p", views=5, sold=1, stock=50, recent=2)]

    assert recommend(products, [], now=NOW) == []
