"""GET /api/v1/admin/dashboard built from daily stats written by real order and event flows."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core import security
from app.routers.deps import (
    get_dashboard_service,
    get_event_service,
    get_order_service,
)
from app.services import OrderService
from app.services.analytics import EventService
from app.services.dashboard import DashboardService, TtlCache
from app.services.stats import (
    merge_delta,
    order_placed_delta,
    order_removed_delta,
    status_change_delta,
)
from tests.fakes import (
    FakeAnalyticsRepository,
    FakeOrderRepository,
    FakeProductRepository,
    FakeSettingsRepository,
    product_data,
    settings_data,
)
from tests.test_main import _build_app

ADMIN = {"Authorization": "Bearer admin-token"}
BROWSER = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0"}


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 12, 21, 10, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


class ManualTime:
    def __init__(self) -> None:
        self.value = 1000.0

    def __call__(self) -> float:
        return self.value


@pytest.fixture
def products() -> FakeProductRepository:
    repo = FakeProductRepository()
    created = datetime(2026, 10, 1, tzinfo=UTC)
    repo.docs["buds"] = product_data(slug="buds", priceAfter=200, stock=50, createdAt=created)
    repo.docs["shirt"] = product_data(
        slug="shirt", priceBefore=100, priceAfter=100, stock=3, createdAt=created
    )
    repo.docs["lamp"] = product_data(
        slug="lamp", stock=40, ratingAvg=4.8, ratingCount=9, createdAt=created
    )
    return repo


@pytest.fixture
def orders(products: FakeProductRepository) -> FakeOrderRepository:
    return FakeOrderRepository(products)


@pytest.fixture
def analytics(
    products: FakeProductRepository, orders: FakeOrderRepository
) -> FakeAnalyticsRepository:
    return FakeAnalyticsRepository(products, orders)


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def cache_time() -> ManualTime:
    return ManualTime()


@pytest.fixture
def client(
    products: FakeProductRepository,
    orders: FakeOrderRepository,
    analytics: FakeAnalyticsRepository,
    clock: Clock,
    cache_time: ManualTime,
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[TestClient]:
    def fake_verify(token: str) -> dict[str, Any]:
        if token == "admin-token":
            return {"uid": "admin-1", "admin": True}
        return {"uid": "customer-1"}

    monkeypatch.setattr(security, "verify_id_token", fake_verify)
    app: FastAPI = _build_app()
    settings = FakeSettingsRepository(settings_data(deliveryFee=30, freeDeliveryThreshold=10_000))
    cache = TtlCache(60, clock=cache_time)
    app.dependency_overrides[get_order_service] = lambda: OrderService(
        orders, settings, clock=clock
    )
    app.dependency_overrides[get_event_service] = lambda: EventService(analytics, clock=clock)
    app.dependency_overrides[get_dashboard_service] = lambda: DashboardService(
        analytics, products, clock=clock, cache=cache
    )
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def _place(client: TestClient, product_id: str, qty: int, *, city: str, phone: str) -> str:
    body = {
        "items": [{"productId": product_id, "qty": qty}],
        "customer": {
            "fullName": "Client Test",
            "phone": phone,
            "city": city,
            "address": "12 Rue Hassan II",
        },
        "lang": "fr",
    }
    response = client.post("/api/v1/orders", json=body)
    assert response.status_code == 201, response.text
    return response.json()["publicCode"]


def _order_id(orders: FakeOrderRepository, code: str) -> str:
    return next(i for i, doc in orders.docs.items() if doc["publicCode"] == code)


def _view(client: TestClient, session: str, *product_ids: str) -> None:
    events = [{"type": "product_view", "productId": pid} for pid in product_ids]
    body = {"sessionId": session, "lang": "fr", "events": events}
    assert client.post("/api/v1/events", json=body, headers=BROWSER).status_code == 202


def test_dashboard_kpis_series_and_top_lists(
    client: TestClient, orders: FakeOrderRepository, clock: Clock
) -> None:
    for n in range(4):
        _view(client, f"session_{n:04d}", "buds")
    _view(client, "session_0000", "shirt")
    client.post(
        "/api/v1/events",
        json={
            "sessionId": "session_0001",
            "lang": "fr",
            "events": [{"type": "product_click", "productId": "shirt"}],
        },
        headers=BROWSER,
    )
    first = _place(client, "buds", 2, city="Casablanca", phone="0611111111")  # 400 + 30
    _place(client, "shirt", 1, city="Casablanca", phone="0622222222")  # 100 + 30
    clock.now -= timedelta(days=1)
    cancelled = _place(client, "buds", 1, city="Fès", phone="0633333333")  # 200 + 30
    clock.now += timedelta(days=1)
    client.patch(
        f"/api/v1/admin/orders/{_order_id(orders, cancelled)}",
        json={"status": "cancelled"},
        headers=ADMIN,
    )
    client.patch(
        f"/api/v1/admin/orders/{_order_id(orders, first)}",
        json={"status": "confirmed"},
        headers=ADMIN,
    )

    response = client.get("/api/v1/admin/dashboard", params={"range": "7d"}, headers=ADMIN)

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    body = response.json()
    assert body["range"] == "7d"
    assert body["kpis"] == {
        "orders": 3,
        "revenue": 430 + 130,  # the cancelled order is excluded
        "averageOrderValue": 280,
        "newOrdersWaiting": 1,
        "conversionRate": 0.75,  # 3 orders / 4 sessions with product views
        "cancellationRate": 0.3333,
        "sessionsWithViews": 4,
    }
    assert len(body["series"]) == 7
    assert body["series"][-1] == {"date": "2026-12-21", "orders": 2, "revenue": 560}
    assert body["series"][-2] == {"date": "2026-12-20", "orders": 1, "revenue": 0}
    assert [(m["productId"], m["value"]) for m in body["bestSelling"]] == [
        ("buds", 2),
        ("shirt", 1),
    ]
    assert body["bestSelling"][0]["title"]["fr"]
    assert [(m["productId"], m["value"]) for m in body["mostViewed"]] == [("buds", 4), ("shirt", 1)]
    assert [(m["productId"], m["value"]) for m in body["mostClicked"]] == [("shirt", 1)]
    assert body["lowStock"] == [
        {"productId": "shirt", "title": body["lowStock"][0]["title"], "stock": 2}
    ]
    types = {(r["type"], r["productId"]) for r in body["recommendations"]}
    assert ("restock_now", "shirt") not in types  # sold 1, average is 1: not above
    assert ("feature_on_home", "lamp") in types
    assert ("promote_or_archive", "lamp") in types  # no views in 14 days


def test_dashboard_reads_only_daily_documents(
    client: TestClient, analytics: FakeAnalyticsRepository
) -> None:
    client.get("/api/v1/admin/dashboard", params={"range": "90d"}, headers=ADMIN)

    (days,) = analytics.daily_reads
    assert len(days) == 90
    assert days[-1] == "2026-12-21"


def test_city_rule_comes_through_the_dashboard(
    client: TestClient, orders: FakeOrderRepository, products: FakeProductRepository
) -> None:
    products.docs["buds"]["stock"] = 500
    codes = [_place(client, "buds", 1, city="Fès", phone=f"06000000{n:02d}") for n in range(5)]
    for code in codes[:2]:
        client.patch(
            f"/api/v1/admin/orders/{_order_id(orders, code)}",
            json={"status": "no_answer"},
            headers=ADMIN,
        )

    body = client.get("/api/v1/admin/dashboard", headers=ADMIN).json()

    (city_rule,) = [r for r in body["recommendations"] if r["type"] == "check_city_delivery"]
    assert city_rule["params"] == {
        "city": "Fès",
        "orders": 5,
        "cancellationRate": 0.0,
        "noAnswerRate": 0.4,
    }


def test_dashboard_is_cached_for_sixty_seconds(
    client: TestClient, analytics: FakeAnalyticsRepository, cache_time: ManualTime
) -> None:
    client.get("/api/v1/admin/dashboard", headers=ADMIN)
    client.get("/api/v1/admin/dashboard", headers=ADMIN)
    assert len(analytics.daily_reads) == 1

    client.get("/api/v1/admin/dashboard", params={"range": "7d"}, headers=ADMIN)
    assert len(analytics.daily_reads) == 2  # cached per range

    cache_time.value += 61
    client.get("/api/v1/admin/dashboard", headers=ADMIN)
    assert len(analytics.daily_reads) == 3


def test_empty_store_dashboard(client: TestClient) -> None:
    body = client.get("/api/v1/admin/dashboard", params={"range": "30d"}, headers=ADMIN).json()

    assert body["kpis"]["orders"] == 0
    assert body["kpis"]["conversionRate"] == 0.0
    assert body["kpis"]["averageOrderValue"] == 0
    assert len(body["series"]) == 30
    assert body["bestSelling"] == []


def test_dashboard_range_is_validated(client: TestClient) -> None:
    assert (
        client.get("/api/v1/admin/dashboard", params={"range": "1y"}, headers=ADMIN).status_code
        == 422
    )


def test_dashboard_is_admin_only(client: TestClient) -> None:
    assert client.get("/api/v1/admin/dashboard").status_code == 401
    customer = {"Authorization": "Bearer customer-token"}
    assert client.get("/api/v1/admin/dashboard", headers=customer).status_code == 403


def test_deleting_orders_updates_the_daily_stats(
    client: TestClient, orders: FakeOrderRepository
) -> None:
    code = _place(client, "buds", 1, city="Rabat", phone="0644444444")
    order_id = _order_id(orders, code)

    client.delete(f"/api/v1/admin/orders/{order_id}", headers=ADMIN)

    day = orders.daily_stats["2026-12-21"]
    assert day["statusCounts"] == {"new": 0}
    assert day["revenue"] == 0
    assert day["sold"] == {"buds": 0}


def test_stat_deltas_balance_out() -> None:
    from app.schemas import Order

    order = Order.model_validate(
        {
            "id": "o1",
            "publicCode": "NN-2026-000001",
            "items": [
                {
                    "productId": "p",
                    "title": {"ar": "a", "fr": "f", "en": "e"},
                    "price": 50,
                    "qty": 2,
                }
            ],
            "customer": {"fullName": "X", "phone": "+212600000000", "city": "Fès", "address": "y"},
            "subtotal": 100,
            "deliveryFee": 30,
            "total": 130,
            "lang": "fr",
            "createdAt": datetime(2026, 12, 21, tzinfo=UTC),
            "updatedAt": datetime(2026, 12, 21, tzinfo=UTC),
        }
    )
    day: dict[str, Any] = {}

    merge_delta(day, order_placed_delta(order))
    merge_delta(day, status_change_delta(order, "cancelled"))
    cancelled = order.model_copy(update={"status": "cancelled"})
    merge_delta(day, order_removed_delta(cancelled))

    assert day["statusCounts"] == {"new": 0, "cancelled": 0}
    assert day["revenue"] == 0
    assert day["sold"] == {"p": 0}
    assert day["cities"] == {"fes": {"new": 0, "cancelled": 0}}
    assert day["cityNames"] == {"fes": "Fès"}
    assert status_change_delta(order, "new") == {}
