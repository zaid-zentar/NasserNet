"""FastAPI dependencies that build repositories and services per request.

Tests replace these with ``app.dependency_overrides`` to run without Firestore.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends

from app.core.firebase import get_db
from app.repositories import (
    CategoryRepository,
    FirestoreCategoryRepository,
    FirestoreProductRepository,
    ProductRepository,
)
from app.services import CategoryService, ProductService


def get_product_repository() -> ProductRepository:
    return FirestoreProductRepository(get_db())


def get_category_repository() -> CategoryRepository:
    return FirestoreCategoryRepository(get_db())


def get_product_service(
    products: Annotated[ProductRepository, Depends(get_product_repository)],
    categories: Annotated[CategoryRepository, Depends(get_category_repository)],
) -> ProductService:
    return ProductService(products, categories)


def get_category_service(
    categories: Annotated[CategoryRepository, Depends(get_category_repository)],
    products: Annotated[ProductRepository, Depends(get_product_repository)],
) -> CategoryService:
    return CategoryService(categories, products)


ProductServiceDep = Annotated[ProductService, Depends(get_product_service)]
CategoryServiceDep = Annotated[CategoryService, Depends(get_category_service)]
