"""Quantity offers, returns, the call log, order tracking and the blacklist over HTTP."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.routers.deps import get_blacklist_service
from app.schemas import QuantityOffer
from app.services.blacklist import BlacklistService
from app.services.pricing import line_total
from tests.fakes import FakeBlacklistRepository, FakeOrderRepository, FakeProductRepository
from tests.test_orders import (  # noqa: F401  (fixtures)
    ADMIN,
    Clock,
    RecordingNotifier,
    _order,
    app,
    client,
    clock,
    notifier,
    orders,
    products,
)

ORDERS = "/api/v1/orders"
ADMIN_ORDERS = "/api/v1/admin/orders"


def _place(client: TestClient, **overrides: Any) -> str:  # noqa: F811
    response = client.post(ORDERS, json=_order(**overrides))
    assert response.status_code == 201, response.text
    code: str = response.json()["publicCode"]
    return code


def _only_id(orders: FakeOrderRepository) -> str:  # noqa: F811
    (order_id,) = orders.docs
    return order_id


# --- Quantity offers -----------------------------------------------------------------


@pytest.mark.parametrize(
    ("qty", "expected"),
    [(1, 199), (2, 349), (3, 349 + 199), (4, 2 * 349), (5, 799), (6, 799 + 199)],
)
def test_line_total_uses_the_cheapest_combination(qty: int, expected: int) -> None:
    offers = [QuantityOffer(qty=2, price=349), QuantityOffer(qty=5, price=799)]
    assert line_total(qty, 199, offers) == expected


def test_an_offer_never_costs_more_than_single_units() -> None:
    # The unit price was lowered after the offer was created.
    assert line_total(2, 100, [QuantityOffer(qty=2, price=349)]) == 200


def test_checkout_applies_the_stored_offer_not_the_client_price(
    client: TestClient,  # noqa: F811
    products: FakeProductRepository,  # noqa: F811
    orders: FakeOrderRepository,  # noqa: F811
) -> None:
    products.docs["prod_buds"]["quantityOffers"] = [{"qty": 2, "price": 349}]
    body = _order(
        items=[{"productId": "prod_buds", "qty": 2, "lineTotal": 1}],
        quantityOffers=[{"qty": 2, "price": 1}],
    )
    response = client.post(ORDERS, json=body)

    assert response.json()["total"] == 349 + 30
    stored = orders.docs[_only_id(orders)]
    assert stored["items"][0]["lineTotal"] == 349
    assert stored["subtotal"] == 349


# --- Returned parcels ----------------------------------------------------------------


def test_returned_order_restocks_once_and_is_final(
    client: TestClient,  # noqa: F811
    products: FakeProductRepository,  # noqa: F811
    orders: FakeOrderRepository,  # noqa: F811
) -> None:
    _place(client)
    order_id = _only_id(orders)
    url = f"{ADMIN_ORDERS}/{order_id}"
    client.patch(url, json={"status": "shipped"}, headers=ADMIN)
    assert products.docs["prod_buds"]["stock"] == 3

    assert client.patch(url, json={"status": "returned"}, headers=ADMIN).status_code == 200
    # Correcting "returned" to "cancelled" must not put the items back twice.
    assert client.patch(url, json={"status": "cancelled"}, headers=ADMIN).status_code == 200
    assert products.docs["prod_buds"]["stock"] == 5
    assert products.docs["prod_buds"]["soldCount"] == 10

    (day,) = orders.daily_stats.values()
    assert day["revenue"] == 0
    assert day["sold"] == {"prod_buds": 0}
    assert day["statusCounts"] == {"new": 0, "shipped": 0, "returned": 0, "cancelled": 1}

    reopened = client.patch(url, json={"status": "confirmed"}, headers=ADMIN)
    assert reopened.status_code == 409


# --- Call log --------------------------------------------------------------------------


def test_call_log_counts_attempts_and_schedules_the_next_call(
    client: TestClient,  # noqa: F811
    orders: FakeOrderRepository,  # noqa: F811
    clock: Clock,  # noqa: F811
) -> None:
    _place(client)
    order_id = _only_id(orders)
    url = f"{ADMIN_ORDERS}/{order_id}/calls"

    first = client.post(
        url,
        json={
            "outcome": "no_answer",
            "nextCallAt": "2026-12-21T13:00:00Z",
            "note": "Rings, <b>no</b> answer",
        },
        headers=ADMIN,
    ).json()
    assert (first["status"], first["callAttempts"]) == ("no_answer", 1)
    assert first["nextCallAt"] == "2026-12-21T13:00:00Z"
    assert first["adminNotes"] == "Rings, no answer"

    clock.advance(hours=3)
    second = client.post(
        url, json={"outcome": "confirmed", "note": "After 18h"}, headers=ADMIN
    ).json()
    assert (second["status"], second["callAttempts"]) == ("confirmed", 2)
    assert second["nextCallAt"] is None
    assert second["adminNotes"] == "Rings, no answer\nAfter 18h"
    assert orders.docs[order_id]["lastCallAt"] == datetime(2026, 12, 21, 13, 0, tzinfo=UTC)

    # Confirmed: it is no longer in the call queue.
    late = client.post(url, json={"outcome": "cancelled"}, headers=ADMIN)
    assert late.status_code == 409


def test_cancelling_from_a_call_restocks(
    client: TestClient,  # noqa: F811
    products: FakeProductRepository,  # noqa: F811
    orders: FakeOrderRepository,  # noqa: F811
) -> None:
    _place(client)
    url = f"{ADMIN_ORDERS}/{_only_id(orders)}/calls"
    assert client.post(url, json={"outcome": "cancelled"}, headers=ADMIN).status_code == 200
    assert products.docs["prod_buds"]["stock"] == 5


@pytest.mark.parametrize(
    "body",
    [
        {"outcome": "no_answer"},
        {"outcome": "postponed", "nextCallAt": None},
        {"outcome": "delivered"},
        {"outcome": "no_answer", "nextCallAt": "2026-12-21T13:00:00"},  # no time zone
        {"outcome": "confirmed", "note": "x" * 501},
    ],
)
def test_call_log_rejects_incomplete_calls(
    client: TestClient,  # noqa: F811
    orders: FakeOrderRepository,  # noqa: F811
    body: dict[str, Any],
) -> None:
    _place(client)
    url = f"{ADMIN_ORDERS}/{_only_id(orders)}/calls"
    assert client.post(url, json=body, headers=ADMIN).status_code == 422
    assert orders.docs[_only_id(orders)]["status"] == "new"


# --- Tracking ---------------------------------------------------------------------------


def test_track_needs_code_and_phone_and_hides_personal_data(
    client: TestClient,  # noqa: F811
) -> None:
    code = _place(client)
    found = client.post(
        f"{ORDERS}/track", json={"code": f" {code.lower()} ", "phone": "0612345678"}
    )

    assert found.status_code == 200
    assert found.headers["cache-control"] == "no-store"
    assert set(found.json()) == {
        "publicCode",
        "status",
        "items",
        "subtotal",
        "deliveryFee",
        "total",
        "createdAt",
    }
    for secret in ("Youssef", "612345678", "Hassan", "Casablanca"):
        assert secret not in found.text

    wrong_phone = client.post(f"{ORDERS}/track", json={"code": code, "phone": "0699999999"})
    wrong_code = client.post(
        f"{ORDERS}/track", json={"code": "NN-2026-999999", "phone": "0612345678"}
    )
    assert wrong_phone.status_code == wrong_code.status_code == 404
    assert wrong_phone.json()["error"] == wrong_code.json()["error"]


def test_track_is_rate_limited(client: TestClient) -> None:  # noqa: F811
    body = {"code": "NN-2026-000001", "phone": "0612345678"}
    codes = [client.post(f"{ORDERS}/track", json=body).status_code for _ in range(11)]
    assert codes == [404] * 10 + [429]


# --- Attribution ---------------------------------------------------------------------------


def test_attribution_is_cleaned_and_optional(
    client: TestClient,  # noqa: F811
    orders: FakeOrderRepository,  # noqa: F811
) -> None:
    _place(client, attribution={"source": "<i>tiktok</i>", "campaign": "ete", "admin": True})
    assert orders.docs[_only_id(orders)]["attribution"] == {
        "source": "tiktok",
        "medium": None,
        "campaign": "ete",
        "content": None,
        "landingPath": None,
    }


# --- Blacklist ------------------------------------------------------------------------------


@pytest.fixture
def blacklist(app: FastAPI, clock: Clock) -> FakeBlacklistRepository:  # noqa: F811
    repo = FakeBlacklistRepository()
    app.dependency_overrides[get_blacklist_service] = lambda: BlacklistService(repo, clock=clock)
    return repo


def test_blacklist_add_list_remove(
    client: TestClient,  # noqa: F811
    blacklist: FakeBlacklistRepository,
) -> None:
    url = "/api/v1/admin/blacklist"
    added = client.post(url, json={"phone": "06 12 34 56 78", "reason": "2 refus"}, headers=ADMIN)
    assert added.status_code == 201
    assert added.json()["phone"] == "+212612345678"

    # The same number in another format.
    again = client.post(url, json={"phone": "+212612345678"}, headers=ADMIN)
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "already_blacklisted"

    assert [e["reason"] for e in client.get(url, headers=ADMIN).json()] == ["2 refus"]
    # A flagged customer can still order; the admin decides on the phone.
    _place(client)

    entry = f"{url}/{added.json()['id']}"
    assert client.delete(entry, headers=ADMIN).status_code == 204
    assert client.delete(entry, headers=ADMIN).status_code == 404


def test_new_admin_routes_need_an_admin(
    client: TestClient,  # noqa: F811
    blacklist: FakeBlacklistRepository,
) -> None:
    calls = [
        ("GET", "/api/v1/admin/blacklist"),
        ("POST", "/api/v1/admin/blacklist"),
        ("DELETE", "/api/v1/admin/blacklist/212612345678"),
        ("POST", "/api/v1/admin/orders/x/calls"),
    ]
    for method, path in calls:
        assert client.request(method, path, json={}).status_code == 401, path
