from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi import Depends, FastAPI, Request
from fastapi.testclient import TestClient
from limits import parse

from app.core import security
from app.core.config import Settings
from app.core.rate_limit import (
    GENERAL_LIMIT,
    ORDER_CREATE_LIMIT,
    REVIEW_SUBMIT_LIMIT,
    client_ip,
    order_create_limit,
    review_submit_limit,
)
from app.core.security import require_admin
from app.main import create_app
from app.routers.deps import (
    get_category_repository,
    get_order_repository,
    get_product_repository,
)
from tests.fakes import FakeCategoryRepository, FakeOrderRepository, FakeProductRepository
from tests.test_main import ALLOWED_ORIGIN

ADMIN_AUTH = {"Authorization": "Bearer admin-token"}


# Decorated once at import: slowapi registers a limit per decoration, so building
# these inside each test app would stack duplicate limits on the same handler.
@order_create_limit
def create_order(request: Request) -> dict[str, bool]:
    return {"created": True}


@review_submit_limit
def submit_review(request: Request) -> dict[str, bool]:
    return {"submitted": True}


def pong() -> dict[str, bool]:
    return {"ping": True}


def ping() -> dict[str, bool]:
    return {"pong": True}


def admin_stats() -> dict[str, bool]:
    return {"admin": True}


def _app(*, trust_proxy_headers: bool = False, client_ip_header: str | None = None) -> FastAPI:
    settings = Settings(
        _env_file=None,
        env="test",
        allowed_origins=[ALLOWED_ORIGIN],
        firebase_credentials_json=None,
        trust_proxy_headers=trust_proxy_headers,
        client_ip_header=client_ip_header,
    )
    application = create_app(settings)
    application.add_api_route("/_test/orders", create_order, methods=["POST"])
    application.add_api_route("/_test/reviews", submit_review, methods=["POST"])
    application.add_api_route("/_test/ping", ping, methods=["GET"])
    application.add_api_route("/_test/pong", pong, methods=["GET"])
    application.add_api_route(
        "/_test/admin/stats",
        admin_stats,
        methods=["GET"],
        dependencies=[Depends(require_admin)],
    )
    return application


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(_app(), raise_server_exceptions=False) as test_client:
        yield test_client


@pytest.fixture
def proxied_client() -> Iterator[TestClient]:
    with TestClient(_app(trust_proxy_headers=True), raise_server_exceptions=False) as c:
        yield c


@pytest.fixture
def as_admin(monkeypatch: pytest.MonkeyPatch) -> None:
    def fake_verify(token: str) -> dict[str, Any]:
        return {"uid": "admin-1", "admin": True}

    monkeypatch.setattr(security, "verify_id_token", fake_verify)


def _assert_rate_limited(response: Any, *, max_retry_after: int) -> None:
    assert response.status_code == 429
    body = response.json()
    assert body["error"]["code"] == "too_many_requests"
    assert body["request_id"] == response.headers["x-request-id"]
    assert 1 <= int(response.headers["retry-after"]) <= max_retry_after


@pytest.mark.parametrize(
    ("limit", "amount", "seconds"),
    [
        (ORDER_CREATE_LIMIT, 5, 10 * 60),
        (REVIEW_SUBMIT_LIMIT, 3, 60 * 60),
        (GENERAL_LIMIT, 120, 60),
    ],
)
def test_configured_windows(limit: str, amount: int, seconds: int) -> None:
    item = parse(limit)

    assert item.amount == amount
    assert item.get_expiry() == seconds


def test_five_orders_per_ten_minutes(client: TestClient) -> None:
    for _ in range(5):
        assert client.post("/_test/orders").status_code == 200

    response = client.post("/_test/orders")

    _assert_rate_limited(response, max_retry_after=600)
    assert response.json()["error"]["message"] == (
        "Too many orders from this address. Try again later."
    )


def test_three_reviews_per_hour(client: TestClient) -> None:
    for _ in range(3):
        assert client.post("/_test/reviews").status_code == 200

    _assert_rate_limited(client.post("/_test/reviews"), max_retry_after=3600)


def test_order_and_review_budgets_are_separate(client: TestClient) -> None:
    for _ in range(5):
        client.post("/_test/orders")
    assert client.post("/_test/orders").status_code == 429

    assert client.post("/_test/reviews").status_code == 200
    assert client.get("/_test/ping").status_code == 200


def test_general_limit_is_shared_across_public_routes(client: TestClient) -> None:
    for _ in range(60):
        assert client.get("/_test/ping").status_code == 200
        assert client.get("/_test/pong").status_code == 200

    _assert_rate_limited(client.get("/_test/ping"), max_retry_after=60)
    assert client.get("/_test/pong").status_code == 429


def test_health_probes_are_never_rate_limited(client: TestClient) -> None:
    for _ in range(125):
        assert client.get("/health").status_code == 200
    assert client.get("/_test/ping").status_code == 200  # health did not spend the budget


def test_order_route_does_not_spend_the_general_budget(client: TestClient) -> None:
    for _ in range(120):
        assert client.get("/_test/ping").status_code == 200
    assert client.get("/_test/ping").status_code == 429

    assert client.post("/_test/orders").status_code == 200


def test_admin_routes_are_not_rate_limited(client: TestClient, as_admin: None) -> None:
    for _ in range(130):
        assert client.get("/_test/admin/stats", headers=ADMIN_AUTH).status_code == 200

    # Exhaust the public budget too: admin traffic still goes through.
    for _ in range(120):
        client.get("/_test/ping")
    assert client.get("/_test/ping").status_code == 429
    assert client.get("/_test/admin/stats", headers=ADMIN_AUTH).status_code == 200


def test_real_routers_public_limited_and_admin_exempt(client: TestClient, as_admin: None) -> None:
    """Routes from included routers (not just ones added to the app directly)."""
    app = client.app
    assert isinstance(app, FastAPI)
    app.dependency_overrides[get_category_repository] = FakeCategoryRepository
    app.dependency_overrides[get_product_repository] = FakeProductRepository
    app.dependency_overrides[get_order_repository] = lambda: FakeOrderRepository(
        FakeProductRepository()
    )

    for _ in range(120):
        assert client.get("/api/v1/categories").status_code == 200
    assert client.get("/api/v1/products").status_code == 429

    for _ in range(5):
        assert client.get("/api/v1/admin/products", headers=ADMIN_AUTH).status_code == 200
        assert client.get("/api/v1/admin/categories/missing", headers=ADMIN_AUTH).status_code == 404


def test_limits_are_counted_per_ip(proxied_client: TestClient) -> None:
    first = {"X-Forwarded-For": "198.51.100.7"}
    second = {"X-Forwarded-For": "198.51.100.8"}
    for _ in range(5):
        proxied_client.post("/_test/orders", headers=first)

    assert proxied_client.post("/_test/orders", headers=first).status_code == 429
    assert proxied_client.post("/_test/orders", headers=second).status_code == 200


def test_spoofed_forwarded_for_prefix_does_not_reset_the_budget(
    proxied_client: TestClient,
) -> None:
    for attempt in range(5):
        spoofed = {"X-Forwarded-For": f"10.0.0.{attempt}, 198.51.100.7"}
        assert proxied_client.post("/_test/orders", headers=spoofed).status_code == 200

    spoofed = {"X-Forwarded-For": "10.0.0.99, 198.51.100.7"}
    assert proxied_client.post("/_test/orders", headers=spoofed).status_code == 429


def test_forwarded_for_is_ignored_unless_trusted(client: TestClient) -> None:
    for attempt in range(5):
        client.post("/_test/orders", headers={"X-Forwarded-For": f"203.0.113.{attempt}"})

    response = client.post("/_test/orders", headers={"X-Forwarded-For": "203.0.113.200"})
    assert response.status_code == 429


def _ip_seen(application: FastAPI, headers: dict[str, str]) -> str:
    raw = [(name.lower().encode(), value.encode()) for name, value in headers.items()]
    scope = {"type": "http", "app": application, "headers": raw, "client": ("10.0.0.1", 1)}
    return client_ip(Request(scope))


def test_client_ip_header_wins_over_a_shared_proxy_address() -> None:
    application = _app(trust_proxy_headers=True, client_ip_header="CF-Connecting-IP")
    forwarded = {"X-Forwarded-For": "198.51.100.7, 172.70.0.1"}

    assert _ip_seen(application, {**forwarded, "CF-Connecting-IP": "198.51.100.7"}) == (
        "198.51.100.7"
    )
    assert _ip_seen(application, forwarded) == "172.70.0.1"


def test_client_ip_header_is_ignored_unless_proxies_are_trusted() -> None:
    application = _app(client_ip_header="CF-Connecting-IP")

    assert _ip_seen(application, {"CF-Connecting-IP": "198.51.100.7"}) == "10.0.0.1"


def test_rate_limited_response_keeps_cors_and_security_headers(client: TestClient) -> None:
    for _ in range(5):
        client.post("/_test/orders", headers={"Origin": ALLOWED_ORIGIN})

    response = client.post("/_test/orders", headers={"Origin": ALLOWED_ORIGIN})

    assert response.status_code == 429
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert response.headers["x-content-type-options"] == "nosniff"


def test_client_ip_falls_back_when_there_is_no_client() -> None:
    application = _app()
    request = Request({"type": "http", "app": application, "headers": [], "client": None})

    assert client_ip(request) == "unknown"
