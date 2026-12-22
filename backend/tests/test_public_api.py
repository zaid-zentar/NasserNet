"""HTTP tests for the public storefront API under /api/v1, with in-memory repositories."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.routers.deps import (
    PUBLIC_CACHE_CONTROL,
    get_category_repository,
    get_product_repository,
    get_settings_repository,
)
from tests.fakes import (
    BASE_TIME,
    FakeCategoryRepository,
    FakeProductRepository,
    FakeSettingsRepository,
    category_data,
    product_data,
    settings_data,
)
from tests.test_main import _build_app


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
def store_settings() -> FakeSettingsRepository:
    return FakeSettingsRepository(settings_data())


@pytest.fixture
def app(
    categories: FakeCategoryRepository,
    products: FakeProductRepository,
    store_settings: FakeSettingsRepository,
) -> FastAPI:
    application = _build_app()
    application.dependency_overrides[get_category_repository] = lambda: categories
    application.dependency_overrides[get_product_repository] = lambda: products
    application.dependency_overrides[get_settings_repository] = lambda: store_settings
    return application


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def _add(products: FakeProductRepository, doc_id: str, **fields: Any) -> None:
    products.docs[doc_id] = product_data(slug=doc_id.replace("_", "-"), **fields)


def _ids(response: Any) -> list[str]:
    return [p["id"] for p in response.json()["items"]]


INTERNAL_PRODUCT_FIELDS = {"views", "clicks"}


# --- GET /api/v1/products --------------------------------------------------------


def test_list_products_pages_with_cursor(
    client: TestClient, products: FakeProductRepository
) -> None:
    for i in range(3):
        _add(products, f"p_{i}", createdAt=BASE_TIME + timedelta(days=i))
    _add(products, "hidden", isActive=False, createdAt=BASE_TIME + timedelta(days=9))

    first = client.get("/api/v1/products", params={"limit": 2})
    assert first.status_code == 200
    assert _ids(first) == ["p_2", "p_1"]
    cursor = first.json()["nextCursor"]
    assert isinstance(cursor, str)

    rest = client.get("/api/v1/products", params={"limit": 2, "cursor": cursor})
    assert _ids(rest) == ["p_0"]
    assert rest.json()["nextCursor"] is None


def test_list_products_filters_sort_and_search(
    client: TestClient, products: FakeProductRepository
) -> None:
    title = {"ar": "سماعات", "fr": "Écouteurs sans fil", "en": "Wireless earbuds"}
    _add(products, "buds", title=title, categoryId="cat_1", priceBefore=300, priceAfter=200)
    _add(products, "buds_2", title=title, categoryId="cat_1", priceBefore=150, priceAfter=150)
    _add(products, "cable", categoryId="cat_1", priceBefore=50, priceAfter=40, stock=0)
    _add(products, "shirt", categoryId="cat_2", priceBefore=90, priceAfter=90)

    params: dict[str, Any] = {
        "category": "electronics",
        "q": "ecouteurs",
        "lang": "fr",
        "min_price": 100,
        "max_price": 250,
        "in_stock": "true",
        "sort": "price_desc",
    }
    assert _ids(client.get("/api/v1/products", params=params)) == ["buds", "buds_2"]

    assert _ids(client.get("/api/v1/products", params={**params, "on_sale": "true"})) == ["buds"]
    on_sale = client.get("/api/v1/products", params={"on_sale": "true", "sort": "discount"})
    assert _ids(on_sale) == ["buds", "cable"]
    out_of_stock = client.get("/api/v1/products", params={"in_stock": "false"})
    assert _ids(out_of_stock) == ["cable"]
    assert _ids(client.get("/api/v1/products", params={"q": "ecouteurs", "lang": "en"})) == []


def test_list_products_sends_cache_control_and_hides_internal_fields(
    client: TestClient, products: FakeProductRepository
) -> None:
    _add(products, "p", views=1000, clicks=50)

    response = client.get("/api/v1/products")

    assert response.headers["cache-control"] == PUBLIC_CACHE_CONTROL
    assert "s-maxage=" in PUBLIC_CACHE_CONTROL
    assert "stale-while-revalidate=" in PUBLIC_CACHE_CONTROL
    item = response.json()["items"][0]
    assert not INTERNAL_PRODUCT_FIELDS & item.keys()
    # camelCase JSON as documented in docs/data-model.md
    assert {"priceAfter", "discountPercent", "soldCount", "ratingAvg", "createdAt"} <= item.keys()


@pytest.mark.parametrize(
    ("params", "status", "code"),
    [
        ({"sort": "random"}, 422, "validation_error"),
        ({"limit": 0}, 422, "validation_error"),
        ({"limit": 101}, 422, "validation_error"),
        ({"min_price": -1}, 422, "validation_error"),
        ({"lang": "de"}, 422, "validation_error"),
        ({"q": "x" * 101}, 422, "validation_error"),
        ({"min_price": 300, "max_price": 100}, 400, "bad_request"),
        ({"cursor": "ghost"}, 400, "bad_request"),
        ({"category": "nope"}, 404, "not_found"),
    ],
)
def test_list_products_rejects_bad_queries(
    client: TestClient, params: dict[str, Any], status: int, code: str
) -> None:
    response = client.get("/api/v1/products", params=params)

    assert response.status_code == status
    assert response.json()["error"]["code"] == code
    # Errors must never be cached by the CDN.
    assert "cache-control" not in response.headers


def test_cursor_from_another_sort_is_rejected(
    client: TestClient, products: FakeProductRepository
) -> None:
    _add(products, "a")
    _add(products, "b")
    cursor = client.get("/api/v1/products", params={"limit": 1}).json()["nextCursor"]

    response = client.get("/api/v1/products", params={"cursor": cursor, "sort": "price_asc"})

    assert response.status_code == 400


def test_blank_search_is_ignored(client: TestClient, products: FakeProductRepository) -> None:
    _add(products, "a")

    assert _ids(client.get("/api/v1/products", params={"q": "   "})) == ["a"]


# --- GET /api/v1/products/{slug} ---------------------------------------------------


def test_product_detail_with_related(client: TestClient, products: FakeProductRepository) -> None:
    _add(products, "main", categoryId="cat_1", views=10)
    _add(products, "sibling", categoryId="cat_1", clicks=3)
    _add(products, "elsewhere", categoryId="cat_2")
    _add(products, "hidden", categoryId="cat_1", isActive=False)

    response = client.get("/api/v1/products/main")

    assert response.status_code == 200
    assert response.headers["cache-control"] == PUBLIC_CACHE_CONTROL
    body = response.json()
    assert body["id"] == "main"
    assert [p["id"] for p in body["related"]] == ["sibling", "elsewhere"]
    assert not INTERNAL_PRODUCT_FIELDS & body.keys()
    assert all(not INTERNAL_PRODUCT_FIELDS & p.keys() for p in body["related"])


@pytest.mark.parametrize("slug", ["hidden", "missing"])
def test_inactive_or_unknown_product_is_404(
    client: TestClient, products: FakeProductRepository, slug: str
) -> None:
    _add(products, "hidden", isActive=False)

    response = client.get(f"/api/v1/products/{slug}")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    assert "cache-control" not in response.headers


# --- GET /api/v1/categories --------------------------------------------------------


def test_categories_in_display_order_with_cache_control(client: TestClient) -> None:
    response = client.get("/api/v1/categories")

    assert response.status_code == 200
    assert [c["slug"] for c in response.json()] == ["fashion", "electronics"]
    assert response.headers["cache-control"] == PUBLIC_CACHE_CONTROL


# --- GET /api/v1/settings/public ---------------------------------------------------


def test_public_settings(client: TestClient) -> None:
    response = client.get("/api/v1/settings/public")

    assert response.status_code == 200
    assert response.headers["cache-control"] == PUBLIC_CACHE_CONTROL
    assert response.json() == {
        "storeName": "NasserNet",
        "whatsappNumber": "+212612345678",
        "deliveryFee": 30,
        "freeDeliveryThreshold": 500,
        "announcementBanner": {
            "ar": "توصيل مجاني للطلبات فوق 500 درهم",
            "fr": "Livraison gratuite dès 500 MAD",
            "en": "Free delivery on orders over 500 MAD",
        },
        "socialLinks": {
            "facebook": "https://facebook.com/nassernet",
            "instagram": None,
            "tiktok": None,
            "youtube": None,
        },
        "business": {"legalName": "", "email": "", "address": "", "ice": "", "rc": ""},
    }


def test_missing_settings_document_is_503(
    client: TestClient, store_settings: FakeSettingsRepository
) -> None:
    store_settings.data = None

    response = client.get("/api/v1/settings/public")

    # 503 makes the storefront fall back to its built-in defaults.
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "service_unavailable"
    assert "cache-control" not in response.headers


# --- Never expose internal fields -------------------------------------------------


def test_no_public_route_schema_mentions_internal_fields(client: TestClient) -> None:
    """Checks the OpenAPI response schemas of every public route, recursively."""
    schema = client.get("/openapi.json").json()
    components = schema["components"]["schemas"]
    # Order.adminNotes is the internal field that must never reach a public route.
    internal = INTERNAL_PRODUCT_FIELDS | {"adminNotes", "admin_notes"}

    def properties(ref_schema: dict[str, Any], seen: set[str]) -> set[str]:
        names: set[str] = set()
        if "$ref" in ref_schema:
            name = ref_schema["$ref"].rsplit("/", 1)[-1]
            if name in seen:
                return names
            seen.add(name)
            return properties(components[name], seen)
        for key, value in ref_schema.get("properties", {}).items():
            names.add(key)
            names |= properties(value, seen)
        for nested in ("items", "additionalProperties"):
            if isinstance(ref_schema.get(nested), dict):
                names |= properties(ref_schema[nested], seen)
        for union in ("anyOf", "allOf", "oneOf"):
            for option in ref_schema.get(union, []):
                names |= properties(option, seen)
        return names

    public_paths = [
        p
        for p, item in schema["paths"].items()
        if p.startswith("/api/v1/") and "/admin" not in p and "get" in item
    ]
    assert {"/api/v1/products", "/api/v1/products/{slug}", "/api/v1/settings/public"} <= set(
        public_paths
    )
    for path in public_paths:
        ok = schema["paths"][path]["get"]["responses"]["200"]["content"]["application/json"]
        exposed = properties(ok["schema"], set())
        assert not internal & exposed, (path, internal & exposed)
