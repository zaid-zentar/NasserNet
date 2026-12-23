"""Product catalog: public storefront reads (``/api/v1/products``) and admin management.

Handlers are plain ``def`` so FastAPI runs the blocking Firestore calls in its
thread pool instead of on the event loop.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.core.security import require_admin
from app.routers.deps import CatalogServiceDep, ProductServiceDep, no_store, public_cache
from app.schemas import (
    Language,
    Page,
    Product,
    ProductActiveUpdate,
    ProductCreate,
    ProductDeleted,
    ProductDetail,
    ProductReplace,
    ProductUpdate,
    PublicProduct,
)
from app.services import CatalogFilters, CatalogSort
from app.services.catalog import DEFAULT_PAGE_SIZE, MAX_SEARCH_LENGTH
from app.services.catalog import MAX_PAGE_SIZE as CATALOG_MAX_PAGE_SIZE
from app.services.products import MAX_PAGE_SIZE

Limit = Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE, description="Page size.")]
Cursor = Annotated[str | None, Query(description="`nextCursor` from the previous page.")]
Price = Annotated[int | None, Query(ge=0, description="Price in integer MAD (priceAfter).")]

router = APIRouter(
    prefix="/products",
    tags=["products"],
    dependencies=[Depends(public_cache)],
)
admin_router = APIRouter(
    prefix="/admin/products",
    tags=["admin: products"],
    dependencies=[Depends(require_admin), Depends(no_store)],
)


@router.get("", response_model=Page[PublicProduct], summary="List active products")
def list_products(
    service: CatalogServiceDep,
    category: Annotated[str | None, Query(description="Category slug.")] = None,
    min_price: Price = None,
    max_price: Price = None,
    in_stock: Annotated[bool | None, Query(description="true: stock > 0.")] = None,
    on_sale: Annotated[bool | None, Query(description="true: priceAfter < priceBefore.")] = None,
    featured: bool | None = None,
    q: Annotated[
        str | None,
        Query(max_length=MAX_SEARCH_LENGTH, description="Words to find in the title."),
    ] = None,
    lang: Annotated[Language, Query(description="Language of the title to search.")] = "fr",
    sort: CatalogSort = CatalogSort.NEWEST,
    limit: Annotated[
        int, Query(ge=1, le=CATALOG_MAX_PAGE_SIZE, description="Page size.")
    ] = DEFAULT_PAGE_SIZE,
    cursor: Cursor = None,
) -> Page[PublicProduct]:
    """Active products with any combination of filters, one sort and a title search.

    Search ignores case, accents and Arabic diacritics, and every word must appear in
    the product title in `lang`. Pass `nextCursor` back as `cursor` with the same
    `sort` to get the next page; it is `null` on the last page.
    """
    filters = CatalogFilters(
        category_slug=category,
        min_price=min_price,
        max_price=max_price,
        in_stock=in_stock,
        on_sale=on_sale,
        featured=featured,
        search=q.strip() or None if q else None,
        lang=lang,
    )
    return service.list_products(filters, sort=sort, limit=limit, cursor=cursor)


@router.get(
    "/{slug}",
    response_model=ProductDetail,
    summary="Get an active product by slug, with related products",
)
def get_product(slug: str, service: CatalogServiceDep) -> ProductDetail:
    """Inactive and unknown products are both a 404."""
    return service.get_product_detail(slug)


@admin_router.get("", response_model=Page[Product], summary="List all products")
def admin_list_products(
    service: ProductServiceDep,
    is_active: Annotated[bool | None, Query(alias="isActive")] = None,
    category_id: Annotated[str | None, Query(alias="categoryId")] = None,
    limit: Limit = 20,
    cursor: Cursor = None,
) -> Page[Product]:
    """All products, including inactive ones, newest first."""
    return service.list_admin(
        is_active=is_active, category_id=category_id, limit=limit, cursor=cursor
    )


@admin_router.post(
    "",
    response_model=Product,
    status_code=status.HTTP_201_CREATED,
    summary="Create a product",
)
def admin_create_product(payload: ProductCreate, service: ProductServiceDep) -> Product:
    return service.create(payload)


@admin_router.get("/{product_id}", response_model=Product, summary="Get a product by ID")
def admin_get_product(product_id: str, service: ProductServiceDep) -> Product:
    return service.get(product_id)


@admin_router.put("/{product_id}", response_model=Product, summary="Replace a product")
def admin_replace_product(
    product_id: str, payload: ProductReplace, service: ProductServiceDep
) -> Product:
    """Send every editable field. Omitting `slug` keeps the current URL."""
    return service.replace(product_id, payload)


@admin_router.patch("/{product_id}", response_model=Product, summary="Update a product")
def admin_update_product(
    product_id: str, payload: ProductUpdate, service: ProductServiceDep
) -> Product:
    """Send only the fields to change."""
    return service.update(product_id, payload)


@admin_router.patch(
    "/{product_id}/active", response_model=Product, summary="Show or hide a product"
)
def admin_set_product_active(
    product_id: str, payload: ProductActiveUpdate, service: ProductServiceDep
) -> Product:
    return service.set_active(product_id, payload.is_active)


@admin_router.delete("/{product_id}", response_model=ProductDeleted, summary="Delete a product")
def admin_delete_product(product_id: str, service: ProductServiceDep) -> ProductDeleted:
    """Removes the product, or, when past orders contain it, hides it for good
    (`softDeleted: true`: `isActive=false`, `deletedAt` set). A deleted product can
    no longer be edited (409)."""
    return service.delete(product_id)
