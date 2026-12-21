"""POST /api/v1/events: whitelist, bot filter, dedupe, counters, retention; order_placed."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.routers.deps import get_event_service, get_order_service
from app.services import OrderService
from app.services.analytics import (
    DEDUPE_WINDOW,
    EventService,
    dedupe_key,
    is_duplicate,
    view_session_key,
)
from app.utils.bots import is_bot
from tests.fakes import (
    FakeAnalyticsRepository,
    FakeOrderRepository,
    FakeProductRepository,
    FakeSettingsRepository,
    product_data,
    settings_data,
)
from tests.test_main import _build_app

BROWSER = (
    "Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36"
)
SESSION = "sess_0123456789abcdef"


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 12, 21, 10, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


@pytest.fixture
def products() -> FakeProductRepository:
    repo = FakeProductRepository()
    repo.docs["p1"] = product_data(slug="one", views=0, clicks=0, stock=50)
    repo.docs["p2"] = product_data(slug="two", views=0, clicks=0)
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
def client(
    analytics: FakeAnalyticsRepository,
    orders: FakeOrderRepository,
    clock: Clock,
) -> Iterator[TestClient]:
    app: FastAPI = _build_app()
    app.dependency_overrides[get_event_service] = lambda: EventService(analytics, clock=clock)
    settings = FakeSettingsRepository(settings_data())
    app.dependency_overrides[get_order_service] = lambda: OrderService(
        orders, settings, clock=clock
    )
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def _post(
    client: TestClient, events: list[dict[str, Any]], *, ua: str | None = BROWSER, **body: Any
) -> Any:
    headers = {"User-Agent": ua} if ua is not None else {"User-Agent": ""}
    payload = {"sessionId": SESSION, "lang": "fr", "events": events, **body}
    return client.post("/api/v1/events", json=payload, headers=headers)


def view(product_id: str = "p1") -> dict[str, Any]:
    return {"type": "product_view", "productId": product_id}


# --- Whitelist and request shape ---------------------------------------------------


@pytest.mark.parametrize(
    "event",
    [
        {"type": "product_view", "productId": "p1"},
        {"type": "product_click", "productId": "p1"},
        {"type": "add_to_cart", "productId": "p1"},
        {"type": "checkout_start"},
    ],
)
def test_allowed_event_types(
    client: TestClient, analytics: FakeAnalyticsRepository, event: dict[str, Any]
) -> None:
    response = _post(client, [event])

    assert response.status_code == 202
    assert response.json() == {"accepted": 1, "skipped": 0}
    assert analytics.events[0]["type"] == event["type"]


def test_a_text_plain_body_is_accepted_for_send_beacon(
    client: TestClient, analytics: FakeAnalyticsRepository
) -> None:
    """navigator.sendBeacon sends JSON as text/plain to avoid a CORS preflight."""
    payload = {"sessionId": SESSION, "lang": "ar", "events": [view()]}

    response = client.post(
        "/api/v1/events",
        content=json.dumps(payload),
        headers={"Content-Type": "text/plain;charset=UTF-8", "User-Agent": BROWSER},
    )

    assert response.status_code == 202
    assert response.json() == {"accepted": 1, "skipped": 0}
    assert analytics.events[0]["lang"] == "ar"


@pytest.mark.parametrize("raw", ["", "not json", '{"sessionId": "sess_0123456789abcdef"}'])
def test_a_bad_text_plain_body_is_a_validation_error(client: TestClient, raw: str) -> None:
    response = client.post(
        "/api/v1/events", content=raw, headers={"Content-Type": "text/plain", "User-Agent": BROWSER}
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


@pytest.mark.parametrize("event_type", ["order_placed", "page_view", "purchase", ""])
def test_other_event_types_are_rejected(
    client: TestClient, analytics: FakeAnalyticsRepository, event_type: str
) -> None:
    response = _post(client, [{"type": event_type, "productId": "p1"}])

    assert response.status_code == 422
    assert analytics.events == []


@pytest.mark.parametrize(
    "body",
    [
        {"sessionId": None},
        {"sessionId": ""},
        {"sessionId": "short"},
        {"sessionId": "has spaces in it!"},
    ],
)
def test_session_id_is_required(
    client: TestClient, analytics: FakeAnalyticsRepository, body: dict[str, Any]
) -> None:
    assert _post(client, [view()], **body).status_code == 422
    assert analytics.events == []


def test_missing_session_id_is_rejected(client: TestClient) -> None:
    response = client.post(
        "/api/v1/events", json={"lang": "fr", "events": [view()]}, headers={"User-Agent": BROWSER}
    )

    assert response.status_code == 422


def test_at_most_twenty_events_per_request(client: TestClient) -> None:
    events = [{"type": "add_to_cart", "productId": "p1"}] * 21

    assert _post(client, events).status_code == 422
    assert _post(client, []).status_code == 422


def test_product_events_need_a_product(client: TestClient) -> None:
    assert _post(client, [{"type": "product_view"}]).status_code == 422


def test_unknown_products_are_skipped(
    client: TestClient, analytics: FakeAnalyticsRepository
) -> None:
    response = _post(client, [view("ghost"), view("p1")])

    assert response.json() == {"accepted": 1, "skipped": 1}
    assert [e["productId"] for e in analytics.events] == ["p1"]


# --- Bot filter ------------------------------------------------------------------------


@pytest.mark.parametrize(
    "ua",
    [
        None,
        "",
        "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
        "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
        "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
        "TelegramBot (like TwitterBot)",
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/120.0",
        "curl/8.4.0",
        "python-requests/2.32.3",
        "Chrome-Lighthouse",
    ],
)
def test_bots_are_ignored(
    client: TestClient,
    analytics: FakeAnalyticsRepository,
    products: FakeProductRepository,
    ua: str | None,
) -> None:
    response = _post(client, [view()], ua=ua)

    assert response.status_code == 202
    assert response.json() == {"accepted": 0, "skipped": 1}
    assert analytics.events == []
    assert products.docs["p1"]["views"] == 0


@pytest.mark.parametrize(
    "ua",
    [
        BROWSER,
        "Mozilla/5.0 (Linux; Android 12; CUBOT X30 Build/SP1A.210812.016) AppleWebKit/537.36 "
        "Chrome/120.0 Mobile Safari/537.36",
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 "
        "(KHTML, like Gecko) Mobile/15E148 Instagram 307.0.0",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0",
    ],
)
def test_real_browsers_are_not_bots(ua: str) -> None:
    assert is_bot(ua) is False


# --- Dedupe ----------------------------------------------------------------------------


def test_same_session_product_and_type_counts_once_in_thirty_minutes(
    client: TestClient,
    analytics: FakeAnalyticsRepository,
    products: FakeProductRepository,
    clock: Clock,
) -> None:
    assert _post(client, [view(), view()]).json() == {"accepted": 1, "skipped": 1}

    clock.now += timedelta(minutes=29, seconds=59)
    assert _post(client, [view()]).json() == {"accepted": 0, "skipped": 1}

    clock.now += timedelta(seconds=2)  # 30 minutes after the first view
    assert _post(client, [view()]).json() == {"accepted": 1, "skipped": 0}

    assert products.docs["p1"]["views"] == 2
    assert len(analytics.events) == 2


def test_other_product_type_or_session_is_not_a_duplicate(
    client: TestClient, analytics: FakeAnalyticsRepository
) -> None:
    _post(client, [view()])

    response = _post(
        client,
        [view("p2"), {"type": "product_click", "productId": "p1"}],
    )
    other_session = _post(client, [view()], sessionId="sess_other_session_1")

    assert response.json() == {"accepted": 2, "skipped": 0}
    assert other_session.json() == {"accepted": 1, "skipped": 0}


@pytest.mark.parametrize(
    ("age", "duplicate"),
    [
        (None, False),
        (timedelta(0), True),
        (DEDUPE_WINDOW - timedelta(seconds=1), True),
        (DEDUPE_WINDOW, False),
    ],
)
def test_is_duplicate(age: timedelta | None, duplicate: bool) -> None:
    now = datetime(2026, 12, 21, tzinfo=UTC)

    assert is_duplicate(None if age is None else now - age, now) is duplicate


def test_dedupe_keys_hold_no_session_text() -> None:
    key = dedupe_key(SESSION, "p1", "product_view")

    assert SESSION not in key
    assert len(key) == 64
    assert key != dedupe_key(SESSION, "p1", "product_click")
    assert key != dedupe_key(SESSION, None, "product_view")
    assert view_session_key(SESSION, "2026-12-21") != view_session_key(SESSION, "2026-12-22")


# --- Counters, daily stats and retention --------------------------------------------------


def test_views_and_clicks_are_counted_on_the_product_and_per_day(
    client: TestClient, analytics: FakeAnalyticsRepository, products: FakeProductRepository
) -> None:
    _post(
        client,
        [
            view("p1"),
            view("p2"),
            {"type": "product_click", "productId": "p1"},
            {"type": "add_to_cart", "productId": "p1"},
        ],
    )

    assert (products.docs["p1"]["views"], products.docs["p1"]["clicks"]) == (1, 1)
    assert products.docs["p2"]["views"] == 1
    day = analytics.daily_stats["2026-12-21"]
    assert day["views"] == {"p1": 1, "p2": 1}
    assert day["clicks"] == {"p1": 1}
    assert day["viewSessions"] == 1


def test_a_session_counts_once_per_day_for_conversion(
    client: TestClient, analytics: FakeAnalyticsRepository, clock: Clock
) -> None:
    _post(client, [view("p1")])
    clock.now += timedelta(hours=1)
    _post(client, [view("p2")])
    _post(client, [view("p1")], sessionId="sess_second_visitor")

    assert analytics.daily_stats["2026-12-21"]["viewSessions"] == 2

    clock.now += timedelta(days=1)
    _post(client, [view("p1")])
    assert analytics.daily_stats["2026-12-22"]["viewSessions"] == 1


def test_events_expire_after_ninety_days_and_hold_no_personal_data(
    client: TestClient, analytics: FakeAnalyticsRepository, clock: Clock
) -> None:
    _post(client, [view()])

    (event,) = analytics.events
    assert event["expiresAt"] - event["createdAt"] == timedelta(days=90)
    assert set(event) == {"type", "productId", "sessionId", "lang", "createdAt", "expiresAt"}


def test_one_transaction_per_request(
    client: TestClient, analytics: FakeAnalyticsRepository
) -> None:
    _post(client, [view("p1"), view("p2"), {"type": "checkout_start"}])

    assert analytics.transactions == 1


# --- order_placed comes from the order endpoint ----------------------------------------------


def _order(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "items": [{"productId": "p1", "qty": 1}],
        "customer": {
            "fullName": "Salma Bennani",
            "phone": "0612345678",
            "city": "Rabat",
            "address": "12 Rue Hassan II",
        },
        "lang": "ar",
    }
    body.update(overrides)
    return body


def test_order_endpoint_writes_order_placed_with_a_session(
    client: TestClient, analytics: FakeAnalyticsRepository
) -> None:
    assert client.post("/api/v1/orders", json=_order(sessionId=SESSION)).status_code == 201

    (event,) = analytics.events
    assert event["type"] == "order_placed"
    assert event["sessionId"] == SESSION
    assert event["productId"] is None
    assert event["lang"] == "ar"
    assert event["expiresAt"] - event["createdAt"] == timedelta(days=90)
    assert "phone" not in str(event) and "Salma" not in str(event)


def test_no_order_placed_event_without_analytics_consent(
    client: TestClient, analytics: FakeAnalyticsRepository, orders: FakeOrderRepository
) -> None:
    assert client.post("/api/v1/orders", json=_order()).status_code == 201

    assert analytics.events == []
    assert len(orders.docs) == 1  # the order itself is placed


def test_order_session_id_is_validated(client: TestClient) -> None:
    assert client.post("/api/v1/orders", json=_order(sessionId="no!")).status_code == 422
