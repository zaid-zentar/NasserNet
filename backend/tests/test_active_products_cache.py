"""The storefront's product list is read from Firestore at most every 30 seconds."""

from __future__ import annotations

from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.repositories.products import (
    ActiveProductsCache,
    FirestoreProductRepository,
    active_products_cache,
)
from app.routers.deps import get_catalog_service
from app.services import CatalogService
from tests.fakes import FakeCategoryRepository, product_data


class CountingCollection:
    """Just enough of a Firestore collection to count catalog reads."""

    def __init__(self) -> None:
        self.reads = 0
        self.ids = ["buds"]

    def where(self, **_: Any) -> CountingCollection:
        return self

    def stream(self) -> Iterator[Any]:
        self.reads += 1
        for doc_id in self.ids:
            yield SimpleNamespace(id=doc_id, to_dict=lambda: product_data(slug="buds"))

    def document(self, _: str = "new") -> Any:
        return SimpleNamespace(
            id="new", set=lambda data: None, update=lambda data: None, delete=lambda: None
        )


@pytest.fixture(autouse=True)
def empty_cache() -> Iterator[None]:
    active_products_cache.clear()
    yield
    active_products_cache.clear()


@pytest.fixture
def collection() -> CountingCollection:
    return CountingCollection()


@pytest.fixture
def products(collection: CountingCollection) -> FirestoreProductRepository:
    return FirestoreProductRepository(SimpleNamespace(collection=lambda _: collection))  # type: ignore[arg-type]


def test_visits_share_one_read(
    products: FirestoreProductRepository, collection: CountingCollection
) -> None:
    first = products.list_active()
    first.clear()  # a caller changing its list must not change the next one

    assert [p.id for p in products.list_active()] == ["buds"]
    assert collection.reads == 1


@pytest.mark.parametrize("change", ["create", "update", "delete"])
def test_a_product_change_is_visible_at_once(
    products: FirestoreProductRepository, collection: CountingCollection, change: str
) -> None:
    products.list_active()
    if change == "create":
        products.create(product_data(slug="new"))
    elif change == "update":
        products.update("buds", {"stock": 1})
    else:
        products.delete("buds")
    products.list_active()

    assert collection.reads == 2


def test_the_list_expires_and_a_failure_is_not_kept() -> None:
    now = 0.0
    cache = ActiveProductsCache(30, clock=lambda: now)
    loads: list[int] = []

    def load() -> list[Any]:
        loads.append(1)
        if len(loads) == 1:
            raise RuntimeError("Firestore is down")
        return []

    with pytest.raises(RuntimeError):
        cache.get(load)
    cache.get(load)
    now = 29.0
    cache.get(load)
    assert len(loads) == 2
    now = 30.0
    cache.get(load)
    assert len(loads) == 3


def test_large_answers_are_compressed(
    products: FirestoreProductRepository, collection: CountingCollection
) -> None:
    collection.ids = [f"buds-{i}" for i in range(10)]
    app.dependency_overrides[get_catalog_service] = lambda: CatalogService(
        products, FakeCategoryRepository()
    )
    try:
        response = TestClient(app).get(
            "/api/v1/products", headers={"Accept-Encoding": "gzip", "Origin": "http://x.test"}
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.headers.get("content-encoding") == "gzip"
