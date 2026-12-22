"""Firestore repository tests against a mocked client: query shape and doc mapping."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from unittest.mock import MagicMock

import pytest
from google.cloud.firestore_v1 import Query

from app.repositories import (
    FirestoreCategoryRepository,
    FirestoreOrderRepository,
    FirestoreProductRepository,
    FirestoreReviewRepository,
    FirestoreSettingsRepository,
    InvalidCursorError,
    OrderFilters,
    ProductQuery,
    ProductSort,
)
from app.repositories import orders as orders_module
from app.repositories import reviews as reviews_module
from tests.fakes import category_data, product_data, settings_data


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
    assert collection.calls == [("where", ("categoryId", "==", "cat_1"))]


def test_soft_deleted_products_do_not_keep_a_category() -> None:
    deleted = product_data(deletedAt=datetime(2026, 12, 1, tzinfo=UTC))
    collection = FakeCollection([_snapshot("prod_1", deleted)], {})

    assert (
        FirestoreProductRepository(_db_with(collection)).has_products_in_category("cat_1") is False
    )


def test_has_orders_for_product_uses_array_contains() -> None:
    collection = FakeCollection([_snapshot("ord_1", None)], {})

    assert FirestoreOrderRepository(_db_with(collection)).has_orders_for_product("p1") is True
    assert collection.calls == [("where", ("productIds", "array_contains", "p1")), ("limit", 1)]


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


def test_list_active_filters_on_is_active_only() -> None:
    results = [_snapshot("prod_1", product_data()), _snapshot("prod_2", product_data(slug="b"))]
    collection = FakeCollection(results, {})
    repo = FirestoreProductRepository(_db_with(collection))

    products = repo.list_active()

    # A single equality filter: Firestore serves it from the automatic index.
    assert collection.calls == [("where", ("isActive", "==", True))]
    assert [p.id for p in products] == ["prod_1", "prod_2"]


def test_settings_repository_reads_the_store_document() -> None:
    collection = FakeCollection([], {"store": settings_data()})
    db = _db_with(collection)
    repo = FirestoreSettingsRepository(db)

    settings = repo.get()

    db.collection.assert_called_once_with("settings")
    assert settings is not None
    assert settings.delivery_fee == 30
    assert settings.social_links.tiktok is None


def test_settings_repository_returns_none_when_missing() -> None:
    assert FirestoreSettingsRepository(_db_with(FakeCollection([], {}))).get() is None


# --- Orders -------------------------------------------------------------------


class _OrdersDb:
    """A Firestore client stand-in with one FakeCollection per collection name."""

    def __init__(self, collections: dict[str, FakeCollection]) -> None:
        self.collections = collections
        self.transaction_obj = MagicMock(name="transaction")

    def collection(self, name: str) -> FakeCollection:
        return self.collections.setdefault(name, FakeCollection([], {}))

    def transaction(self) -> MagicMock:
        return self.transaction_obj

    def get_all(self, refs: list[Any], transaction: Any = None) -> list[MagicMock]:
        assert transaction is self.transaction_obj
        return [ref.get() for ref in refs]


@pytest.fixture
def run_transactions_inline(monkeypatch: pytest.MonkeyPatch) -> None:
    """Replace Firestore's @transactional (which needs a server) with a direct call."""
    monkeypatch.setattr(orders_module, "transactional", lambda fn: fn)
    monkeypatch.setattr(reviews_module, "transactional", lambda fn: fn)


def test_order_transaction_reads_in_the_transaction_and_writes_at_the_end(
    run_transactions_inline: None,
) -> None:
    db = _OrdersDb(
        {
            "products": FakeCollection([], {"prod_1": product_data()}),
            "counters": FakeCollection([], {"orders-2026": {"last": 41}}),
        }
    )
    repo = FirestoreOrderRepository(db)  # type: ignore[arg-type]
    txn = db.transaction_obj

    def work(tx: Any) -> tuple[Any, ...]:
        products = tx.get_products(["prod_1", "missing"])
        counter = tx.get_order_counter(2026)
        lock = tx.get_duplicate_lock("abc")
        tx.update_product("prod_1", {"stock": 1})
        tx.set_order_counter(2026, counter + 1)
        order_id = tx.create_order({"publicCode": "NN-2026-000042"})
        assert not txn.set.called and not txn.update.called  # nothing sent yet
        return set(products), counter, lock, order_id

    product_ids, counter, lock, order_id = repo.run_transaction(work)

    assert (product_ids, counter, lock, order_id) == ({"prod_1"}, 41, None, "auto_id")
    txn.update.assert_called_once()
    assert txn.update.call_args.args[1] == {"stock": 1}
    set_payloads = [c.args[1] for c in txn.set.call_args_list]
    assert set_payloads == [{"last": 42}, {"publicCode": "NN-2026-000042"}]
    counter_ref = db.collections["counters"].refs["orders-2026"]
    counter_ref.get.assert_called_with(transaction=txn)


def test_order_transaction_writes_nothing_when_work_fails(run_transactions_inline: None) -> None:
    db = _OrdersDb({})
    repo = FirestoreOrderRepository(db)  # type: ignore[arg-type]

    def work(tx: Any) -> None:
        tx.create_order({"publicCode": "x"})
        raise RuntimeError("out of stock")

    with pytest.raises(RuntimeError):
        repo.run_transaction(work)
    assert not db.transaction_obj.set.called


def test_iter_orders_builds_the_indexed_query() -> None:
    collection = FakeCollection([], {"ord_9": {"x": 1}})
    repo = FirestoreOrderRepository(_db_with(collection))
    start = datetime(2026, 12, 1, tzinfo=UTC)
    end = datetime(2026, 12, 8, tzinfo=UTC)

    list(
        repo.iter_orders(
            OrderFilters(status="new", created_from=start, created_to=end), after_id="ord_9"
        )
    )

    assert collection.calls == [
        ("where", ("status", "==", "new")),
        ("where", ("createdAt", ">=", start)),
        ("where", ("createdAt", "<", end)),
        ("order_by", ("createdAt", Query.DESCENDING)),
        ("start_after", "ord_9"),
    ]
    with pytest.raises(InvalidCursorError):
        list(repo.iter_orders(OrderFilters(), after_id="ghost"))


# --- Reviews --------------------------------------------------------------------


def test_review_queries_use_the_indexed_shapes() -> None:
    collection = FakeCollection([], {"rev_9": {"x": 1}})
    repo = FirestoreReviewRepository(_db_with(collection))

    list(repo.iter_approved_for_product("p1", after_id="rev_9"))
    assert collection.calls == [
        ("where", ("productId", "==", "p1")),
        ("where", ("status", "==", "approved")),
        ("order_by", ("createdAt", Query.DESCENDING)),
        ("start_after", "rev_9"),
    ]

    collection.calls.clear()
    list(repo.iter_by_status("pending"))
    assert collection.calls == [
        ("where", ("status", "==", "pending")),
        ("order_by", ("createdAt", Query.DESCENDING)),
    ]
    with pytest.raises(InvalidCursorError):
        list(repo.iter_by_status(None, after_id="ghost"))


def test_review_transaction_buffers_writes(run_transactions_inline: None) -> None:
    review = {
        "productId": "prod_1",
        "authorName": "A",
        "rating": 5,
        "comment": "",
        "status": "pending",
        "createdAt": datetime(2026, 12, 1, tzinfo=UTC),
    }
    db = _OrdersDb(
        {
            "reviews": FakeCollection([], {"rev_1": review}),
            "products": FakeCollection([], {"prod_1": product_data()}),
        }
    )
    repo = FirestoreReviewRepository(db)  # type: ignore[arg-type]
    txn = db.transaction_obj

    def work(tx: Any) -> tuple[Any, Any]:
        found = tx.get_review("rev_1"), tx.get_product("prod_1")
        tx.update_product("prod_1", {"ratingCount": 1})
        tx.update_review("rev_1", {"status": "approved"})
        assert not txn.update.called
        return found

    found_review, found_product = repo.run_transaction(work)

    assert (found_review.id, found_product.id) == ("rev_1", "prod_1")
    assert [c.args[1] for c in txn.update.call_args_list] == [
        {"ratingCount": 1},
        {"status": "approved"},
    ]


# --- Analytics ------------------------------------------------------------------


def test_as_increments_converts_numbers_only() -> None:
    from app.repositories.orders import as_increments

    converted = as_increments({"revenue": 130, "sold": {"p": -2}, "cityNames": {"fes": "Fès"}})

    assert type(converted["revenue"]).__name__ == type(orders_module.Increment(1)).__name__
    assert converted["cityNames"] == {"fes": "Fès"}
    assert set(converted["sold"]) == {"p"}


def test_event_transaction_reads_markers_and_buffers_increments(
    run_transactions_inline: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.repositories import analytics as analytics_module

    monkeypatch.setattr(analytics_module, "transactional", lambda fn: fn)
    seen_at = datetime(2026, 12, 21, tzinfo=UTC)
    db = _OrdersDb({"eventDedupe": FakeCollection([], {"k1": {"at": seen_at}})})
    repo = analytics_module.FirestoreAnalyticsRepository(db)  # type: ignore[arg-type]
    txn = db.transaction_obj

    def work(tx: Any) -> dict[str, datetime]:
        markers = tx.get_markers(["k1", "k2"])
        tx.increment_product("p1", "views", 1)
        tx.add_daily_stats("2026-12-21", {"views": {"p1": 1}})
        assert not txn.update.called and not txn.set.called
        return markers

    assert repo.run_transaction(work) == {"k1": seen_at}
    txn.update.assert_called_once()
    assert txn.set.call_args.kwargs == {"merge": True}


def test_count_orders_uses_a_count_aggregation() -> None:
    from app.repositories.analytics import FirestoreAnalyticsRepository

    aggregation = MagicMock()
    aggregation.get.return_value = [[MagicMock(value=7)]]
    query = MagicMock()
    query.count.return_value = aggregation
    db = MagicMock()
    db.collection.return_value.where.return_value = query

    assert FirestoreAnalyticsRepository(db).count_orders_with_status("new") == 7
    query.count.assert_called_once_with(alias="total")
    query.stream.assert_not_called()  # never reads the documents themselves
