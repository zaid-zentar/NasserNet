"""Firestore repository tests against a mocked client: query shape and doc mapping."""

from __future__ import annotations

from typing import Any
from unittest.mock import MagicMock

import pytest
from google.cloud.firestore_v1 import Query

from app.repositories import (
    FirestoreCategoryRepository,
    FirestoreProductRepository,
    InvalidCursorError,
    ProductQuery,
    ProductSort,
)
from tests.fakes import category_data, product_data


def _snapshot(doc_id: str, data: dict[str, Any] | None) -> MagicMock:
    snapshot = MagicMock()
    snapshot.id = doc_id
    snapshot.exists = data is not None
    snapshot.to_dict.return_value = data
    return snapshot


class ChainQuery:
    """Records chained Firestore query calls and streams fixed snapshots."""

    def __init__(self, results: list[MagicMock]) -> None:
        self.calls: list[tuple[str, Any]] = []
        self._results = results

    def where(self, *, filter: Any) -> ChainQuery:  # noqa: A002 - Firestore's keyword
        self.calls.append(("where", (filter.field_path, filter.op_string, filter.value)))
        return self

    def order_by(self, field_path: str, direction: str = Query.ASCENDING) -> ChainQuery:
        self.calls.append(("order_by", (field_path, direction)))
        return self

    def start_after(self, snapshot: Any) -> ChainQuery:
        self.calls.append(("start_after", snapshot.id))
        return self

    def limit(self, count: int) -> ChainQuery:
        self.calls.append(("limit", count))
        return self

    def stream(self) -> list[MagicMock]:
        return list(self._results)


def _db_with(collection: Any) -> MagicMock:
    db = MagicMock()
    db.collection.return_value = collection
    return db


class FakeCollection(ChainQuery):
    def __init__(self, results: list[MagicMock], docs: dict[str, dict[str, Any]]) -> None:
        super().__init__(results)
        self.docs = docs
        self.refs: dict[str, MagicMock] = {}

    def document(self, doc_id: str | None = None) -> MagicMock:
        doc_id = doc_id or "auto_id"
        ref = self.refs.setdefault(doc_id, MagicMock(id=doc_id))
        ref.get.return_value = _snapshot(doc_id, self.docs.get(doc_id))
        return ref


def test_get_maps_document_id_and_missing_docs() -> None:
    collection = FakeCollection([], {"prod_1": product_data()})
    repo = FirestoreProductRepository(_db_with(collection))

    product = repo.get("prod_1")
    assert product is not None
    assert product.id == "prod_1"
    assert product.price_after == 199
    assert repo.get("missing") is None


def test_list_builds_indexed_query_and_next_cursor() -> None:
    results = [_snapshot(f"prod_{i}", product_data(slug=f"p{i}")) for i in range(3)]
    collection = FakeCollection(results, {"prod_9": product_data()})
    repo = FirestoreProductRepository(_db_with(collection))

    items, next_cursor = repo.list(
        ProductQuery(
            is_active=True,
            category_id="cat_1",
            sort=ProductSort.PRICE_ASC,
            limit=2,
            cursor="prod_9",
        )
    )

    assert collection.calls == [
        ("where", ("isActive", "==", True)),
        ("where", ("categoryId", "==", "cat_1")),
        ("order_by", ("priceAfter", Query.ASCENDING)),
        ("start_after", "prod_9"),
        ("limit", 3),
    ]
    assert [p.id for p in items] == ["prod_0", "prod_1"]
    assert next_cursor == "prod_1"


@pytest.mark.parametrize(
    ("sort", "order"),
    [
        (ProductSort.NEWEST, ("createdAt", Query.DESCENDING)),
        (ProductSort.PRICE_DESC, ("priceAfter", Query.DESCENDING)),
        (ProductSort.BEST_SELLING, ("soldCount", Query.DESCENDING)),
    ],
)
def test_list_sort_orders(sort: ProductSort, order: tuple[str, str]) -> None:
    collection = FakeCollection([_snapshot("prod_0", product_data())], {})
    repo = FirestoreProductRepository(_db_with(collection))

    items, next_cursor = repo.list(ProductQuery(sort=sort, limit=5))

    assert ("order_by", order) in collection.calls
    assert len(items) == 1
    assert next_cursor is None


def test_list_rejects_cursor_for_missing_document() -> None:
    repo = FirestoreProductRepository(_db_with(FakeCollection([], {})))

    with pytest.raises(InvalidCursorError):
        repo.list(ProductQuery(cursor="ghost"))


def test_create_uses_auto_id_and_does_not_store_id() -> None:
    collection = FakeCollection([], {})
    repo = FirestoreProductRepository(_db_with(collection))
    data = product_data()

    product = repo.create(data)

    assert product.id == "auto_id"
    collection.refs["auto_id"].set.assert_called_once_with(data)
    assert "id" not in data


def test_update_and_delete_target_the_document() -> None:
    collection = FakeCollection([], {})
    repo = FirestoreProductRepository(_db_with(collection))

    repo.update("prod_1", {"stock": 3})
    repo.delete("prod_1")

    collection.refs["prod_1"].update.assert_called_once_with({"stock": 3})
    collection.refs["prod_1"].delete.assert_called_once_with()


def test_has_products_in_category() -> None:
    collection = FakeCollection([_snapshot("prod_1", product_data())], {})
    repo = FirestoreProductRepository(_db_with(collection))

    assert repo.has_products_in_category("cat_1") is True
    assert collection.calls == [("where", ("categoryId", "==", "cat_1")), ("limit", 1)]


def test_category_repository_lists_by_order_and_finds_by_slug() -> None:
    results = [_snapshot("cat_1", category_data())]
    collection = FakeCollection(results, {})
    repo = FirestoreCategoryRepository(_db_with(collection))

    assert [c.id for c in repo.list_all()] == ["cat_1"]
    found = repo.get_by_slug("electronics")
    assert found is not None and found.slug == "electronics"
    assert collection.calls == [
        ("order_by", ("order", Query.ASCENDING)),
        ("where", ("slug", "==", "electronics")),
        ("limit", 1),
    ]
