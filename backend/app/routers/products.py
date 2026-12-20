"""Product catalog: public storefront reads and admin management.

Handlers are plain ``def`` so FastAPI runs the blocking Firestore calls in its
thread pool instead of on the event loop.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.core.security import require_admin
from app.repositories import ProductSort
from app.routers.deps import ProductServiceDep
from app.schemas import Page, Product, ProductCreate, ProductUpdate
from app.services.products import MAX_PAGE_SIZE

Limit = Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE, description="Page size.")]
Cursor = Annotated[str | None, Query(description="`nextCursor` from the previous page.")]

router = APIRouter(prefix="/products", tags=["products"])
admin_router = APIRouter(
    prefix="/admin/products",
    tags=["admin: products"],
    dependencies=[Depends(require_admin)],
)


@router.get("", response_model=Page[Product], summary="List active products")
def list_products(
    service: ProductServiceDep,
    category: Annotated[str | None, Query(description="Category slug.")] = None,
    featured: Annotated[bool | None, Query(description="Only featured products.")] = None,
    sort: ProductSort = ProductSort.NEWEST,
    limit: Limit = 20,
    cursor: Cursor = None,
) -> Page[Product]:
    """Active products, newest first by default.

    Supported combinations (each backed by a Firestore index): any sort with no
    filter; `category` with `newest`, `price_asc` or `price_desc`; `featured` with
    `newest`. Other combinations return 400.
    """
    return service.list_public(
        category_slug=category, featured=featured, sort=sort, limit=limit, cursor=cursor
    )


@router.get("/{slug}", response_model=Product, summary="Get an active product by slug")
def get_product(slug: str, service: ProductServiceDep) -> Product:
    return service.get_public_by_slug(slug)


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


@admin_router.patch("/{product_id}", response_model=Product, summary="Update a product")
def admin_update_product(
    product_id: str, payload: ProductUpdate, service: ProductServiceDep
) -> Product:
    return service.update(product_id, payload)


@admin_router.delete(
    "/{product_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Delete a product",
)
def admin_delete_product(product_id: str, service: ProductServiceDep) -> Response:
    """Permanently delete a product. To hide it instead, PATCH `isActive` to false."""
    service.delete(product_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
