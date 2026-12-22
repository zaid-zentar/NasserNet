"""Storefront catalog reads: product listing, product detail and related products.

Firestore cannot serve every combination of the storefront's filters and sorts
from composite indexes, and it has no text search. So the repository returns the
whole active catalog with one indexed query (``isActive == true``) and this module
filters, searches, sorts and pages it in memory. A Cash-on-Delivery catalog of a
few hundred, even a few thousand, products fits comfortably; public responses are
also cached by the CDN (see ``Cache-Control`` in ``app.routers.products``). Past
that size, move search to a dedicated index (Algolia, Typesense, ...) behind the
same ``CatalogService`` interface.

Pagination is keyset-based: the cursor encodes the sort key of the last product
on the page, so pages stay consistent when products are added or removed between
requests (no skipped or repeated items, unlike offsets).
"""

from __future__ import annotations

import base64
import binascii
import bisect
import json
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass
from enum import StrEnum

from app.repositories import CategoryRepository, ProductRepository
from app.schemas import Language, Page, Product, ProductDetail, PublicProduct
from app.services.errors import InvalidRequestError, NotFoundError

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100
MAX_SEARCH_LENGTH = 100
RELATED_LIMIT = 8


class CatalogSort(StrEnum):
    NEWEST = "newest"
    PRICE_ASC = "price_asc"
    PRICE_DESC = "price_desc"
    DISCOUNT = "discount"
    RATING = "rating"
    BEST_SELLING = "best_selling"


SortKey = tuple[float | str, ...]


def _age(product: Product) -> float:
    """Newer first when sorted ascending."""
    return -product.created_at.timestamp()


# Each key sorts ascending; every key ends with the ID so the order is total
# (ties never shuffle between requests) and a cursor can point at one product.
_SORT_KEYS: dict[CatalogSort, Callable[[Product], SortKey]] = {
    CatalogSort.NEWEST: lambda p: (_age(p), p.id),
    CatalogSort.PRICE_ASC: lambda p: (p.price_after, _age(p), p.id),
    CatalogSort.PRICE_DESC: lambda p: (-p.price_after, _age(p), p.id),
    CatalogSort.DISCOUNT: lambda p: (-p.discount_percent, _age(p), p.id),
    CatalogSort.RATING: lambda p: (-p.rating_avg, -p.rating_count, _age(p), p.id),
    CatalogSort.BEST_SELLING: lambda p: (-p.sold_count, _age(p), p.id),
}

# Length of each sort key: numbers, then the product ID. Cursors are checked
# against it so a forged cursor can never be compared with a product's key.
SORT_KEY_LENGTHS: dict[CatalogSort, int] = {
    CatalogSort.NEWEST: 2,
    CatalogSort.PRICE_ASC: 3,
    CatalogSort.PRICE_DESC: 3,
    CatalogSort.DISCOUNT: 3,
    CatalogSort.RATING: 4,
    CatalogSort.BEST_SELLING: 3,
}


@dataclass(frozen=True)
class CatalogFilters:
    """Storefront filters. ``None`` means "do not filter on this"."""

    category_slug: str | None = None
    min_price: int | None = None
    max_price: int | None = None
    in_stock: bool | None = None
    on_sale: bool | None = None
    featured: bool | None = None
    search: str | None = None
    lang: Language = "fr"


# --- Search ---------------------------------------------------------------

# Arabic letters that shoppers type interchangeably. Hamza forms (أ إ آ ؤ ئ) are
# handled by NFKD below, which splits the hamza off as a combining mark.
_ARABIC_EQUIVALENTS = str.maketrans({"ى": "ي", "ة": "ه", "ٱ": "ا", "ـ": None})


def normalize_search_text(text: str) -> str:
    """Fold ``text`` for matching: case, accents, Arabic diacritics and letter variants.

    ``"Écouteurs"`` matches ``"ecouteurs"``; ``"سمّاعة"`` matches ``"سماعه"``.
    """
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    without_marks = "".join(c for c in decomposed if not unicodedata.combining(c))
    return " ".join(without_marks.translate(_ARABIC_EQUIVALENTS).split())


def _matches_search(product: Product, terms: list[str], lang: Language) -> bool:
    title = normalize_search_text(getattr(product.title, lang))
    return all(term in title for term in terms)


# --- Cursors --------------------------------------------------------------


def encode_cursor(sort: CatalogSort, key: SortKey) -> str:
    raw = json.dumps({"s": sort.value, "k": list(key)}, separators=(",", ":"))
    return base64.urlsafe_b64encode(raw.encode()).decode().rstrip("=")


def decode_cursor(cursor: str, sort: CatalogSort) -> SortKey:
    """Return the sort key stored in ``cursor``, or raise ``InvalidRequestError``."""
    try:
        padded = cursor + "=" * (-len(cursor) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded.encode()))
        key = data["k"]
        cursor_sort = data["s"]
    except (ValueError, KeyError, TypeError, binascii.Error) as exc:
        raise InvalidRequestError("Invalid cursor.") from exc

    if (
        cursor_sort != sort.value
        or not isinstance(key, list)
        or len(key) != SORT_KEY_LENGTHS[sort]
        or not all(
            isinstance(part, int | float) and not isinstance(part, bool) for part in key[:-1]
        )
        or not isinstance(key[-1], str)
    ):
        raise InvalidRequestError("Invalid cursor: it belongs to a different sort or query.")
    return tuple(key)


# --- Projections ------------------------------------------------------------

_PUBLIC_PRODUCT_FIELDS = frozenset(PublicProduct.model_fields)


def to_public(product: Product) -> PublicProduct:
    """Copy only the public fields; internal counters never reach the response."""
    return PublicProduct.model_validate(product.model_dump(include=_PUBLIC_PRODUCT_FIELDS))


class CatalogService:
    """Read-only storefront use cases. Only active products are ever returned."""

    def __init__(self, products: ProductRepository, categories: CategoryRepository) -> None:
        self._products = products
        self._categories = categories

    def list_products(
        self,
        filters: CatalogFilters,
        *,
        sort: CatalogSort = CatalogSort.NEWEST,
        limit: int = DEFAULT_PAGE_SIZE,
        cursor: str | None = None,
    ) -> Page[PublicProduct]:
        if not 1 <= limit <= MAX_PAGE_SIZE:
            raise InvalidRequestError(f"limit must be between 1 and {MAX_PAGE_SIZE}.")
        if (
            filters.min_price is not None
            and filters.max_price is not None
            and filters.min_price > filters.max_price
        ):
            raise InvalidRequestError("min_price cannot be greater than max_price.")
        after = decode_cursor(cursor, sort) if cursor else None

        matches = self._filter(self._products.list_active(), filters)
        sort_key = _SORT_KEYS[sort]
        matches.sort(key=sort_key)

        start = 0
        if after is not None:
            start = bisect.bisect_right([sort_key(p) for p in matches], after)
        page = matches[start : start + limit]
        has_more = start + limit < len(matches)

        return Page[PublicProduct](
            items=[to_public(p) for p in page],
            next_cursor=encode_cursor(sort, sort_key(page[-1])) if has_more and page else None,
        )

    def get_product_detail(self, slug: str, *, related_limit: int = RELATED_LIMIT) -> ProductDetail:
        active = self._products.list_active()
        product = next((p for p in active if p.slug == slug), None)
        if product is None:
            raise NotFoundError("Product not found.")

        # Same category first, then the rest of the catalog; best sellers first in each.
        def rank(candidate: Product) -> SortKey:
            other_category = 0 if candidate.category_id == product.category_id else 1
            return (other_category, *_SORT_KEYS[CatalogSort.BEST_SELLING](candidate))

        related = sorted((p for p in active if p.id != product.id), key=rank)[:related_limit]
        return ProductDetail.model_validate(
            {
                **to_public(product).model_dump(),
                "related": [to_public(p).model_dump() for p in related],
            }
        )

    def _filter(self, products: list[Product], filters: CatalogFilters) -> list[Product]:
        category_id: str | None = None
        if filters.category_slug is not None:
            category = self._categories.get_by_slug(filters.category_slug)
            if category is None:
                raise NotFoundError("Category not found.")
            category_id = category.id

        terms = normalize_search_text(filters.search).split() if filters.search else []

        def keep(p: Product) -> bool:
            # The repository already returns active products; checked again so a
            # repository change can never leak a hidden product.
            if not p.is_active:
                return False
            if category_id is not None and p.category_id != category_id:
                return False
            if filters.min_price is not None and p.price_after < filters.min_price:
                return False
            if filters.max_price is not None and p.price_after > filters.max_price:
                return False
            if filters.in_stock is not None and (p.stock > 0) != filters.in_stock:
                return False
            if filters.on_sale is not None and (p.price_after < p.price_before) != filters.on_sale:
                return False
            if filters.featured is not None and p.is_featured != filters.featured:
                return False
            return not terms or _matches_search(p, terms, filters.lang)

        return [p for p in products if keep(p)]
