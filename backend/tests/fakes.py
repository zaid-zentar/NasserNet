"""In-memory stand-ins for the Firestore repositories, used by service and API tests.

They follow the same contract as the Firestore classes: ``data`` dicts use camelCase
field names, ``list`` filters/sorts like the Firestore query and pages by document ID.
"""

from __future__ import annotations

import itertools
from collections.abc import Callable, Iterator, Sequence
from copy import deepcopy
from datetime import UTC, datetime
from typing import Any, TypeVar

from app.repositories import InvalidCursorError, OrderFilters, ProductQuery, ProductSort
from app.repositories.blacklist import AlreadyListedError, entry_id
from app.repositories.orders import counter_id
from app.schemas import BlacklistEntry, Category, Order, Product, Review, Settings
from app.services.stats import merge_delta

T = TypeVar("T")

LOCALIZED = {"ar": "عربي", "fr": "Français", "en": "English"}
BASE_TIME = datetime(2026, 12, 1, tzinfo=UTC)


class FakeCategoryRepository:
    def __init__(self) -> None:
        self.docs: dict[str, dict[str, Any]] = {}
        self._ids = itertools.count(1)

    def _to_model(self, doc_id: str) -> Category:
        return Category.model_validate({**self.docs[doc_id], "id": doc_id})

    def get(self, category_id: str) -> Category | None:
        return self._to_model(category_id) if category_id in self.docs else None

    def get_by_slug(self, slug: str) -> Category | None:
        for doc_id, doc in self.docs.items():
            if doc["slug"] == slug:
                return self._to_model(doc_id)
        return None

    def list_all(self) -> list[Category]:
        ids = sorted(self.docs, key=lambda doc_id: self.docs[doc_id]["order"])
        return [self._to_model(doc_id) for doc_id in ids]

    def create(self, data: dict[str, Any]) -> Category:
        doc_id = f"cat_{next(self._ids)}"
        self.docs[doc_id] = deepcopy(data)
        return self._to_model(doc_id)

    def update(self, category_id: str, changes: dict[str, Any]) -> None:
        self.docs[category_id].update(deepcopy(changes))

    def delete(self, category_id: str) -> None:
        self.docs.pop(category_id, None)


_SORT_KEYS = {
    ProductSort.NEWEST: ("createdAt", True),
    ProductSort.PRICE_ASC: ("priceAfter", False),
    ProductSort.PRICE_DESC: ("priceAfter", True),
    ProductSort.BEST_SELLING: ("soldCount", True),
}


class FakeProductRepository:
    def __init__(self) -> None:
        self.docs: dict[str, dict[str, Any]] = {}
        self.queries: list[ProductQuery] = []
        self.updates: list[tuple[str, dict[str, Any]]] = []
        self.list_active_calls = 0
        self._ids = itertools.count(1)

    def _to_model(self, doc_id: str) -> Product:
        return Product.model_validate({**self.docs[doc_id], "id": doc_id})

    def get(self, product_id: str) -> Product | None:
        return self._to_model(product_id) if product_id in self.docs else None

    def get_by_slug(self, slug: str) -> Product | None:
        for doc_id, doc in self.docs.items():
            if doc["slug"] == slug:
                return self._to_model(doc_id)
        return None

    def list(self, query: ProductQuery) -> tuple[list[Product], str | None]:
        self.queries.append(query)
        ids = [
            doc_id
            for doc_id, doc in self.docs.items()
            if (query.is_active is None or doc["isActive"] == query.is_active)
            and (query.category_id is None or doc["categoryId"] == query.category_id)
            and (query.is_featured is None or doc["isFeatured"] == query.is_featured)
        ]
        field, reverse = _SORT_KEYS[query.sort]
        ids.sort(key=lambda doc_id: (self.docs[doc_id][field], doc_id), reverse=reverse)

        if query.cursor is not None:
            if query.cursor not in self.docs:
                raise InvalidCursorError(query.cursor)
            if query.cursor in ids:
                ids = ids[ids.index(query.cursor) + 1 :]

        page = ids[: query.limit]
        next_cursor = page[-1] if len(ids) > query.limit else None
        return [self._to_model(doc_id) for doc_id in page], next_cursor

    def list_active(self) -> list[Product]:
        self.list_active_calls += 1
        return [self._to_model(doc_id) for doc_id, doc in self.docs.items() if doc["isActive"]]

    def has_products_in_category(self, category_id: str) -> bool:
        return any(
            doc["categoryId"] == category_id and not doc.get("deletedAt")
            for doc in self.docs.values()
        )

    def create(self, data: dict[str, Any]) -> Product:
        doc_id = f"prod_{next(self._ids)}"
        self.docs[doc_id] = deepcopy(data)
        return self._to_model(doc_id)

    def update(self, product_id: str, changes: dict[str, Any]) -> None:
        self.updates.append((product_id, deepcopy(changes)))
        self.docs[product_id].update(deepcopy(changes))

    def delete(self, product_id: str) -> None:
        self.docs.pop(product_id, None)


class _FakeOrderTransaction:
    """Reads see committed state; writes are buffered and applied on success only."""

    def __init__(self, repo: FakeOrderRepository) -> None:
        self._repo = repo
        self._writes: list[Callable[[], None]] = []
        self.wrote = False

    def get_products(self, product_ids: Sequence[str]) -> dict[str, Product]:
        self._check_no_writes_yet()
        products = self._repo.products
        return {pid: products._to_model(pid) for pid in product_ids if pid in products.docs}

    def get_order(self, order_id: str) -> Order | None:
        self._check_no_writes_yet()
        return self._repo.get(order_id)

    def get_duplicate_lock(self, key: str) -> datetime | None:
        self._check_no_writes_yet()
        lock = self._repo.locks.get(key)
        return lock["createdAt"] if lock else None

    def get_order_counter(self, year: int) -> int:
        self._check_no_writes_yet()
        return int(self._repo.counters.get(counter_id(year), {}).get("last", 0))

    def update_product(self, product_id: str, changes: dict[str, Any]) -> None:
        self._write(lambda: self._repo.products.docs[product_id].update(deepcopy(changes)))

    def set_order_counter(self, year: int, value: int) -> None:
        self._write(lambda: self._repo.counters.__setitem__(counter_id(year), {"last": value}))

    def set_duplicate_lock(self, key: str, *, created_at: datetime, order_id: str) -> None:
        lock = {"createdAt": created_at, "orderId": order_id}
        self._write(lambda: self._repo.locks.__setitem__(key, lock))

    def create_order(self, data: dict[str, Any]) -> str:
        order_id = f"ord_{next(self._repo._ids)}"
        self._write(lambda: self._repo.docs.__setitem__(order_id, deepcopy(data)))
        return order_id

    def update_order(self, order_id: str, changes: dict[str, Any]) -> None:
        self._write(lambda: self._repo.docs[order_id].update(deepcopy(changes)))

    def delete_order(self, order_id: str) -> None:
        self._write(lambda: self._repo.docs.pop(order_id))

    def add_daily_stats(self, day: str, delta: dict[str, Any]) -> None:
        self._write(lambda: merge_delta(self._repo.daily_stats.setdefault(day, {}), delta))

    def create_event(self, data: dict[str, Any]) -> None:
        self._write(lambda: self._repo.events.append(deepcopy(data)))

    def _write(self, apply: Callable[[], None]) -> None:
        self.wrote = True
        self._writes.append(apply)

    def _check_no_writes_yet(self) -> None:
        # Firestore refuses reads after writes inside a transaction.
        assert not self.wrote, "read after write inside a transaction"

    def commit(self) -> None:
        for apply in self._writes:
            apply()


class FakeOrderRepository:
    def __init__(self, products: FakeProductRepository) -> None:
        self.products = products
        self.docs: dict[str, dict[str, Any]] = {}
        self.locks: dict[str, dict[str, Any]] = {}
        self.counters: dict[str, dict[str, Any]] = {}
        self.daily_stats: dict[str, dict[str, Any]] = {}
        self.events: list[dict[str, Any]] = []
        self.transactions = 0
        self._ids = itertools.count(1)

    def run_transaction(self, work: Callable[[Any], T]) -> T:
        self.transactions += 1
        tx = _FakeOrderTransaction(self)
        result = work(tx)  # an exception here leaves every document untouched
        tx.commit()
        return result

    def get(self, order_id: str) -> Order | None:
        if order_id not in self.docs:
            return None
        return Order.model_validate({**self.docs[order_id], "id": order_id})

    def get_by_public_code(self, public_code: str) -> Order | None:
        for order_id, doc in self.docs.items():
            if doc["publicCode"] == public_code:
                return self.get(order_id)
        return None

    def iter_orders(self, filters: OrderFilters, *, after_id: str | None = None) -> Iterator[Order]:
        if after_id is not None and after_id not in self.docs:
            raise InvalidCursorError(after_id)
        ids = sorted(self.docs, key=lambda i: (self.docs[i]["createdAt"], i), reverse=True)
        if after_id is not None:
            ids = ids[ids.index(after_id) + 1 :]
        for order_id in ids:
            doc = self.docs[order_id]
            if filters.status is not None and doc["status"] != filters.status:
                continue
            if filters.created_from is not None and doc["createdAt"] < filters.created_from:
                continue
            if filters.created_to is not None and doc["createdAt"] >= filters.created_to:
                continue
            yield Order.model_validate({**doc, "id": order_id})

    def delete(self, order_id: str) -> None:
        self.docs.pop(order_id, None)

    def has_orders_for_product(self, product_id: str) -> bool:
        return any(product_id in doc.get("productIds", []) for doc in self.docs.values())

    def count_created_after(self, since: datetime) -> int:
        return sum(1 for doc in self.docs.values() if doc["createdAt"] > since)

    def latest_created_after(self, since: datetime, limit: int) -> list[Order]:
        newer = [i for i in self.docs if self.docs[i]["createdAt"] > since]
        newer.sort(key=lambda i: (self.docs[i]["createdAt"], i), reverse=True)
        return [Order.model_validate({**self.docs[i], "id": i}) for i in newer[:limit]]


class _FakeReviewTransaction:
    def __init__(self, repo: FakeReviewRepository) -> None:
        self._repo = repo
        self._writes: list[Callable[[], None]] = []

    def get_review(self, review_id: str) -> Review | None:
        assert not self._writes, "read after write inside a transaction"
        return self._repo.get(review_id)

    def get_product(self, product_id: str) -> Product | None:
        assert not self._writes, "read after write inside a transaction"
        return self._repo.products.get(product_id)

    def update_review(self, review_id: str, changes: dict[str, Any]) -> None:
        self._writes.append(lambda: self._repo.docs[review_id].update(deepcopy(changes)))

    def delete_review(self, review_id: str) -> None:
        self._writes.append(lambda: self._repo.docs.pop(review_id))

    def update_product(self, product_id: str, changes: dict[str, Any]) -> None:
        self._writes.append(lambda: self._repo.products.docs[product_id].update(deepcopy(changes)))


class FakeReviewRepository:
    def __init__(self, products: FakeProductRepository) -> None:
        self.products = products
        self.docs: dict[str, dict[str, Any]] = {}
        self._ids = itertools.count(1)

    def create(self, data: dict[str, Any]) -> Review:
        review_id = f"rev_{next(self._ids)}"
        self.docs[review_id] = deepcopy(data)
        return Review.model_validate({**data, "id": review_id})

    def get(self, review_id: str) -> Review | None:
        if review_id not in self.docs:
            return None
        return Review.model_validate({**self.docs[review_id], "id": review_id})

    def _iter(
        self, keep: Callable[[dict[str, Any]], bool], after_id: str | None
    ) -> Iterator[Review]:
        if after_id is not None and after_id not in self.docs:
            raise InvalidCursorError(after_id)
        ids = sorted(self.docs, key=lambda i: (self.docs[i]["createdAt"], i), reverse=True)
        if after_id is not None:
            ids = ids[ids.index(after_id) + 1 :]
        for review_id in ids:
            if keep(self.docs[review_id]):
                yield Review.model_validate({**self.docs[review_id], "id": review_id})

    def iter_by_status(
        self, status: str | None, *, after_id: str | None = None
    ) -> Iterator[Review]:
        return self._iter(lambda d: status is None or d["status"] == status, after_id)

    def iter_approved_for_product(
        self, product_id: str, *, after_id: str | None = None
    ) -> Iterator[Review]:
        return self._iter(
            lambda d: d["productId"] == product_id and d["status"] == "approved", after_id
        )

    def run_transaction(self, work: Callable[[Any], T]) -> T:
        tx = _FakeReviewTransaction(self)
        result = work(tx)
        for apply in tx._writes:
            apply()
        return result


class _FakeEventTransaction:
    def __init__(self, repo: FakeAnalyticsRepository) -> None:
        self._repo = repo
        self._writes: list[Callable[[], None]] = []

    def get_markers(self, keys: Sequence[str]) -> dict[str, datetime]:
        assert not self._writes, "read after write inside a transaction"
        return {k: self._repo.markers[k]["at"] for k in keys if k in self._repo.markers}

    def set_marker(self, key: str, *, at: datetime, expires_at: datetime) -> None:
        marker = {"at": at, "expiresAt": expires_at}
        self._writes.append(lambda: self._repo.markers.__setitem__(key, marker))

    def create_event(self, data: dict[str, Any]) -> None:
        self._writes.append(lambda: self._repo.events.append(deepcopy(data)))

    def increment_product(self, product_id: str, field: str, amount: int) -> None:
        def apply() -> None:
            doc = self._repo.products.docs[product_id]
            doc[field] = doc.get(field, 0) + amount

        self._writes.append(apply)

    def add_daily_stats(self, day: str, delta: dict[str, Any]) -> None:
        self._writes.append(lambda: merge_delta(self._repo.daily_stats.setdefault(day, {}), delta))


class FakeAnalyticsRepository:
    """Shares ``daily_stats`` and ``events`` with a FakeOrderRepository when given one,
    like the real collections."""

    def __init__(
        self, products: FakeProductRepository, orders: FakeOrderRepository | None = None
    ) -> None:
        self.products = products
        self.orders = orders
        self.daily_stats: dict[str, dict[str, Any]] = orders.daily_stats if orders else {}
        self.events: list[dict[str, Any]] = orders.events if orders else []
        self.markers: dict[str, dict[str, Any]] = {}
        self.transactions = 0
        self.daily_reads: list[list[str]] = []

    def existing_product_ids(self, product_ids: Sequence[str]) -> set[str]:
        return {pid for pid in product_ids if pid in self.products.docs}

    def run_transaction(self, work: Callable[[Any], T]) -> T:
        self.transactions += 1
        tx = _FakeEventTransaction(self)
        result = work(tx)
        for apply in tx._writes:
            apply()
        return result

    def get_daily_stats(self, days: Sequence[str]) -> dict[str, dict[str, Any]]:
        self.daily_reads.append(list(days))
        return {day: deepcopy(self.daily_stats[day]) for day in days if day in self.daily_stats}

    def count_orders_with_status(self, status: str) -> int:
        docs = self.orders.docs.values() if self.orders else []
        return sum(1 for doc in docs if doc["status"] == status)


class FakeBlacklistRepository:
    def __init__(self) -> None:
        self.docs: dict[str, dict[str, Any]] = {}

    def list_all(self) -> list[BlacklistEntry]:
        newest = sorted(self.docs, key=lambda i: self.docs[i]["createdAt"], reverse=True)
        return [BlacklistEntry.model_validate({**self.docs[i], "id": i}) for i in newest]

    def add(self, *, phone: str, reason: str, created_at: datetime) -> BlacklistEntry:
        if entry_id(phone) in self.docs:
            raise AlreadyListedError(phone)
        data = {"phone": phone, "reason": reason, "createdAt": created_at}
        self.docs[entry_id(phone)] = data
        return BlacklistEntry.model_validate({**data, "id": entry_id(phone)})

    def remove(self, entry_id: str) -> bool:
        return self.docs.pop(entry_id, None) is not None


class FakeSettingsRepository:
    def __init__(self, data: dict[str, Any] | None = None) -> None:
        self.data = data

    def get(self) -> Settings | None:
        return None if self.data is None else Settings.model_validate(self.data)

    def save(self, settings: Settings) -> None:
        self.data = settings.model_dump(mode="python")


def settings_data(**overrides: Any) -> dict[str, Any]:
    """The stored ``settings/store`` document (camelCase)."""
    data: dict[str, Any] = {
        "storeName": "NasserNet",
        "whatsappNumber": "+212612345678",
        "deliveryFee": 30,
        "freeDeliveryThreshold": 500,
        "announcementBanner": {
            "ar": "توصيل مجاني للطلبات فوق 500 درهم",
            "fr": "Livraison gratuite dès 500 MAD",
            "en": "Free delivery on orders over 500 MAD",
        },
        "socialLinks": {"facebook": "https://facebook.com/nassernet", "instagram": None},
    }
    data.update(overrides)
    return data


def category_data(**overrides: Any) -> dict[str, Any]:
    data: dict[str, Any] = {
        "slug": "electronics",
        "name": LOCALIZED,
        "image": "https://res.cloudinary.com/demo/image/upload/electronics.jpg",
        "order": 1,
    }
    data.update(overrides)
    return data


def product_data(**overrides: Any) -> dict[str, Any]:
    """A complete stored product document (camelCase, no ``id``)."""
    data: dict[str, Any] = {
        "slug": "wireless-earbuds-pro",
        "title": LOCALIZED,
        "description": LOCALIZED,
        "categoryId": "cat_1",
        "images": ["https://res.cloudinary.com/demo/image/upload/earbuds.jpg"],
        "priceBefore": 299,
        "priceAfter": 199,
        "discountPercent": 33,
        "stock": 24,
        "variants": [],
        "isActive": True,
        "isFeatured": False,
        "views": 0,
        "clicks": 0,
        "soldCount": 0,
        "ratingAvg": 0.0,
        "ratingCount": 0,
        "createdAt": BASE_TIME,
        "updatedAt": BASE_TIME,
    }
    data.update(overrides)
    return data
