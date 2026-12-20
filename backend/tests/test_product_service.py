from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from pydantic import ValidationError

from app.repositories import ProductSort
from app.schemas import ProductCreate, ProductUpdate
from app.services import (
    BusinessRuleError,
    ConflictError,
    InvalidReferenceError,
    InvalidRequestError,
    NotFoundError,
    ProductService,
    compute_discount_percent,
)
from tests.fakes import (
    BASE_TIME,
    LOCALIZED,
    FakeCategoryRepository,
    FakeProductRepository,
    category_data,
    product_data,
)

NOW = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)


@pytest.fixture
def categories() -> FakeCategoryRepository:
    repo = FakeCategoryRepository()
    repo.create(category_data())  # cat_1
    repo.create(category_data(slug="fashion", order=2))  # cat_2
    return repo


@pytest.fixture
def products() -> FakeProductRepository:
    return FakeProductRepository()


@pytest.fixture
def service(products: FakeProductRepository, categories: FakeCategoryRepository) -> ProductService:
    return ProductService(products, categories, clock=lambda: NOW)


def _create_payload(**overrides: Any) -> ProductCreate:
    payload: dict[str, Any] = {
        "slug": "wireless-earbuds-pro",
        "title": LOCALIZED,
        "description": LOCALIZED,
        "categoryId": "cat_1",
        "images": ["https://res.cloudinary.com/demo/image/upload/earbuds.jpg"],
        "priceBefore": 299,
        "priceAfter": 199,
        "stock": 24,
    }
    payload.update(overrides)
    return ProductCreate.model_validate(payload)


@pytest.mark.parametrize(
    ("before", "after", "expected"),
    [
        (299, 199, 33),
        (100, 100, 0),
        (100, 0, 100),
        (0, 0, 0),
        (200, 199, 1),  # exactly 0.5% rounds half up, not to even
        (300, 299, 0),  # 0.33%
        (1000, 875, 13),  # 12.5% rounds half up
    ],
)
def test_compute_discount_percent(before: int, after: int, expected: int) -> None:
    assert compute_discount_percent(before, after) == expected


def test_create_sets_backend_fields(
    service: ProductService, products: FakeProductRepository
) -> None:
    product = service.create(_create_payload())

    assert product.id == "prod_1"
    assert product.discount_percent == 33
    assert product.is_active is True
    assert product.is_featured is False
    assert (product.views, product.clicks, product.sold_count) == (0, 0, 0)
    assert (product.rating_avg, product.rating_count) == (0, 0)
    assert product.created_at == product.updated_at == NOW

    stored = products.docs["prod_1"]
    assert "id" not in stored
    assert stored["categoryId"] == "cat_1"
    assert stored["discountPercent"] == 33
    assert stored["createdAt"] == NOW


def test_create_rejects_duplicate_slug(service: ProductService) -> None:
    service.create(_create_payload())

    with pytest.raises(ConflictError):
        service.create(_create_payload())


def test_create_rejects_unknown_category(service: ProductService) -> None:
    with pytest.raises(InvalidReferenceError):
        service.create(_create_payload(categoryId="cat_missing"))


def test_create_payload_rejects_backend_fields_and_bad_prices() -> None:
    with pytest.raises(ValidationError):
        _create_payload(discountPercent=50)
    with pytest.raises(ValidationError):
        _create_payload(views=10)
    with pytest.raises(ValidationError):
        _create_payload(priceBefore=100, priceAfter=150)


def test_update_writes_only_changed_fields_and_recomputes_discount(
    service: ProductService, products: FakeProductRepository
) -> None:
    products.docs["prod_x"] = product_data(views=50, soldCount=3)

    updated = service.update("prod_x", ProductUpdate.model_validate({"priceAfter": 149}))

    assert updated.price_after == 149
    assert updated.discount_percent == 50
    assert updated.updated_at == NOW
    assert updated.created_at == BASE_TIME
    assert updated.views == 50
    # Counters are never written back, so concurrent increments are not lost.
    assert products.updates == [
        ("prod_x", {"priceAfter": 149, "discountPercent": 50, "updatedAt": NOW})
    ]


def test_update_checks_price_rule_against_merged_product(
    service: ProductService, products: FakeProductRepository
) -> None:
    products.docs["prod_x"] = product_data(priceBefore=299, priceAfter=199)

    with pytest.raises(BusinessRuleError):
        service.update("prod_x", ProductUpdate.model_validate({"priceBefore": 100}))
    assert products.updates == []


def test_update_slug_and_category_checks(
    service: ProductService, products: FakeProductRepository
) -> None:
    products.docs["prod_a"] = product_data(slug="a")
    products.docs["prod_b"] = product_data(slug="b")

    with pytest.raises(ConflictError):
        service.update("prod_b", ProductUpdate.model_validate({"slug": "a"}))
    with pytest.raises(InvalidReferenceError):
        service.update("prod_b", ProductUpdate.model_validate({"categoryId": "cat_missing"}))

    # Keeping its own slug is not a conflict; moving to a real category is fine.
    updated = service.update(
        "prod_b", ProductUpdate.model_validate({"slug": "b", "categoryId": "cat_2"})
    )
    assert updated.category_id == "cat_2"


def test_update_rejects_explicit_null() -> None:
    with pytest.raises(ValidationError, match="Fields cannot be null: stock"):
        ProductUpdate.model_validate({"stock": None})


def test_update_and_delete_missing_product(service: ProductService) -> None:
    with pytest.raises(NotFoundError):
        service.update("nope", ProductUpdate())
    with pytest.raises(NotFoundError):
        service.delete("nope")


def test_delete(service: ProductService, products: FakeProductRepository) -> None:
    products.docs["prod_x"] = product_data()

    service.delete("prod_x")

    assert products.docs == {}


def test_public_detail_hides_inactive_products(
    service: ProductService, products: FakeProductRepository
) -> None:
    products.docs["prod_on"] = product_data(slug="on")
    products.docs["prod_off"] = product_data(slug="off", isActive=False)

    assert service.get_public_by_slug("on").id == "prod_on"
    with pytest.raises(NotFoundError):
        service.get_public_by_slug("off")
    with pytest.raises(NotFoundError):
        service.get_public_by_slug("missing")


def test_list_public_returns_active_products_with_cursor_pages(
    service: ProductService, products: FakeProductRepository
) -> None:
    for i in range(5):
        products.docs[f"prod_{i}"] = product_data(
            slug=f"p{i}", createdAt=BASE_TIME + timedelta(days=i)
        )
    products.docs["prod_hidden"] = product_data(
        slug="hidden", isActive=False, createdAt=BASE_TIME + timedelta(days=10)
    )

    first = service.list_public(limit=2)
    assert [p.id for p in first.items] == ["prod_4", "prod_3"]
    assert first.next_cursor == "prod_3"

    second = service.list_public(limit=2, cursor=first.next_cursor)
    third = service.list_public(limit=2, cursor=second.next_cursor)
    assert [p.id for p in second.items] == ["prod_2", "prod_1"]
    assert [p.id for p in third.items] == ["prod_0"]
    assert third.next_cursor is None


def test_list_public_resolves_category_slug(
    service: ProductService, products: FakeProductRepository
) -> None:
    products.docs["prod_e"] = product_data(slug="e", categoryId="cat_1")
    products.docs["prod_f"] = product_data(slug="f", categoryId="cat_2")

    page = service.list_public(category_slug="fashion", sort=ProductSort.PRICE_ASC)

    assert [p.id for p in page.items] == ["prod_f"]
    assert products.queries[-1].category_id == "cat_2"
    assert products.queries[-1].is_active is True
    with pytest.raises(NotFoundError):
        service.list_public(category_slug="missing")


@pytest.mark.parametrize(
    "kwargs",
    [
        {"category_slug": "electronics", "featured": True},
        {"featured": True, "sort": ProductSort.PRICE_ASC},
        {"category_slug": "electronics", "sort": ProductSort.BEST_SELLING},
        {"limit": 0},
        {"limit": 101},
    ],
)
def test_list_public_rejects_unindexed_combinations(
    service: ProductService, kwargs: dict[str, Any]
) -> None:
    with pytest.raises(InvalidRequestError):
        service.list_public(**kwargs)


def test_list_rejects_unknown_cursor(service: ProductService) -> None:
    with pytest.raises(InvalidRequestError, match="Invalid cursor"):
        service.list_public(cursor="ghost")


def test_list_admin_includes_inactive_and_filters(
    service: ProductService, products: FakeProductRepository
) -> None:
    products.docs["prod_on"] = product_data(slug="on")
    products.docs["prod_off"] = product_data(slug="off", isActive=False)

    assert {p.id for p in service.list_admin().items} == {"prod_on", "prod_off"}
    assert [p.id for p in service.list_admin(is_active=False).items] == ["prod_off"]
    assert service.list_admin(category_id="cat_2").items == []
