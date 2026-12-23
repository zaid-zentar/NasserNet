"""HTTP tests for the catalog routes, with in-memory repositories and stubbed auth."""

from __future__ import annotations

import re
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core import security
from app.routers.deps import (
    get_category_repository,
    get_order_repository,
    get_product_repository,
)
from tests.fakes import (
    LOCALIZED,
    FakeCategoryRepository,
    FakeOrderRepository,
    FakeProductRepository,
    category_data,
    product_data,
)
from tests.test_main import _build_app

ADMIN = {"Authorization": "Bearer admin-token"}
CUSTOMER = {"Authorization": "Bearer customer-token"}


def _fake_verify(token: str) -> dict[str, Any]:
    if token == "admin-token":
        return {"uid": "admin-1", "admin": True}
    if token == "customer-token":
        return {"uid": "customer-1"}
    raise security.auth.InvalidIdTokenError("bad token")


@pytest.fixture
def categories() -> FakeCategoryRepository:
    repo = FakeCategoryRepository()
    repo.create(category_data())  # cat_1
    repo.create(category_data(slug="fashion", order=0))  # cat_2
    return repo


@pytest.fixture
def products() -> FakeProductRepository:
    return FakeProductRepository()


@pytest.fixture
def app(
    categories: FakeCategoryRepository,
    products: FakeProductRepository,
    monkeypatch: pytest.MonkeyPatch,
) -> FastAPI:
    monkeypatch.setattr(security, "verify_id_token", _fake_verify)
    application = _build_app()
    application.dependency_overrides[get_category_repository] = lambda: categories
    application.dependency_overrides[get_product_repository] = lambda: products
    application.dependency_overrides[get_order_repository] = lambda: FakeOrderRepository(products)
    return application


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def _new_product(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "slug": "wireless-earbuds-pro",
        "title": LOCALIZED,
        "description": LOCALIZED,
        "categoryId": "cat_1",
        "images": ["https://res.cloudinary.com/demo/image/upload/earbuds.jpg"],
        "priceBefore": 299,
        "priceAfter": 199,
        "stock": 24,
        "variants": [{"color": "Black"}],
        "isFeatured": True,
    }
    body.update(overrides)
    return body


# --- Public routes -----------------------------------------------------------


def test_public_categories(client: TestClient) -> None:
    listed = client.get("/api/v1/categories")
    assert listed.status_code == 200
    assert [c["slug"] for c in listed.json()] == ["fashion", "electronics"]

    detail = client.get("/api/v1/categories/electronics")
    assert detail.json()["id"] == "cat_1"
    assert client.get("/api/v1/categories/missing").status_code == 404


# --- Admin auth --------------------------------------------------------------


def test_every_admin_route_requires_admin(client: TestClient) -> None:
    """Every /admin operation in the OpenAPI schema rejects anonymous and non-admin
    callers, so a future admin route added without ``require_admin`` fails here."""
    paths = client.get("/openapi.json").json()["paths"]
    operations = [
        (method.upper(), re.sub(r"\{[^}]+\}", "some-id", path))
        for path, item in paths.items()
        if path.startswith("/api/v1/admin")
        for method in item
    ]
    assert len(operations) >= 9

    for method, path in operations:
        anonymous = client.request(method, path, json={})
        customer = client.request(method, path, json={}, headers=CUSTOMER)
        assert anonymous.status_code == 401, (method, path)
        assert customer.status_code == 403, (method, path)


# --- Admin products ----------------------------------------------------------


def test_admin_product_crud(client: TestClient, products: FakeProductRepository) -> None:
    created = client.post("/api/v1/admin/products", json=_new_product(), headers=ADMIN)
    assert created.status_code == 201
    body = created.json()
    product_id = body["id"]
    assert body["discountPercent"] == 33
    assert body["isActive"] is True
    assert body["views"] == 0
    assert body["variants"] == [{"size": None, "color": "Black"}]

    assert client.get(f"/api/v1/admin/products/{product_id}", headers=ADMIN).json() == body

    patched = client.patch(
        f"/api/v1/admin/products/{product_id}",
        json={"priceAfter": 299, "isActive": False},
        headers=ADMIN,
    )
    assert patched.status_code == 200
    assert patched.json()["discountPercent"] == 0
    assert patched.json()["isActive"] is False

    # Inactive: gone from the storefront, still visible to admins.
    assert client.get("/api/v1/products/wireless-earbuds-pro").status_code == 404
    listed = client.get("/api/v1/admin/products", params={"isActive": "false"}, headers=ADMIN)
    assert [p["id"] for p in listed.json()["items"]] == [product_id]

    deleted = client.delete(f"/api/v1/admin/products/{product_id}", headers=ADMIN)
    assert deleted.status_code == 200
    assert deleted.json() == {"id": product_id, "softDeleted": False}  # in no order
    assert client.get(f"/api/v1/admin/products/{product_id}", headers=ADMIN).status_code == 404
    assert products.docs == {}


@pytest.mark.parametrize(
    ("overrides", "status", "code"),
    [
        ({"priceAfter": 400}, 422, "validation_error"),
        ({"discountPercent": 10}, 422, "validation_error"),
        ({"views": 1000}, 422, "validation_error"),
        ({"slug": "Bad Slug"}, 422, "validation_error"),
        ({"title": {"en": "only english"}}, 422, "validation_error"),
        ({"categoryId": "cat_missing"}, 422, "validation_error"),
    ],
)
def test_admin_create_product_validation(
    client: TestClient, overrides: dict[str, Any], status: int, code: str
) -> None:
    response = client.post("/api/v1/admin/products", json=_new_product(**overrides), headers=ADMIN)

    assert response.status_code == status
    assert response.json()["error"]["code"] == code


def test_admin_create_product_duplicate_slug_is_409(client: TestClient) -> None:
    assert (
        client.post("/api/v1/admin/products", json=_new_product(), headers=ADMIN).status_code == 201
    )

    response = client.post("/api/v1/admin/products", json=_new_product(), headers=ADMIN)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "conflict"


def test_admin_update_product_errors(client: TestClient, products: FakeProductRepository) -> None:
    products.docs["prod_x"] = product_data()

    def patch(product_id: str, body: dict[str, Any]) -> int:
        url = f"/api/v1/admin/products/{product_id}"
        return client.patch(url, json=body, headers=ADMIN).status_code

    assert patch("missing", {"stock": 1}) == 404
    assert patch("prod_x", {"stock": None}) == 422
    assert patch("prod_x", {"priceBefore": 50}) == 422
    assert products.docs["prod_x"]["priceBefore"] == 299


# --- Admin categories --------------------------------------------------------


def test_admin_category_crud(client: TestClient, products: FakeProductRepository) -> None:
    created = client.post(
        "/api/v1/admin/categories", json=category_data(slug="home", order=3), headers=ADMIN
    )
    assert created.status_code == 201
    category_id = created.json()["id"]

    patched = client.patch(
        f"/api/v1/admin/categories/{category_id}", json={"order": 9}, headers=ADMIN
    )
    assert patched.json()["order"] == 9
    assert client.get("/api/v1/categories/home").json()["order"] == 9

    duplicate = client.post("/api/v1/admin/categories", json=category_data(), headers=ADMIN)
    assert duplicate.status_code == 409

    products.docs["prod_x"] = product_data(categoryId=category_id)
    blocked = client.delete(f"/api/v1/admin/categories/{category_id}", headers=ADMIN)
    assert blocked.status_code == 409

    del products.docs["prod_x"]
    assert (
        client.delete(f"/api/v1/admin/categories/{category_id}", headers=ADMIN).status_code == 204
    )
    assert client.get("/api/v1/categories/home").status_code == 404


def test_openapi_lists_catalog_routes(client: TestClient) -> None:
    paths = client.get("/openapi.json").json()["paths"]

    for path in (
        "/api/v1/products",
        "/api/v1/products/{slug}",
        "/api/v1/categories",
        "/api/v1/categories/{slug}",
        "/api/v1/settings/public",
        "/api/v1/admin/products",
        "/api/v1/admin/products/{product_id}",
        "/api/v1/admin/categories",
        "/api/v1/admin/categories/{category_id}",
    ):
        assert path in paths
