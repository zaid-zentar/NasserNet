"""Admin product, category, settings and upload routes: validation rules first."""

from __future__ import annotations

import hashlib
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
    get_settings_repository,
    get_upload_signer,
)
from app.services.uploads import CloudinarySigner
from app.utils.slugs import slugify, unique_slug
from tests.fakes import (
    FakeCategoryRepository,
    FakeOrderRepository,
    FakeProductRepository,
    FakeSettingsRepository,
    category_data,
    product_data,
    settings_data,
)
from tests.test_main import _build_app

ADMIN = {"Authorization": "Bearer admin-token"}
IMAGE = "https://res.cloudinary.com/demo/image/upload/v1/nassernet/products/a.jpg"


@pytest.fixture
def categories() -> FakeCategoryRepository:
    repo = FakeCategoryRepository()
    repo.create(category_data())  # cat_1
    return repo


@pytest.fixture
def products() -> FakeProductRepository:
    return FakeProductRepository()


@pytest.fixture
def orders(products: FakeProductRepository) -> FakeOrderRepository:
    return FakeOrderRepository(products)


@pytest.fixture
def store_settings() -> FakeSettingsRepository:
    return FakeSettingsRepository(None)


@pytest.fixture
def client(
    categories: FakeCategoryRepository,
    products: FakeProductRepository,
    orders: FakeOrderRepository,
    store_settings: FakeSettingsRepository,
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[TestClient]:
    def fake_verify(token: str) -> dict[str, Any]:
        if token == "admin-token":
            return {"uid": "admin-1", "admin": True}
        return {"uid": "customer-1"}

    monkeypatch.setattr(security, "verify_id_token", fake_verify)
    app: FastAPI = _build_app()
    app.dependency_overrides[get_category_repository] = lambda: categories
    app.dependency_overrides[get_product_repository] = lambda: products
    app.dependency_overrides[get_order_repository] = lambda: orders
    app.dependency_overrides[get_settings_repository] = lambda: store_settings
    app.dependency_overrides[get_upload_signer] = lambda: CloudinarySigner(
        "demo", "public-key", "s3cret", clock=lambda: 1_766_000_000.7
    )
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def _product(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "title": {"fr": "Écouteurs sans fil Pro"},
        "description": {"fr": "Bluetooth, réduction de bruit."},
        "categoryId": "cat_1",
        "images": [IMAGE],
        "priceBefore": 299,
        "priceAfter": 199,
        "stock": 24,
    }
    body.update(overrides)
    return body


def _create(client: TestClient, **overrides: Any) -> Any:
    return client.post("/api/v1/admin/products", json=_product(**overrides), headers=ADMIN)


# --- Product validation ----------------------------------------------------------


def test_create_product_computes_discount_and_slug(
    client: TestClient, products: FakeProductRepository
) -> None:
    response = _create(client)

    assert response.status_code == 201
    body = response.json()
    assert body["slug"] == "ecouteurs-sans-fil-pro"
    assert body["discountPercent"] == 33
    assert body["title"] == {"fr": "Écouteurs sans fil Pro", "ar": "", "en": ""}
    assert body["deletedAt"] is None
    assert (body["views"], body["soldCount"], body["ratingAvg"]) == (0, 0, 0.0)
    assert products.docs[body["id"]]["slug"] == "ecouteurs-sans-fil-pro"


def test_generated_slugs_are_unique(client: TestClient) -> None:
    slugs = [_create(client).json()["slug"] for _ in range(3)]

    assert slugs == [
        "ecouteurs-sans-fil-pro",
        "ecouteurs-sans-fil-pro-2",
        "ecouteurs-sans-fil-pro-3",
    ]


@pytest.mark.parametrize("slug", [None, "", "   "])
def test_empty_slug_means_generate(client: TestClient, slug: Any) -> None:
    assert _create(client, slug=slug).json()["slug"] == "ecouteurs-sans-fil-pro"


def test_explicit_slug_must_be_unique(client: TestClient) -> None:
    assert _create(client, slug="buds").status_code == 201

    response = _create(client, slug="buds")

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "conflict"


@pytest.mark.parametrize(
    ("overrides", "reason"),
    [
        ({"priceBefore": 100, "priceAfter": 101}, "priceAfter must be less than or equal"),
        ({"title": {"ar": "سماعات", "en": "Earbuds"}}, "fr"),  # French missing
        ({"title": {"fr": "   ", "en": "Earbuds"}}, "French text is required"),
        ({"description": {"fr": ""}}, "French text is required"),
        ({"title": {"fr": "x" * 151}}, "longer than 150"),
        ({"description": {"fr": "x" * 5001}}, "longer than 5000"),
        ({"slug": "Not A Slug"}, "slug"),
        ({"slug": "x" * 81}, "slug"),
        ({"priceBefore": -1}, "priceBefore"),
        ({"priceAfter": 1.5}, "priceAfter"),
        ({"priceBefore": 1_000_001, "priceAfter": 1}, "priceBefore"),
        ({"stock": -1}, "stock"),
        ({"images": ["http://res.cloudinary.com/x.jpg"]}, "https"),
        ({"images": ["javascript:alert(1)"]}, "https"),
        ({"images": [IMAGE] * 11}, "images"),
        ({"variants": [{"size": "M"}, {"size": "M"}]}, "must not repeat"),
        ({"variants": [{}]}, "needs a size or a color"),
        ({"discountPercent": 90}, "discountPercent"),  # computed, never sent
        ({"soldCount": 999}, "soldCount"),
        ({"deletedAt": None}, "deletedAt"),
        ({"categoryId": ""}, "categoryId"),
    ],
)
def test_product_validation(
    client: TestClient, products: FakeProductRepository, overrides: dict[str, Any], reason: str
) -> None:
    response = _create(client, **overrides)

    assert response.status_code == 422, response.text
    assert reason in response.text
    assert products.docs == {}


def test_unknown_category_is_422(client: TestClient) -> None:
    response = _create(client, categoryId="cat_missing")

    assert response.status_code == 422
    assert "does not exist" in response.json()["error"]["message"]


def test_discount_is_recomputed_on_every_save(client: TestClient) -> None:
    product_id = _create(client).json()["id"]

    patched = client.patch(
        f"/api/v1/admin/products/{product_id}", json={"priceAfter": 150}, headers=ADMIN
    )
    replaced = client.put(
        f"/api/v1/admin/products/{product_id}",
        json=_product(priceBefore=200, priceAfter=200, isActive=True, isFeatured=False),
        headers=ADMIN,
    )

    assert patched.json()["discountPercent"] == 50  # 299 -> 150
    assert replaced.json()["discountPercent"] == 0


def test_patch_checks_prices_against_the_stored_product(client: TestClient) -> None:
    product_id = _create(client).json()["id"]

    response = client.patch(
        f"/api/v1/admin/products/{product_id}", json={"priceBefore": 100}, headers=ADMIN
    )

    assert response.status_code == 422  # stored priceAfter is 199


# --- PUT -------------------------------------------------------------------------


def test_put_replaces_fields_but_keeps_slug_counters_and_created_at(
    client: TestClient, products: FakeProductRepository
) -> None:
    created = _create(client).json()
    products.docs[created["id"]].update(views=40, soldCount=7)

    response = client.put(
        f"/api/v1/admin/products/{created['id']}",
        json=_product(
            title={"fr": "Nouveau nom", "en": "New name"},
            stock=3,
            isActive=False,
            isFeatured=True,
        ),
        headers=ADMIN,
    )

    assert response.status_code == 200
    body = response.json()
    assert body["slug"] == created["slug"]  # URL kept although the title changed
    assert body["title"] == {"fr": "Nouveau nom", "ar": "", "en": "New name"}
    assert (body["stock"], body["isActive"], body["isFeatured"]) == (3, False, True)
    assert (body["views"], body["soldCount"]) == (40, 7)
    assert body["createdAt"] == created["createdAt"]


def test_put_requires_every_field(client: TestClient) -> None:
    product_id = _create(client).json()["id"]

    # isActive and isFeatured have no default in a full replacement.
    response = client.put(f"/api/v1/admin/products/{product_id}", json=_product(), headers=ADMIN)

    assert response.status_code == 422


def test_put_can_change_slug_if_free(client: TestClient) -> None:
    first = _create(client, slug="first").json()
    _create(client, slug="second")
    body = _product(isActive=True, isFeatured=False)

    url = f"/api/v1/admin/products/{first['id']}"
    assert client.put(url, json={**body, "slug": "second"}, headers=ADMIN).status_code == 409
    assert client.put(url, json={**body, "slug": "renamed"}, headers=ADMIN).json()["slug"] == (
        "renamed"
    )


def test_put_missing_product_is_404(client: TestClient) -> None:
    body = _product(isActive=True, isFeatured=False)

    assert client.put("/api/v1/admin/products/nope", json=body, headers=ADMIN).status_code == 404


# --- Active toggle -----------------------------------------------------------------


def test_toggle_active(client: TestClient, products: FakeProductRepository) -> None:
    product_id = _create(client).json()["id"]
    url = f"/api/v1/admin/products/{product_id}/active"

    assert client.patch(url, json={"isActive": False}, headers=ADMIN).json()["isActive"] is False
    assert products.docs[product_id]["isActive"] is False
    assert client.patch(url, json={"isActive": True}, headers=ADMIN).json()["isActive"] is True
    assert client.patch(url, json={"isActive": "maybe"}, headers=ADMIN).status_code == 422
    assert client.patch(url, json={}, headers=ADMIN).status_code == 422


# --- Delete ----------------------------------------------------------------------------


def test_product_in_no_order_is_removed(
    client: TestClient, products: FakeProductRepository
) -> None:
    product_id = _create(client).json()["id"]

    response = client.delete(f"/api/v1/admin/products/{product_id}", headers=ADMIN)

    assert response.json() == {"id": product_id, "softDeleted": False}
    assert products.docs == {}


def test_product_in_an_order_is_soft_deleted(
    client: TestClient, products: FakeProductRepository, orders: FakeOrderRepository
) -> None:
    product_id = _create(client, isFeatured=True).json()["id"]
    orders.docs["ord_1"] = {"productIds": [product_id]}

    response = client.delete(f"/api/v1/admin/products/{product_id}", headers=ADMIN)

    assert response.status_code == 200
    assert response.json() == {"id": product_id, "softDeleted": True}
    doc = products.docs[product_id]
    assert doc["isActive"] is False
    assert doc["isFeatured"] is False
    assert doc["deletedAt"] is not None

    # Gone from the storefront, still visible to admins, and frozen.
    assert client.get(f"/api/v1/products/{doc['slug']}").status_code == 404
    assert client.get(f"/api/v1/admin/products/{product_id}", headers=ADMIN).json()["deletedAt"]
    url = f"/api/v1/admin/products/{product_id}"
    assert client.patch(url, json={"stock": 5}, headers=ADMIN).status_code == 409
    assert client.patch(f"{url}/active", json={"isActive": True}, headers=ADMIN).status_code == 409
    body = _product(isActive=True, isFeatured=False)
    assert client.put(url, json=body, headers=ADMIN).status_code == 409
    # Deleting again is harmless.
    assert client.delete(url, headers=ADMIN).json()["softDeleted"] is True


def test_orders_placed_through_checkout_record_their_product_ids(
    client: TestClient, products: FakeProductRepository, orders: FakeOrderRepository
) -> None:
    """The soft-delete check relies on Order.productIds, written at checkout."""
    from app.schemas import OrderCreate
    from app.services import OrderService

    products.docs["prod_x"] = product_data(slug="x", stock=5)
    settings = FakeSettingsRepository(settings_data())
    order = OrderService(orders, settings).place_order(
        OrderCreate.model_validate(
            {
                "items": [{"productId": "prod_x", "qty": 1}],
                "customer": {
                    "fullName": "Salma Bennani",
                    "phone": "0612345678",
                    "city": "Rabat",
                    "address": "12 Rue Hassan II",
                },
                "lang": "fr",
            }
        )
    )

    assert order.product_ids == ["prod_x"]
    assert client.delete("/api/v1/admin/products/prod_x", headers=ADMIN).json()["softDeleted"]


def test_category_with_only_soft_deleted_products_can_be_deleted(
    client: TestClient, products: FakeProductRepository, orders: FakeOrderRepository
) -> None:
    product_id = _create(client).json()["id"]
    assert client.delete("/api/v1/admin/categories/cat_1", headers=ADMIN).status_code == 409

    orders.docs["ord_1"] = {"productIds": [product_id]}
    client.delete(f"/api/v1/admin/products/{product_id}", headers=ADMIN)

    assert client.delete("/api/v1/admin/categories/cat_1", headers=ADMIN).status_code == 204


# --- Categories ----------------------------------------------------------------------


def test_category_crud_with_generated_slug(client: TestClient) -> None:
    created = client.post(
        "/api/v1/admin/categories",
        json={"name": {"fr": "Maison & Cuisine"}, "image": IMAGE, "order": 2},
        headers=ADMIN,
    )
    assert created.status_code == 201
    category = created.json()
    assert category["slug"] == "maison-cuisine"

    listed = client.get("/api/v1/admin/categories", headers=ADMIN)
    assert listed.headers["cache-control"] == "no-store"
    assert [c["slug"] for c in listed.json()] == ["electronics", "maison-cuisine"]

    url = f"/api/v1/admin/categories/{category['id']}"
    patched = client.patch(url, json={"name": {"fr": "Maison", "ar": "منزل"}}, headers=ADMIN)
    assert patched.json()["name"] == {"fr": "Maison", "ar": "منزل", "en": ""}
    assert patched.json()["slug"] == "maison-cuisine"
    assert client.delete(url, headers=ADMIN).status_code == 204


@pytest.mark.parametrize(
    "body",
    [
        {"name": {"en": "Home"}, "image": IMAGE, "order": 1},  # French required
        {"name": {"fr": "Maison"}, "image": "ftp://x/y.jpg", "order": 1},
        {"name": {"fr": "Maison"}, "image": IMAGE, "order": -1},
        {"name": {"fr": "x" * 81}, "image": IMAGE, "order": 1},
        {"slug": "Bad Slug", "name": {"fr": "Maison"}, "image": IMAGE, "order": 1},
    ],
)
def test_category_validation(client: TestClient, body: dict[str, Any]) -> None:
    assert client.post("/api/v1/admin/categories", json=body, headers=ADMIN).status_code == 422


def test_explicit_category_slug_must_be_unique(client: TestClient) -> None:
    body = {"slug": "electronics", "name": {"fr": "Électronique"}, "image": IMAGE, "order": 1}

    assert client.post("/api/v1/admin/categories", json=body, headers=ADMIN).status_code == 409


# --- Settings ------------------------------------------------------------------------


def _settings(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "storeName": " NasserNet ",
        "whatsappNumber": "06 12 34 56 78",
        "deliveryFee": 30,
        "freeDeliveryThreshold": 500,
        "announcementBanner": {"fr": "Livraison gratuite dès 500 MAD"},
        "socialLinks": {"instagram": "https://instagram.com/nassernet", "facebook": ""},
        "business": {"legalName": " Nasser SARL ", "ice": "001234567000089"},
    }
    body.update(overrides)
    return body


def test_settings_are_created_then_read_back(
    client: TestClient, store_settings: FakeSettingsRepository
) -> None:
    assert client.get("/api/v1/admin/settings", headers=ADMIN).status_code == 404
    assert client.get("/api/v1/settings/public").status_code == 503

    saved = client.put("/api/v1/admin/settings", json=_settings(), headers=ADMIN)

    assert saved.status_code == 200
    body = saved.json()
    assert body["storeName"] == "NasserNet"
    assert body["whatsappNumber"] == "+212612345678"
    assert body["announcementBanner"] == {
        "ar": "",
        "fr": "Livraison gratuite dès 500 MAD",
        "en": "",
    }
    assert body["socialLinks"] == {
        "facebook": None,
        "instagram": "https://instagram.com/nassernet",
        "tiktok": None,
        "youtube": None,
    }
    assert body["business"] == {
        "legalName": "Nasser SARL",
        "email": "",
        "address": "",
        "ice": "001234567000089",
        "rc": "",
    }
    assert client.get("/api/v1/admin/settings", headers=ADMIN).json() == body
    assert client.get("/api/v1/settings/public").json() == body
    assert store_settings.data is not None


@pytest.mark.parametrize(
    "overrides",
    [
        {"storeName": "  "},
        {"whatsappNumber": "12345"},
        {"whatsappNumber": "+0612345678"},
        {"deliveryFee": -5},
        {"deliveryFee": 1.5},
        {"freeDeliveryThreshold": -1},
        {"announcementBanner": {"fr": "x" * 201}},
        {"socialLinks": {"tiktok": "http://tiktok.com/@x"}},
        {"socialLinks": {"youtube": "javascript:alert(1)"}},
        {"business": {"ice": "123"}},
        {"business": {"email": "not an email"}},
        {"business": {"unknown": "x"}},
        {"extra": True},
    ],
)
def test_settings_validation(client: TestClient, overrides: dict[str, Any]) -> None:
    assert (
        client.put("/api/v1/admin/settings", json=_settings(**overrides), headers=ADMIN).status_code
        == 422
    )


def test_whatsapp_accepts_international_numbers(client: TestClient) -> None:
    body = _settings(whatsappNumber="0033 6 12 34 56 78")

    assert client.put("/api/v1/admin/settings", json=body, headers=ADMIN).json()[
        "whatsappNumber"
    ] == ("+33612345678")


# --- Upload signature ----------------------------------------------------------------


def test_upload_signature(client: TestClient) -> None:
    response = client.post("/api/v1/admin/uploads/sign", headers=ADMIN)

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    body = response.json()
    assert body == {
        "uploadUrl": "https://api.cloudinary.com/v1_1/demo/image/upload",
        "cloudName": "demo",
        "apiKey": "public-key",
        "timestamp": 1_766_000_000,
        "signature": body["signature"],
        "folder": "nassernet/products",
        "allowedFormats": "jpg,png,webp",
        "maxFileSize": 5 * 1024 * 1024,
    }
    # Cloudinary's documented scheme: sorted "key=value" pairs joined by "&", plus
    # the secret, SHA-1 hex. Computed independently of the SDK.
    to_sign = "allowed_formats=jpg,png,webp&folder=nassernet/products&timestamp=1766000000"
    assert body["signature"] == hashlib.sha1((to_sign + "s3cret").encode()).hexdigest()
    assert "s3cret" not in response.text


def test_upload_signature_needs_cloudinary_config(client: TestClient) -> None:
    app = client.app
    assert isinstance(app, FastAPI)
    del app.dependency_overrides[get_upload_signer]  # real settings: none configured in tests

    response = client.post("/api/v1/admin/uploads/sign", headers=ADMIN)

    assert response.status_code == 503


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("post", "/api/v1/admin/uploads/sign"),
        ("get", "/api/v1/admin/settings"),
        ("put", "/api/v1/admin/settings"),
        ("put", "/api/v1/admin/products/p"),
        ("patch", "/api/v1/admin/products/p/active"),
        ("get", "/api/v1/admin/categories"),
    ],
)
def test_new_admin_routes_require_an_admin(client: TestClient, method: str, path: str) -> None:
    customer = {"Authorization": "Bearer customer-token"}

    assert getattr(client, method)(path).status_code == 401
    assert getattr(client, method)(path, headers=customer).status_code == 403


# --- Slug helpers --------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "slug"),
    [
        ("Écouteurs sans fil – Pro!", "ecouteurs-sans-fil-pro"),
        ("  Thé à la menthe  ", "the-a-la-menthe"),
        ("T-shirt 100% coton", "t-shirt-100-coton"),
        ("سماعات", "item"),  # no Latin letters
        ("a" * 120, "a" * 80),
    ],
)
def test_slugify(text: str, slug: str) -> None:
    assert slugify(text) == slug


def test_unique_slug_stays_within_the_length_limit() -> None:
    base = "a" * 80
    slug = unique_slug(base, lambda s: s == base)

    assert slug == "a" * 78 + "-2"


def test_patch_with_partial_translations_stores_complete_text(
    client: TestClient, products: FakeProductRepository
) -> None:
    """Regression: nested defaults must not be dropped from PATCH writes."""
    product_id = _create(client, title={"fr": "Ancien", "ar": "قديم", "en": "Old"}).json()["id"]

    response = client.patch(
        f"/api/v1/admin/products/{product_id}", json={"title": {"fr": "Nouveau"}}, headers=ADMIN
    )

    assert response.status_code == 200
    assert products.docs[product_id]["title"] == {"fr": "Nouveau", "ar": "", "en": ""}
