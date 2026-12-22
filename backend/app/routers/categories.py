"""Catalog categories: public storefront reads and admin management."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status

from app.core.security import require_admin
from app.routers.deps import CategoryServiceDep, no_store, public_cache
from app.schemas import Category, CategoryCreate, CategoryUpdate

router = APIRouter(
    prefix="/categories",
    tags=["categories"],
    dependencies=[Depends(public_cache)],
)
admin_router = APIRouter(
    prefix="/admin/categories",
    tags=["admin: categories"],
    dependencies=[Depends(require_admin), Depends(no_store)],
)


@router.get("", response_model=list[Category], summary="List categories")
def list_categories(service: CategoryServiceDep) -> list[Category]:
    """All categories in ascending display `order`."""
    return service.list()


@router.get("/{slug}", response_model=Category, summary="Get a category by slug")
def get_category(slug: str, service: CategoryServiceDep) -> Category:
    return service.get_by_slug(slug)


@admin_router.get("", response_model=list[Category], summary="List categories (admin)")
def admin_list_categories(service: CategoryServiceDep) -> list[Category]:
    """Same as the public list, but never cached."""
    return service.list()


@admin_router.post(
    "",
    response_model=Category,
    status_code=status.HTTP_201_CREATED,
    summary="Create a category",
)
def admin_create_category(payload: CategoryCreate, service: CategoryServiceDep) -> Category:
    return service.create(payload)


@admin_router.get("/{category_id}", response_model=Category, summary="Get a category by ID")
def admin_get_category(category_id: str, service: CategoryServiceDep) -> Category:
    return service.get(category_id)


@admin_router.patch("/{category_id}", response_model=Category, summary="Update a category")
def admin_update_category(
    category_id: str, payload: CategoryUpdate, service: CategoryServiceDep
) -> Category:
    return service.update(category_id, payload)


@admin_router.delete(
    "/{category_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Delete a category",
)
def admin_delete_category(category_id: str, service: CategoryServiceDep) -> Response:
    """Delete an empty category. Returns 409 while any product still uses it."""
    service.delete(category_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
