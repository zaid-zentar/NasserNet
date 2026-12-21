from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

from app.schemas import Product, PublicProduct
from app.services import (
    CatalogFilters,
    CatalogService,
    CatalogSort,
    InvalidRequestError,
    NotFoundError,
)
from app.services.catalog import (
    _SORT_KEYS,
    SORT_KEY_LENGTHS,
    decode_cursor,
    encode_cursor,
    normalize_search_text,
)
from tests.fakes import (
    BASE_TIME,
    FakeCategoryRepository,
    FakeProductRepository,
    category_data,
    product_data,
)

ALL = CatalogFilters()


def _title(en: str, fr: str = "", ar: str = "") -> dict[str, str]:
    return {"en": en, "fr": fr or en, "ar": ar or en}


@pytest.fixture
def categories() -> FakeCategoryRepository:
    repo = FakeCategoryRepository()
    repo.create(category_data())  # cat_1 electronics
    repo.create(category_data(slug="fashion", order=2))  # cat_2
    return repo


@pytest.fixture
def products() -> FakeProductRepository:
    return FakeProductRepository()


@pytest.fixture
def service(products: FakeProductRepository, categories: FakeCategoryRepository) -> CatalogService:
    return CatalogService(products, categories)


def _add(products: FakeProductRepository, doc_id: str, **fields: Any) -> None:
    products.docs[doc_id] = product_data(slug=doc_id.replace("_", "-"), **fields)


def _ids(page: Any) -> list[str]:
    return [p.id for p in page.items]


# --- Filters ----------------------------------------------------------------


def test_only_active_products_are_listed(
    service: CatalogService, products: FakeProductRepository
) -> None:
    _add(products, "on")
    _add(products, "off", isActive=False)

    assert _ids(service.list_products(ALL)) == ["on"]


@pytest.mark.parametrize(
    ("filters", "expected"),
    [
        (CatalogFilters(category_slug="fashion"), {"shirt", "dress"}),
        (CatalogFilters(min_price=100), {"phone", "dress"}),
        (CatalogFilters(max_price=100), {"shirt", "cable"}),
        (CatalogFilters(min_price=50, max_price=100), {"shirt"}),
        (CatalogFilters(in_stock=True), {"phone", "shirt", "dress"}),
        (CatalogFilters(in_stock=False), {"cable"}),
        (CatalogFilters(on_sale=True), {"phone", "dress"}),
        (CatalogFilters(on_sale=False), {"shirt", "cable"}),
        (CatalogFilters(featured=True), {"dress"}),
        (CatalogFilters(category_slug="fashion", on_sale=True, in_stock=True), {"dress"}),
    ],
)
def test_filters_combine(
    service: CatalogService,
    products: FakeProductRepository,
    filters: CatalogFilters,
    expected: set[str],
) -> None:
    _add(products, "phone", categoryId="cat_1", priceBefore=300, priceAfter=250, stock=3)
    _add(products, "cable", categoryId="cat_1", priceBefore=20, priceAfter=20, stock=0)
    _add(products, "shirt", categoryId="cat_2", priceBefore=80, priceAfter=80, stock=9)
    _add(
        products,
        "dress",
        categoryId="cat_2",
        priceBefore=400,
        priceAfter=300,
        stock=1,
        isFeatured=True,
    )

    assert set(_ids(service.list_products(filters))) == expected


def test_unknown_category_is_404(service: CatalogService) -> None:
    with pytest.raises(NotFoundError, match="Category"):
        service.list_products(CatalogFilters(category_slug="missing"))


def test_min_price_above_max_price_is_rejected(service: CatalogService) -> None:
    with pytest.raises(InvalidRequestError, match="min_price"):
        service.list_products(CatalogFilters(min_price=200, max_price=100))


# --- Search -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "normalized"),
    [
        ("  Écouteurs   SANS fil ", "ecouteurs sans fil"),
        ("Crème", "creme"),
        ("سمَّاعات", "سماعات"),  # harakat removed
        ("أحذية إسبانية", "احذيه اسبانيه"),  # hamza forms, taa marbuta
        ("مـــرحبا", "مرحبا"),  # tatweel
        ("مستشفى", "مستشفي"),  # alef maksura
    ],
)
def test_normalize_search_text(raw: str, normalized: str) -> None:
    assert normalize_search_text(raw) == normalized


@pytest.mark.parametrize(
    ("lang", "search", "expected"),
    [
        ("en", "earbuds", ["buds"]),
        ("en", "PRO wireless", ["buds"]),  # every word, any order, any case
        ("en", "pro earbuds max", []),  # "max" missing
        ("fr", "ecouteurs", ["buds"]),  # accents ignored
        ("fr", "wireless", []),  # only the title in the requested language
        ("ar", "سماعه", ["buds"]),  # ة typed as ه, harakat in the title
        ("en", "watch", ["watch"]),
    ],
)
def test_search_matches_the_title_in_the_requested_language(
    service: CatalogService,
    products: FakeProductRepository,
    lang: Any,
    search: str,
    expected: list[str],
) -> None:
    _add(
        products,
        "buds",
        title=_title("Wireless Earbuds Pro", fr="Écouteurs sans fil Pro", ar="سمّاعة لاسلكية"),
    )
    _add(products, "watch", title=_title("Smart Watch", fr="Montre", ar="ساعة"))

    page = service.list_products(CatalogFilters(search=search, lang=lang))

    assert _ids(page) == expected


# --- Sorting ------------------------------------------------------------------


@pytest.fixture
def sortable(products: FakeProductRepository) -> None:
    day = timedelta(days=1)
    _add(
        products,
        "a",
        createdAt=BASE_TIME,
        priceBefore=100,
        priceAfter=50,
        discountPercent=50,
        soldCount=5,
        ratingAvg=4.0,
        ratingCount=10,
    )
    _add(
        products,
        "b",
        createdAt=BASE_TIME + day,
        priceBefore=300,
        priceAfter=300,
        discountPercent=0,
        soldCount=50,
        ratingAvg=4.8,
        ratingCount=2,
    )
    _add(
        products,
        "c",
        createdAt=BASE_TIME + 2 * day,
        priceBefore=200,
        priceAfter=150,
        discountPercent=25,
        soldCount=5,
        ratingAvg=4.0,
        ratingCount=30,
    )


@pytest.mark.parametrize(
    ("sort", "expected"),
    [
        (CatalogSort.NEWEST, ["c", "b", "a"]),
        (CatalogSort.PRICE_ASC, ["a", "c", "b"]),
        (CatalogSort.PRICE_DESC, ["b", "c", "a"]),
        (CatalogSort.DISCOUNT, ["a", "c", "b"]),
        (CatalogSort.RATING, ["b", "c", "a"]),  # ties on ratingAvg: more reviews first
        (CatalogSort.BEST_SELLING, ["b", "c", "a"]),  # ties on soldCount: newest first
    ],
)
def test_sorts(
    service: CatalogService, sortable: None, sort: CatalogSort, expected: list[str]
) -> None:
    assert _ids(service.list_products(ALL, sort=sort)) == expected


# --- Pagination ---------------------------------------------------------------


@pytest.mark.parametrize("sort", list(CatalogSort))
def test_cursor_pages_cover_every_product_once(
    service: CatalogService, products: FakeProductRepository, sort: CatalogSort
) -> None:
    for i in range(7):
        # Many ties, so the ID tiebreaker is what keeps pages apart.
        _add(
            products,
            f"p_{i}",
            createdAt=BASE_TIME + timedelta(hours=i % 2),
            priceBefore=100,
            priceAfter=100 - (i % 3) * 10,
            discountPercent=(i % 3) * 10,
            soldCount=i % 2,
            ratingAvg=float(i % 2),
            ratingCount=i % 2,
        )
    expected = _ids(service.list_products(ALL, sort=sort, limit=100))

    seen: list[str] = []
    cursor: str | None = None
    for _ in range(10):
        page = service.list_products(ALL, sort=sort, limit=3, cursor=cursor)
        seen += _ids(page)
        cursor = page.next_cursor
        if cursor is None:
            break

    assert seen == expected
    assert len(seen) == 7


def test_last_page_has_no_cursor(service: CatalogService, products: FakeProductRepository) -> None:
    _add(products, "one")
    _add(products, "two")

    assert service.list_products(ALL, limit=2).next_cursor is None
    assert service.list_products(ALL, limit=1).next_cursor is not None


def test_cursor_survives_catalog_changes(
    service: CatalogService, products: FakeProductRepository
) -> None:
    for i in range(4):
        _add(products, f"p_{i}", createdAt=BASE_TIME + timedelta(days=i))
    first = service.list_products(ALL, limit=2)
    assert _ids(first) == ["p_3", "p_2"]

    # A product added at the top and the last one on page one removed:
    _add(products, "p_new", createdAt=BASE_TIME + timedelta(days=9))
    del products.docs["p_2"]

    second = service.list_products(ALL, limit=2, cursor=first.next_cursor)
    assert _ids(second) == ["p_1", "p_0"]


def test_filters_apply_with_cursor(
    service: CatalogService, products: FakeProductRepository
) -> None:
    for i in range(6):
        _add(products, f"p_{i}", createdAt=BASE_TIME + timedelta(days=i), stock=i % 2)
    page = service.list_products(CatalogFilters(in_stock=True), limit=2)
    rest = service.list_products(CatalogFilters(in_stock=True), limit=2, cursor=page.next_cursor)

    assert _ids(page) + _ids(rest) == ["p_5", "p_3", "p_1"]


@pytest.mark.parametrize(
    "cursor",
    [
        "not base64 !!",
        "e30",  # "{}"
        encode_cursor(CatalogSort.PRICE_ASC, (100, -1.0, "p")),  # another sort
        encode_cursor(CatalogSort.NEWEST, (-1.0,)),  # wrong length
        encode_cursor(CatalogSort.NEWEST, ("x", "p")),  # wrong types
        encode_cursor(CatalogSort.NEWEST, (True, "p")),
    ],
)
def test_invalid_cursor_is_rejected(service: CatalogService, cursor: str) -> None:
    with pytest.raises(InvalidRequestError, match="Invalid cursor"):
        service.list_products(ALL, sort=CatalogSort.NEWEST, cursor=cursor)


def test_cursor_round_trips() -> None:
    key = (-1765000000.123456, "prod_1")

    assert decode_cursor(encode_cursor(CatalogSort.NEWEST, key), CatalogSort.NEWEST) == key


def test_sort_key_lengths_match_the_sort_keys() -> None:
    product = Product.model_validate({**product_data(), "id": "p"})

    for sort, key in _SORT_KEYS.items():
        assert len(key(product)) == SORT_KEY_LENGTHS[sort], sort


@pytest.mark.parametrize("limit", [0, 101])
def test_limit_bounds(service: CatalogService, limit: int) -> None:
    with pytest.raises(InvalidRequestError, match="limit"):
        service.list_products(ALL, limit=limit)


# --- Public fields ------------------------------------------------------------


def test_listed_products_hide_internal_counters(
    service: CatalogService, products: FakeProductRepository
) -> None:
    _add(products, "p", views=999, clicks=77)

    item = service.list_products(ALL).items[0]

    assert type(item) is PublicProduct
    dumped = item.model_dump()
    assert "views" not in dumped
    assert "clicks" not in dumped
    assert dumped["soldCount"] == 0


# --- Detail and related -------------------------------------------------------


def test_detail_returns_active_product_with_related(
    service: CatalogService, products: FakeProductRepository
) -> None:
    _add(products, "main", categoryId="cat_1", views=5)
    _add(products, "same_low", categoryId="cat_1", soldCount=1)
    _add(products, "same_high", categoryId="cat_1", soldCount=9)
    _add(products, "other_top", categoryId="cat_2", soldCount=500)
    _add(products, "same_hidden", categoryId="cat_1", isActive=False, soldCount=999)

    detail = service.get_product_detail("main")

    assert detail.id == "main"
    # Same category first (best sellers first), then the rest; never itself or hidden ones.
    assert [p.id for p in detail.related] == ["same_high", "same_low", "other_top"]
    dumped = detail.model_dump()
    assert "views" not in dumped
    assert all("views" not in p for p in dumped["related"])


def test_detail_related_is_capped(service: CatalogService, products: FakeProductRepository) -> None:
    for i in range(12):
        _add(products, f"p_{i}")

    assert len(service.get_product_detail("p-0").related) == 8
    assert len(service.get_product_detail("p-0", related_limit=3).related) == 3


@pytest.mark.parametrize("slug", ["hidden", "missing"])
def test_detail_of_inactive_or_unknown_product_is_404(
    service: CatalogService, products: FakeProductRepository, slug: str
) -> None:
    _add(products, "hidden", isActive=False)

    with pytest.raises(NotFoundError, match="Product"):
        service.get_product_detail(slug)
