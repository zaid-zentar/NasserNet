"""In-memory stand-ins for the Firestore repositories, used by service and API tests.

They follow the same contract as the Firestore classes: ``data`` dicts use camelCase
field names, ``list`` filters/sorts like the Firestore query and pages by document ID.
"""

from __future__ import annotations

import itertools
from copy import deepcopy
from datetime import UTC, datetime
from typing import Any

from app.repositories import InvalidCursorError, ProductQuery, ProductSort
from app.schemas import Category, Product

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

    def has_products_in_category(self, category_id: str) -> bool:
        return any(doc["categoryId"] == category_id for doc in self.docs.values())

    def create(self, data: dict[str, Any]) -> Product:
        doc_id = f"prod_{next(self._ids)}"
        self.docs[doc_id] = deepcopy(data)
        return self._to_model(doc_id)

    def update(self, product_id: str, changes: dict[str, Any]) -> None:
        self.updates.append((product_id, deepcopy(changes)))
        self.docs[product_id].update(deepcopy(changes))

    def delete(self, product_id: str) -> None:
        self.docs.pop(product_id, None)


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
