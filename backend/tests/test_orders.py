"""Checkout and admin order tests over HTTP, with in-memory repositories."""

from __future__ import annotations

import csv
import io
import logging
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core import security
from app.routers.deps import (
    get_notifier,
    get_order_service,
    get_product_repository,
    get_settings_repository,
)
from app.schemas import Order
from app.services import OrderService
from app.services.notifications import TelegramNotifier, format_new_order_message
from tests.fakes import (
    BASE_TIME,
    FakeOrderRepository,
    FakeProductRepository,
    FakeSettingsRepository,
    product_data,
    settings_data,
)
from tests.test_main import _build_app

ADMIN = {"Authorization": "Bearer admin-token"}
EARBUDS = {"ar": "سماعات", "fr": "Écouteurs Pro", "en": "Earbuds Pro"}
SHIRT = {"ar": "قميص", "fr": "Chemise", "en": "Shirt"}


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 12, 21, 10, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **delta: float) -> None:
        self.now += timedelta(**delta)


class RecordingNotifier:
    def __init__(self) -> None:
        self.orders: list[Order] = []

    def notify_new_order(self, order: Order) -> None:
        self.orders.append(order)

    def notify_new_review(self, review: Any, product_title: str) -> None:
        raise AssertionError("no reviews in order tests")


@pytest.fixture
def products() -> FakeProductRepository:
    repo = FakeProductRepository()
    repo.docs["prod_buds"] = product_data(
        slug="earbuds", title=EARBUDS, priceBefore=299, priceAfter=199, stock=5, soldCount=10
    )
    repo.docs["prod_shirt"] = product_data(
        slug="shirt",
        title=SHIRT,
        priceBefore=150,
        priceAfter=120,
        stock=3,
        variants=[{"size": "M", "color": "Black"}, {"size": "L", "color": "Black"}],
    )
    repo.docs["prod_hidden"] = product_data(slug="hidden", isActive=False)
    return repo


@pytest.fixture
def orders(products: FakeProductRepository) -> FakeOrderRepository:
    return FakeOrderRepository(products)


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def notifier() -> RecordingNotifier:
    return RecordingNotifier()


@pytest.fixture
def app(
    products: FakeProductRepository,
    orders: FakeOrderRepository,
    clock: Clock,
    notifier: RecordingNotifier,
    monkeypatch: pytest.MonkeyPatch,
) -> FastAPI:
    def fake_verify(token: str) -> dict[str, Any]:
        if token == "admin-token":
            return {"uid": "admin-1", "admin": True}
        raise security.auth.InvalidIdTokenError("bad token")

    monkeypatch.setattr(security, "verify_id_token", fake_verify)
    settings = FakeSettingsRepository(settings_data(deliveryFee=30, freeDeliveryThreshold=500))
    application = _build_app()
    application.dependency_overrides[get_product_repository] = lambda: products
    application.dependency_overrides[get_settings_repository] = lambda: settings
    application.dependency_overrides[get_order_service] = lambda: OrderService(
        orders, settings, clock=clock
    )
    application.dependency_overrides[get_notifier] = lambda: notifier
    return application


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def _order(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "items": [{"productId": "prod_buds", "qty": 2}],
        "customer": {
            "fullName": "Youssef El Amrani",
            "phone": "06 12 34 56 78",
            "city": "Casablanca",
            "address": "12 Rue Hassan II, Apt 4",
            "notes": "",
        },
        "lang": "fr",
    }
    body.update(overrides)
    return body


def _customer(**overrides: Any) -> dict[str, Any]:
    customer: dict[str, Any] = dict(_order()["customer"])
    customer.update(overrides)
    return customer


# --- Placing an order ---------------------------------------------------------------


def test_place_order(
    client: TestClient,
    products: FakeProductRepository,
    orders: FakeOrderRepository,
    notifier: RecordingNotifier,
) -> None:
    response = client.post("/api/v1/orders", json=_order())

    assert response.status_code == 201
    # Only the public code and the amount: no Firestore IDs, no customer data.
    assert response.json() == {"publicCode": "NN-2026-000001", "total": 2 * 199 + 30}

    (stored,) = orders.docs.values()
    assert stored["status"] == "new"
    assert stored["paymentMethod"] == "cod"
    assert stored["customer"]["phone"] == "+212612345678"
    assert stored["items"] == [
        {
            "productId": "prod_buds",
            "title": EARBUDS,
            "price": 199,
            "qty": 2,
            "lineTotal": 398,
            "variant": None,
        }
    ]
    assert (stored["subtotal"], stored["deliveryFee"], stored["total"]) == (398, 30, 428)
    assert products.docs["prod_buds"]["stock"] == 3
    assert products.docs["prod_buds"]["soldCount"] == 12
    assert orders.counters == {"orders-2026": {"last": 1}}
    assert [o.public_code for o in notifier.orders] == ["NN-2026-000001"]


def test_public_codes_are_sequential_and_restart_each_year(
    client: TestClient, clock: Clock
) -> None:
    first = client.post("/api/v1/orders", json=_order())
    second = client.post(
        "/api/v1/orders", json=_order(items=[{"productId": "prod_buds", "qty": 1}])
    )
    clock.now = datetime(2027, 1, 1, 0, 5, tzinfo=UTC)
    next_year = client.post("/api/v1/orders", json=_order(customer=_customer(phone="0700000000")))

    assert [r.json()["publicCode"] for r in (first, second, next_year)] == [
        "NN-2026-000001",
        "NN-2026-000002",
        "NN-2027-000001",
    ]


def test_free_delivery_from_the_threshold(
    client: TestClient, products: FakeProductRepository
) -> None:
    products.docs["prod_buds"]["stock"] = 10
    response = client.post(
        "/api/v1/orders", json=_order(items=[{"productId": "prod_buds", "qty": 3}])
    )

    assert response.json()["total"] == 597  # 3 x 199 >= 500: no delivery fee


def test_price_tampering_is_ignored(client: TestClient, orders: FakeOrderRepository) -> None:
    tampered = _order(
        items=[{"productId": "prod_buds", "qty": 2, "price": 1, "unitPrice": 1, "lineTotal": 2}],
        subtotal=2,
        deliveryFee=0,
        total=2,
        discount=100,
    )

    response = client.post("/api/v1/orders", json=tampered)

    assert response.status_code == 201
    assert response.json()["total"] == 428
    (stored,) = orders.docs.values()
    assert stored["items"][0]["price"] == 199
    assert (stored["subtotal"], stored["deliveryFee"], stored["total"]) == (398, 30, 428)


def test_out_of_stock_rolls_back_everything(
    client: TestClient,
    products: FakeProductRepository,
    orders: FakeOrderRepository,
    notifier: RecordingNotifier,
) -> None:
    body = _order(
        items=[
            {"productId": "prod_buds", "qty": 1},
            {"productId": "prod_shirt", "qty": 4, "variant": {"size": "M", "color": "Black"}},
        ]
    )

    response = client.post("/api/v1/orders", json=body)

    assert response.status_code == 409
    error = response.json()["error"]
    # A specific code, so the storefront can say "out of stock" in ar/fr/en.
    assert error["code"] == "out_of_stock"
    assert error["details"] == {"productId": "prod_shirt", "available": 3}
    assert "Chemise" in error["message"]  # in the customer's language
    # Nothing was written: not even the in-stock earbuds.
    assert products.docs["prod_buds"]["stock"] == 5
    assert products.docs["prod_shirt"]["stock"] == 3
    assert orders.docs == {}
    assert orders.counters == {}
    assert notifier.orders == []


def test_variants_of_one_product_share_its_stock(
    client: TestClient, products: FakeProductRepository
) -> None:
    body = _order(
        items=[
            {"productId": "prod_shirt", "qty": 2, "variant": {"size": "M", "color": "Black"}},
            {"productId": "prod_shirt", "qty": 2, "variant": {"size": "L", "color": "Black"}},
        ]
    )

    assert client.post("/api/v1/orders", json=body).status_code == 409  # 4 > 3 in stock
    assert products.docs["prod_shirt"]["stock"] == 3


def test_last_units_can_be_ordered(client: TestClient, products: FakeProductRepository) -> None:
    response = client.post(
        "/api/v1/orders", json=_order(items=[{"productId": "prod_buds", "qty": 5}])
    )

    assert response.status_code == 201
    assert products.docs["prod_buds"]["stock"] == 0


@pytest.mark.parametrize(
    "item",
    [
        {"productId": "prod_hidden", "qty": 1},
        {"productId": "prod_missing", "qty": 1},
        {"productId": "prod_shirt", "qty": 1},  # variant required
        {"productId": "prod_shirt", "qty": 1, "variant": {"size": "XXL", "color": "Pink"}},
        {"productId": "prod_buds", "qty": 1, "variant": {"size": "M"}},  # has no variants
    ],
)
def test_unavailable_product_or_variant_is_rejected(
    client: TestClient, orders: FakeOrderRepository, item: dict[str, Any]
) -> None:
    response = client.post("/api/v1/orders", json=_order(items=[item]))

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "product_unavailable"
    assert response.json()["error"]["details"]["productId"] == item["productId"]
    assert orders.docs == {}


def test_repeated_lines_are_merged(client: TestClient, orders: FakeOrderRepository) -> None:
    body = _order(
        items=[{"productId": "prod_buds", "qty": 1}, {"productId": "prod_buds", "qty": 2}]
    )

    assert client.post("/api/v1/orders", json=body).status_code == 201
    (stored,) = orders.docs.values()
    assert [(i["productId"], i["qty"]) for i in stored["items"]] == [("prod_buds", 3)]


# --- Duplicates ------------------------------------------------------------------------


def test_duplicate_order_within_five_minutes_is_blocked(
    client: TestClient, orders: FakeOrderRepository, clock: Clock, products: FakeProductRepository
) -> None:
    assert client.post("/api/v1/orders", json=_order()).status_code == 201
    clock.advance(minutes=4, seconds=59)

    # Same phone written differently, same items: still a duplicate.
    again = client.post("/api/v1/orders", json=_order(customer=_customer(phone="+212612345678")))

    assert again.status_code == 409
    assert again.json()["error"]["code"] == "duplicate_order"
    assert "already placed" in again.json()["error"]["message"]
    assert len(orders.docs) == 1
    assert products.docs["prod_buds"]["stock"] == 3  # stock taken once


def test_same_order_is_allowed_after_five_minutes(client: TestClient, clock: Clock) -> None:
    assert client.post("/api/v1/orders", json=_order()).status_code == 201
    clock.advance(minutes=5, seconds=1)

    assert client.post("/api/v1/orders", json=_order()).status_code == 201


@pytest.mark.parametrize(
    "change",
    [
        {"items": [{"productId": "prod_buds", "qty": 1}]},
        {"customer": _customer(phone="0700000000")},
    ],
)
def test_different_items_or_phone_is_not_a_duplicate(
    client: TestClient, change: dict[str, Any]
) -> None:
    assert client.post("/api/v1/orders", json=_order()).status_code == 201
    assert client.post("/api/v1/orders", json=_order(**change)).status_code == 201


def test_duplicate_lock_stores_no_personal_data(
    client: TestClient, orders: FakeOrderRepository
) -> None:
    client.post("/api/v1/orders", json=_order())

    (key,) = orders.locks
    assert "612345678" not in key
    assert len(key) == 64  # sha256 hex


# --- Validation --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "phone",
    ["0612345678", "06 12 34 56 78", "+212612345678", "00212612345678", "0512-34.56.78"],
)
def test_moroccan_phone_formats_are_normalized(
    client: TestClient, orders: FakeOrderRepository, phone: str
) -> None:
    assert (
        client.post("/api/v1/orders", json=_order(customer=_customer(phone=phone))).status_code
        == 201
    )
    stored_phone = next(iter(orders.docs.values()))["customer"]["phone"]
    assert stored_phone.startswith("+212")
    assert len(stored_phone) == 13


@pytest.mark.parametrize(
    "body",
    [
        _order(customer=_customer(phone="0812345678")),  # 8 is not a Moroccan prefix
        _order(customer=_customer(phone="061234567")),  # too short
        _order(customer=_customer(phone="+33612345678")),
        _order(customer=_customer(fullName="Al")),
        _order(customer=_customer(fullName="<b>A</b>  ")),  # 1 character once cleaned
        _order(customer=_customer(address="Rue 5")),
        _order(customer=_customer(city="")),
        _order(items=[]),
        _order(items=[{"productId": "prod_buds", "qty": 0}]),
        _order(items=[{"productId": "prod_buds", "qty": 11}]),
        _order(items=[{"productId": "prod_buds", "qty": 1}] * 21),
        _order(lang="de"),
    ],
)
def test_invalid_checkout_is_422(
    client: TestClient, orders: FakeOrderRepository, body: dict[str, Any]
) -> None:
    response = client.post("/api/v1/orders", json=body)

    assert response.status_code == 422
    assert orders.docs == {}


def test_merged_lines_over_the_quantity_cap_are_422(client: TestClient) -> None:
    body = _order(
        items=[{"productId": "prod_buds", "qty": 6}, {"productId": "prod_buds", "qty": 5}]
    )

    assert client.post("/api/v1/orders", json=body).status_code == 422


def test_honeypot_rejects_the_order(
    client: TestClient, orders: FakeOrderRepository, notifier: RecordingNotifier
) -> None:
    response = client.post("/api/v1/orders", json=_order(website="http://spam.example"))

    assert response.status_code == 400
    assert response.json()["error"]["message"] == "Order rejected."
    assert orders.docs == {}
    assert notifier.orders == []


def test_customer_text_is_sanitized(client: TestClient, orders: FakeOrderRepository) -> None:
    customer = _customer(fullName="  <script>x()</script>Youssef  ", notes="Appeler <b>avant</b>")

    client.post("/api/v1/orders", json=_order(customer=customer))

    stored = next(iter(orders.docs.values()))["customer"]
    assert stored["fullName"] == "Youssef"
    assert stored["notes"] == "Appeler avant"


def test_order_creation_is_rate_limited(
    client: TestClient, products: FakeProductRepository
) -> None:
    products.docs["prod_buds"]["stock"] = 100
    for qty in range(1, 6):  # different items each time, so none is a duplicate
        response = client.post(
            "/api/v1/orders", json=_order(items=[{"productId": "prod_buds", "qty": qty}])
        )
        assert response.status_code == 201

    response = client.post(
        "/api/v1/orders", json=_order(items=[{"productId": "prod_buds", "qty": 6}])
    )
    assert response.status_code == 429


# --- Telegram ----------------------------------------------------------------------------


def _stored_order(**overrides: Any) -> Order:
    data: dict[str, Any] = {
        "id": "ord_1",
        "publicCode": "NN-2026-000123",
        "items": [
            {"productId": "p1", "title": EARBUDS, "price": 199, "qty": 2, "variant": None},
            {
                "productId": "p2",
                "title": SHIRT,
                "price": 120,
                "qty": 1,
                "variant": {"size": "M", "color": "Black"},
            },
        ],
        "customer": {
            "fullName": "Youssef El Amrani",
            "phone": "+212612345678",
            "city": "Casablanca",
            "address": "12 Rue Hassan II, Apt 4",
        },
        "subtotal": 518,
        "deliveryFee": 0,
        "total": 518,
        "lang": "ar",
        "createdAt": BASE_TIME,
        "updatedAt": BASE_TIME,
    }
    data.update(overrides)
    return Order.model_validate(data)


def test_telegram_message_has_the_order_essentials() -> None:
    text = format_new_order_message(_stored_order())

    for expected in (
        "NN-2026-000123",
        "Youssef El Amrani",
        "+212612345678",
        "Casablanca",
        "518 MAD",
        "2 × Écouteurs Pro — 398 MAD",
        "1 × Chemise (M / Black) — 120 MAD",
    ):
        assert expected in text


def test_telegram_notifier_posts_to_the_bot_api() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json={"ok": True})

    TelegramNotifier("123:secret", "-100", transport=httpx.MockTransport(handler)).notify_new_order(
        _stored_order()
    )

    (request,) = requests
    assert request.url == "https://api.telegram.org/bot123:secret/sendMessage"
    assert b'"chat_id":"-100"' in request.content


@pytest.mark.parametrize(
    "handler",
    [
        lambda request: httpx.Response(500),
        lambda request: (_ for _ in ()).throw(httpx.ConnectTimeout("timed out", request=request)),
    ],
)
def test_telegram_failure_is_logged_without_the_token(
    handler: Any, caplog: pytest.LogCaptureFixture
) -> None:
    notifier = TelegramNotifier("123:secret", "-100", transport=httpx.MockTransport(handler))

    with caplog.at_level(logging.ERROR):
        notifier.notify_new_order(_stored_order())  # must not raise

    (record,) = caplog.records
    assert record.getMessage() == "Telegram notification failed"
    assert record.ref == "NN-2026-000123"
    assert "secret" not in str(record.__dict__)


def test_telegram_failure_does_not_fail_the_checkout(app: FastAPI) -> None:
    app.dependency_overrides[get_notifier] = lambda: TelegramNotifier(
        "t", "c", transport=httpx.MockTransport(lambda request: httpx.Response(502))
    )

    with TestClient(app) as client:
        response = client.post("/api/v1/orders", json=_order())

    assert response.status_code == 201


# --- Admin ---------------------------------------------------------------------------------


def _seed(orders: FakeOrderRepository, doc_id: str, **overrides: Any) -> None:
    order = _stored_order(id=doc_id, lang="fr", **overrides)
    orders.docs[doc_id] = order.model_dump(mode="python", exclude={"id"})


def test_new_orders_summary_counts_orders_after_since(
    client: TestClient, orders: FakeOrderRepository, clock: Clock
) -> None:
    since = clock.now
    clock.advance(minutes=1)
    client.post("/api/v1/orders", json=_order())
    clock.advance(minutes=1)
    client.post("/api/v1/orders", json=_order(customer=_customer(phone="0698765432")))

    response = client.get(
        "/api/v1/admin/orders/summary", params={"since": since.isoformat()}, headers=ADMIN
    )

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    body = response.json()
    assert body["count"] == 2
    assert [o["publicCode"] for o in body["latest"]] == ["NN-2026-000002", "NN-2026-000001"]
    assert body["latest"][0]["customerName"] == "Youssef El Amrani"
    assert set(body["latest"][0]) == {"id", "publicCode", "customerName", "total", "createdAt"}
    assert body["serverTime"].startswith("2026-12-21T10:02")

    # Polling again from serverTime reports nothing new.
    again = client.get(
        "/api/v1/admin/orders/summary", params={"since": body["serverTime"]}, headers=ADMIN
    )
    assert again.json()["count"] == 0
    assert again.json()["latest"] == []


def test_new_orders_summary_counts_past_the_latest_five(
    client: TestClient, orders: FakeOrderRepository
) -> None:
    for n in range(7):
        _seed(orders, f"o{n}", createdAt=BASE_TIME + timedelta(minutes=n))

    body = client.get(
        "/api/v1/admin/orders/summary",
        params={"since": (BASE_TIME - timedelta(seconds=1)).isoformat()},
        headers=ADMIN,
    ).json()

    assert body["count"] == 7
    assert len(body["latest"]) == 5


def test_new_orders_summary_requires_admin_and_since(client: TestClient) -> None:
    url = "/api/v1/admin/orders/summary"
    assert client.get(url, params={"since": "2026-12-21T10:00:00Z"}).status_code == 401
    assert client.get(url, headers=ADMIN).status_code == 422
    assert client.get(url, params={"since": "yesterday"}, headers=ADMIN).status_code == 422


def test_admin_search_finds_the_order_code_and_city(
    client: TestClient, orders: FakeOrderRepository
) -> None:
    _seed(orders, "o1", publicCode="NN-2026-000041", customer=_customer(city="Agadir"))
    _seed(orders, "o2", publicCode="NN-2026-000042", customer=_customer(city="Oujda"))

    def ids(search: str) -> list[str]:
        response = client.get("/api/v1/admin/orders", params={"search": search}, headers=ADMIN)
        return [o["id"] for o in response.json()["items"]]

    assert ids("nn-2026-000042") == ["o2"]
    assert ids("agad") == ["o1"]
    assert ids("NN-2026-000099") == []


def test_admin_list_filters_search_and_pages(
    client: TestClient, orders: FakeOrderRepository
) -> None:
    day = timedelta(days=1)
    _seed(orders, "o1", status="new", createdAt=BASE_TIME)
    _seed(orders, "o2", status="confirmed", createdAt=BASE_TIME + day)
    _seed(
        orders,
        "o3",
        status="new",
        createdAt=BASE_TIME + 2 * day,
        customer=_customer(fullName="Salma Bennani", phone="+212700000001"),
    )

    def ids(**params: Any) -> list[str]:
        response = client.get("/api/v1/admin/orders", params=params, headers=ADMIN)
        assert response.status_code == 200, response.text
        return [o["id"] for o in response.json()["items"]]

    assert ids() == ["o3", "o2", "o1"]
    assert ids(status="new") == ["o3", "o1"]
    assert ids(**{"from": (BASE_TIME + day).isoformat()}) == ["o3", "o2"]
    assert ids(**{"to": (BASE_TIME + day).isoformat()}) == ["o1"]
    assert ids(search="salma") == ["o3"]
    assert ids(search="07 00 00") == ["o3"]
    assert ids(search="+2126123") == ["o2", "o1"]

    first = client.get("/api/v1/admin/orders", params={"limit": 2}, headers=ADMIN).json()
    assert [o["id"] for o in first["items"]] == ["o3", "o2"]
    rest = client.get(
        "/api/v1/admin/orders", params={"limit": 2, "cursor": first["nextCursor"]}, headers=ADMIN
    ).json()
    assert [o["id"] for o in rest["items"]] == ["o1"]
    assert rest["nextCursor"] is None


def test_admin_list_rejects_bad_queries(client: TestClient) -> None:
    def status_of(**params: Any) -> int:
        return client.get("/api/v1/admin/orders", params=params, headers=ADMIN).status_code

    assert status_of(cursor="ghost") == 400
    assert status_of(status="lost") == 422
    assert status_of(**{"from": BASE_TIME.isoformat(), "to": BASE_TIME.isoformat()}) == 400


def test_admin_get_and_not_found(client: TestClient, orders: FakeOrderRepository) -> None:
    _seed(orders, "o1", adminNotes="VIP")

    response = client.get("/api/v1/admin/orders/o1", headers=ADMIN)

    assert response.status_code == 200
    assert response.json()["adminNotes"] == "VIP"  # admins see internal fields
    assert response.headers["cache-control"] == "no-store"
    assert client.get("/api/v1/admin/orders/missing", headers=ADMIN).status_code == 404


def test_admin_routes_require_admin(client: TestClient, orders: FakeOrderRepository) -> None:
    _seed(orders, "o1")

    assert client.get("/api/v1/admin/orders").status_code == 401
    assert client.get("/api/v1/admin/orders/o1").status_code == 401
    assert client.get("/api/v1/admin/orders/export.csv").status_code == 401
    bad = {"Authorization": "Bearer nope"}
    assert (
        client.patch(
            "/api/v1/admin/orders/o1", json={"status": "cancelled"}, headers=bad
        ).status_code
        == 401
    )
    assert client.delete("/api/v1/admin/orders/o1").status_code == 401
    assert "o1" in orders.docs


def test_admin_updates_status_and_notes(
    client: TestClient, orders: FakeOrderRepository, products: FakeProductRepository
) -> None:
    client.post("/api/v1/orders", json=_order())
    (order_id,) = orders.docs

    response = client.patch(
        f"/api/v1/admin/orders/{order_id}",
        json={"status": "confirmed", "adminNotes": "Appelé, confirmé"},
        headers=ADMIN,
    )

    assert response.status_code == 200
    assert response.json()["status"] == "confirmed"
    assert orders.docs[order_id]["adminNotes"] == "Appelé, confirmé"
    assert products.docs["prod_buds"]["stock"] == 3  # unchanged unless cancelled


@pytest.mark.parametrize("status", ["postponed", "out_for_delivery", "returned"])
def test_admin_can_use_the_cod_follow_up_statuses(
    client: TestClient, orders: FakeOrderRepository, status: str
) -> None:
    """The admin's call queue and delivery tracking use these statuses."""
    client.post("/api/v1/orders", json=_order())
    (order_id,) = orders.docs

    response = client.patch(
        f"/api/v1/admin/orders/{order_id}", json={"status": status}, headers=ADMIN
    )

    assert response.status_code == 200
    assert orders.docs[order_id]["status"] == status
    listed = client.get("/api/v1/admin/orders", params={"status": status}, headers=ADMIN)
    assert [o["id"] for o in listed.json()["items"]] == [order_id]


def test_cancel_restores_stock(
    client: TestClient, orders: FakeOrderRepository, products: FakeProductRepository
) -> None:
    body = _order(
        items=[
            {"productId": "prod_buds", "qty": 2},
            {"productId": "prod_shirt", "qty": 1, "variant": {"size": "M", "color": "Black"}},
            {"productId": "prod_shirt", "qty": 2, "variant": {"size": "L", "color": "Black"}},
        ]
    )
    assert client.post("/api/v1/orders", json=body).status_code == 201
    (order_id,) = orders.docs
    assert products.docs["prod_buds"]["stock"] == 3
    assert products.docs["prod_shirt"]["stock"] == 0

    response = client.patch(
        f"/api/v1/admin/orders/{order_id}", json={"status": "cancelled"}, headers=ADMIN
    )

    assert response.status_code == 200
    assert products.docs["prod_buds"]["stock"] == 5
    assert products.docs["prod_buds"]["soldCount"] == 10
    assert products.docs["prod_shirt"]["stock"] == 3
    assert orders.docs[order_id]["status"] == "cancelled"

    # Cancelling again (or just editing notes) does not add the stock twice.
    client.patch(f"/api/v1/admin/orders/{order_id}", json={"status": "cancelled"}, headers=ADMIN)
    client.patch(f"/api/v1/admin/orders/{order_id}", json={"adminNotes": "Refusé"}, headers=ADMIN)
    assert products.docs["prod_buds"]["stock"] == 5


def test_cancel_skips_products_deleted_since(
    client: TestClient, orders: FakeOrderRepository, products: FakeProductRepository
) -> None:
    client.post("/api/v1/orders", json=_order())
    (order_id,) = orders.docs
    del products.docs["prod_buds"]

    response = client.patch(
        f"/api/v1/admin/orders/{order_id}", json={"status": "cancelled"}, headers=ADMIN
    )

    assert response.status_code == 200
    assert "prod_buds" not in products.docs


def test_cancelled_order_cannot_be_reopened(
    client: TestClient, orders: FakeOrderRepository, products: FakeProductRepository
) -> None:
    client.post("/api/v1/orders", json=_order())
    (order_id,) = orders.docs
    client.patch(f"/api/v1/admin/orders/{order_id}", json={"status": "cancelled"}, headers=ADMIN)

    response = client.patch(
        f"/api/v1/admin/orders/{order_id}", json={"status": "confirmed"}, headers=ADMIN
    )

    assert response.status_code == 409
    assert orders.docs[order_id]["status"] == "cancelled"
    assert products.docs["prod_buds"]["stock"] == 5


@pytest.mark.parametrize(
    "body", [{"status": "lost"}, {"status": None}, {"adminNotes": None}, {"total": 1}]
)
def test_admin_update_validation(
    client: TestClient, orders: FakeOrderRepository, body: dict[str, Any]
) -> None:
    _seed(orders, "o1")

    assert client.patch("/api/v1/admin/orders/o1", json=body, headers=ADMIN).status_code == 422


def test_admin_delete(client: TestClient, orders: FakeOrderRepository) -> None:
    _seed(orders, "o1")

    assert client.delete("/api/v1/admin/orders/o1", headers=ADMIN).status_code == 204
    assert orders.docs == {}
    assert client.delete("/api/v1/admin/orders/o1", headers=ADMIN).status_code == 404


def test_admin_export_csv(client: TestClient, orders: FakeOrderRepository) -> None:
    _seed(
        orders,
        "o1",
        status="new",
        customer=_customer(fullName="=HYPERLINK(1)", phone="+212612345678"),
    )
    _seed(orders, "o2", status="delivered", createdAt=BASE_TIME + timedelta(days=1))

    response = client.get(
        "/api/v1/admin/orders/export.csv", params={"status": "new"}, headers=ADMIN
    )

    assert response.status_code == 200
    assert response.headers["content-type"] == "text/csv; charset=utf-8"
    assert response.headers["content-disposition"].startswith('attachment; filename="orders-')
    assert response.headers["cache-control"] == "no-store"
    text = response.content.decode("utf-8")
    assert text.startswith("\ufeff")
    rows = list(csv.DictReader(io.StringIO(text.lstrip("\ufeff"))))
    assert [r["publicCode"] for r in rows] == ["NN-2026-000123"]
    row = rows[0]
    assert row["fullName"] == "'=HYPERLINK(1)"  # never run as a formula
    assert row["phone"] == "'+212612345678"
    assert row["items"] == "2 x Écouteurs Pro @ 199; 1 x Chemise (M / Black) @ 120"
    assert row["total"] == "518"
