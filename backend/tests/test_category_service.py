from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.schemas import CategoryCreate, CategoryUpdate
from app.services import CategoryService, ConflictError, NotFoundError
from tests.fakes import (
    FakeCategoryRepository,
    FakeProductRepository,
    category_data,
    product_data,
)


@pytest.fixture
def categories() -> FakeCategoryRepository:
    return FakeCategoryRepository()


@pytest.fixture
def products() -> FakeProductRepository:
    return FakeProductRepository()


@pytest.fixture
def service(categories: FakeCategoryRepository, products: FakeProductRepository) -> CategoryService:
    return CategoryService(categories, products)


def test_create_and_list_in_display_order(service: CategoryService) -> None:
    service.create(CategoryCreate.model_validate(category_data(slug="b", order=2)))
    service.create(CategoryCreate.model_validate(category_data(slug="a", order=1)))

    assert [c.slug for c in service.list()] == ["a", "b"]


def test_create_rejects_duplicate_slug(service: CategoryService) -> None:
    service.create(CategoryCreate.model_validate(category_data()))

    with pytest.raises(ConflictError):
        service.create(CategoryCreate.model_validate(category_data()))


def test_get_by_slug_and_id(service: CategoryService) -> None:
    created = service.create(CategoryCreate.model_validate(category_data()))

    assert service.get_by_slug("electronics") == created
    assert service.get(created.id) == created
    with pytest.raises(NotFoundError):
        service.get_by_slug("missing")
    with pytest.raises(NotFoundError):
        service.get("missing")


def test_update_changes_only_sent_fields(
    service: CategoryService, categories: FakeCategoryRepository
) -> None:
    created = service.create(CategoryCreate.model_validate(category_data()))

    updated = service.update(created.id, CategoryUpdate.model_validate({"order": 5}))

    assert updated.order == 5
    assert updated.slug == "electronics"
    assert categories.docs[created.id]["order"] == 5


def test_update_rejects_slug_taken_by_another_category(service: CategoryService) -> None:
    service.create(CategoryCreate.model_validate(category_data(slug="a")))
    b = service.create(CategoryCreate.model_validate(category_data(slug="b")))

    with pytest.raises(ConflictError):
        service.update(b.id, CategoryUpdate.model_validate({"slug": "a"}))


def test_update_rejects_null_and_bad_values() -> None:
    with pytest.raises(ValidationError):
        CategoryUpdate.model_validate({"name": None})
    with pytest.raises(ValidationError):
        CategoryUpdate.model_validate({"order": -1})
    with pytest.raises(ValidationError):
        CategoryUpdate.model_validate({"slug": "Not A Slug"})


def test_delete_refuses_category_with_products(
    service: CategoryService,
    categories: FakeCategoryRepository,
    products: FakeProductRepository,
) -> None:
    created = service.create(CategoryCreate.model_validate(category_data()))
    products.docs["prod_1"] = product_data(categoryId=created.id)

    with pytest.raises(ConflictError):
        service.delete(created.id)

    del products.docs["prod_1"]
    service.delete(created.id)
    assert categories.docs == {}


def test_delete_missing_category(service: CategoryService) -> None:
    with pytest.raises(NotFoundError):
        service.delete("missing")
