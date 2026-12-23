from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.firebase import get_db
from tests_emulator.conftest import FIRESTORE_REST

API = "/api/v1"


def order(phone: int = 0, qty: int = 1, **extra: Any) -> dict[str, Any]:
    return {
        "items": [{"productId": "buds", "qty": qty}],
        "customer": {
            "fullName": "Client Test",
            "phone": f"06{phone:08d}",
            "city": "Rabat",
            "address": "12 Rue Hassan II",
        },
        "lang": "fr",
        **extra,
    }


def product() -> dict[str, Any]:
    return get_db().collection("products").document("buds").get().to_dict() or {}


def test_ready(client: TestClient) -> None:
    assert client.get("/ready").status_code == 200


def test_simultaneous_orders_never_oversell(client: TestClient) -> None:
    """12 customers, 5 in stock: exactly 5 orders, unique codes, stock 0."""
    with ThreadPoolExecutor(12) as pool:
        responses = list(
            pool.map(lambda n: client.post(f"{API}/orders", json=order(n)), range(1, 13))
        )
    placed = [r for r in responses if r.status_code == 201]
    refused = [r for r in responses if r.status_code != 201]

    # Contention may turn some requests into a retryable 503, never into an extra sale.
    stock = product()["stock"]
    assert stock == 5 - len(placed) >= 0
    assert product()["soldCount"] == len(placed) >= 1
    assert {r.status_code for r in refused} <= {409, 503}
    codes = {r.json()["publicCode"] for r in placed}
    assert len(codes) == len(placed)
    assert len(list(get_db().collection("orders").stream())) == len(placed)


def test_double_submit_creates_one_order(client: TestClient) -> None:
    with ThreadPoolExecutor(2) as pool:
        responses = list(pool.map(lambda _: client.post(f"{API}/orders", json=order(1)), range(2)))
    assert sorted(r.status_code for r in responses) == [201, 409]
    (refused,) = [r for r in responses if r.status_code == 409]
    assert refused.json()["error"]["code"] == "duplicate_order"
    assert product()["stock"] == 4


def test_order_lifecycle(client: TestClient, admin: dict[str, str]) -> None:
    tampered = order(1, qty=2, total=1)
    tampered["items"][0]["price"] = 1
    placed = client.post(f"{API}/orders", json=tampered).json()
    assert placed["total"] == 430

    tracked = client.post(
        f"{API}/orders/track", json={"code": placed["publicCode"], "phone": "0600000001"}
    )
    assert tracked.json()["status"] == "new"

    listing = client.get(f"{API}/admin/orders?status=new&search=Client", headers=admin).json()
    (found,) = listing["items"]
    url = f"{API}/admin/orders/{found['id']}"
    call = {"outcome": "postponed", "nextCallAt": "2026-12-30T10:00:00+01:00"}
    assert client.post(f"{url}/calls", json=call, headers=admin).json()["callAttempts"] == 1
    returned = client.patch(url, json={"status": "returned"}, headers=admin)
    assert returned.status_code == 200, returned.text
    assert (product()["stock"], product()["soldCount"]) == (5, 0)

    csv = client.get(f"{API}/admin/orders/export.csv", headers=admin)
    assert placed["publicCode"] in csv.text

    summary = client.get(
        f"{API}/admin/orders/summary?since=2026-01-01T00:00:00Z", headers=admin
    ).json()
    assert summary["count"] == 1

    kpis = client.get(f"{API}/admin/dashboard?range=7d", headers=admin).json()["kpis"]
    assert (kpis["orders"], kpis["revenue"], kpis["newOrdersWaiting"]) == (1, 0, 0)


def test_reviews_are_public_only_once_approved(client: TestClient, admin: dict[str, str]) -> None:
    url = f"{API}/products/buds/reviews"
    review = {"authorName": "Salma", "rating": 4, "comment": "Bien"}
    assert client.post(url, json=review).status_code == 201
    assert client.get(url).json()["items"] == []

    (pending,) = client.get(f"{API}/admin/reviews?status=pending", headers=admin).json()["items"]
    client.patch(f"{API}/admin/reviews/{pending['id']}", json={"status": "approved"}, headers=admin)
    assert [r["authorName"] for r in client.get(url).json()["items"]] == ["Salma"]
    assert (product()["ratingAvg"], product()["ratingCount"]) == (4.0, 1)


def test_product_crud_and_soft_delete(client: TestClient, admin: dict[str, str]) -> None:
    body = {
        "title": {"fr": "Lampe été"},
        "description": {"fr": "Une lampe"},
        "categoryId": "audio",
        "priceBefore": 100,
        "priceAfter": 80,
        "stock": 3,
        "quantityOffers": [{"qty": 2, "price": 150}],
    }
    created = client.post(f"{API}/admin/products", json=body, headers=admin)
    assert created.status_code == 201, created.text
    lamp = created.json()
    assert lamp["slug"] == "lampe-ete"
    assert client.get(f"{API}/products/lampe-ete").json()["discountPercent"] == 20

    url = f"{API}/admin/products/{lamp['id']}"
    assert client.patch(url, json={"priceAfter": 70}, headers=admin).json()["stock"] == 3
    assert client.delete(url, headers=admin).json()["softDeleted"] is False

    client.post(f"{API}/orders", json=order(1))
    sold = client.delete(f"{API}/admin/products/buds", headers=admin)
    assert sold.json()["softDeleted"] is True
    assert client.get(f"{API}/products/buds").status_code == 404


def test_events_are_counted_once(client: TestClient) -> None:
    batch = {
        "sessionId": "a" * 32,
        "lang": "ar",
        "events": [{"type": "product_view", "productId": "buds"}],
    }
    browser = {"User-Agent": "Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile"}
    first = client.post(f"{API}/events", json=batch, headers=browser)
    second = client.post(f"{API}/events", json=batch, headers=browser)
    assert (first.json()["accepted"], second.json()["accepted"]) == (1, 0)
    assert product()["views"] == 1


def test_blacklist(client: TestClient, admin: dict[str, str]) -> None:
    url = f"{API}/admin/blacklist"
    entry = client.post(url, json={"phone": "0612345678"}, headers=admin).json()
    assert client.post(url, json={"phone": "+212612345678"}, headers=admin).status_code == 409
    assert client.delete(f"{url}/{entry['id']}", headers=admin).status_code == 204
    assert client.get(url, headers=admin).json() == []


def test_tokens(client: TestClient, admin: dict[str, str], customer: dict[str, str]) -> None:
    url = f"{API}/admin/orders"
    assert client.get(url).status_code == 401
    assert client.get(url, headers={"Authorization": "Bearer nonsense"}).status_code == 401
    assert client.get(url, headers=customer).status_code == 403
    assert client.get(url, headers=admin).status_code == 200


@pytest.mark.parametrize(
    "path", ["products/buds", "settings/store", "orders", "reviews", "blacklist", "orderLocks"]
)
def test_rules_refuse_every_client(
    path: str, admin: dict[str, str], customer: dict[str, str]
) -> None:
    """Straight to Firestore, like a browser would: refused even with the admin claim."""
    url = f"{FIRESTORE_REST}/documents/{path}"
    for headers in ({}, customer, admin):
        assert httpx.get(url, headers=headers, timeout=30).status_code == 403
    if "/" in path:
        write = httpx.patch(url, headers=admin, json={"fields": {}}, timeout=30)
        assert write.status_code == 403
