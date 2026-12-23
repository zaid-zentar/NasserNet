"""FastAPI dependencies that build repositories and services per request.

Tests replace these with ``app.dependency_overrides`` to run without Firestore.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Annotated

from fastapi import BackgroundTasks, Depends, Response

from app.core.config import get_settings
from app.core.firebase import get_db
from app.repositories import (
    CategoryRepository,
    FirestoreCategoryRepository,
    FirestoreOrderRepository,
    FirestoreProductRepository,
    FirestoreReviewRepository,
    FirestoreSettingsRepository,
    OrderRepository,
    ProductRepository,
    ReviewRepository,
    SettingsRepository,
)
from app.repositories.analytics import AnalyticsRepository, FirestoreAnalyticsRepository
from app.repositories.blacklist import BlacklistRepository, FirestoreBlacklistRepository
from app.services import (
    CatalogService,
    CategoryService,
    Notifier,
    OrderService,
    ProductService,
    ReviewService,
    SettingsService,
    build_notifier,
)
from app.services.analytics import EventService
from app.services.blacklist import BlacklistService
from app.services.dashboard import DashboardService
from app.services.uploads import CloudinarySigner, build_signer

# Public storefront reads may be cached by the CDN for a minute, then served stale
# for up to five more while one request refreshes them in the background. Browsers
# always revalidate (max-age=0), so a shopper never keeps a stale page locally.
PUBLIC_CACHE_CONTROL = "public, max-age=0, s-maxage=60, stale-while-revalidate=300"


def public_cache(response: Response) -> None:
    """Router dependency: mark a successful public response as CDN-cacheable.

    Error responses are built separately by the exception handlers, so they never
    carry this header and are never cached.
    """
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL


def get_product_repository() -> ProductRepository:
    return FirestoreProductRepository(get_db())


def get_category_repository() -> CategoryRepository:
    return FirestoreCategoryRepository(get_db())


def no_store(response: Response) -> None:
    """Router dependency for admin data: never cache it anywhere (it holds PII)."""
    response.headers["Cache-Control"] = "no-store"


def get_order_repository() -> OrderRepository:
    return FirestoreOrderRepository(get_db())


def get_notifier() -> Notifier:
    return build_notifier(get_settings())


def send_notification(
    background_tasks: BackgroundTasks, send: Callable[..., None], *args: object
) -> None:
    """Run ``send`` after the response, or before it with ``NOTIFY_BEFORE_RESPONSE``.

    Notifiers log their failures and never raise, so an order is never affected; sending
    first only delays the answer, by five seconds at most.
    """
    if get_settings().notify_before_response:
        send(*args)
    else:
        background_tasks.add_task(send, *args)


def get_order_service(
    orders: Annotated[OrderRepository, Depends(get_order_repository)],
    settings: Annotated[SettingsRepository, Depends(get_settings_repository)],
) -> OrderService:
    return OrderService(orders, settings)


def get_review_repository() -> ReviewRepository:
    return FirestoreReviewRepository(get_db())


def get_review_service(
    reviews: Annotated[ReviewRepository, Depends(get_review_repository)],
    products: Annotated[ProductRepository, Depends(get_product_repository)],
) -> ReviewService:
    return ReviewService(reviews, products)


def get_analytics_repository() -> AnalyticsRepository:
    return FirestoreAnalyticsRepository(get_db())


def get_event_service(
    analytics: Annotated[AnalyticsRepository, Depends(get_analytics_repository)],
) -> EventService:
    return EventService(analytics)


def get_blacklist_repository() -> BlacklistRepository:
    return FirestoreBlacklistRepository(get_db())


def get_blacklist_service(
    entries: Annotated[BlacklistRepository, Depends(get_blacklist_repository)],
) -> BlacklistService:
    return BlacklistService(entries)


def get_dashboard_service(
    analytics: Annotated[AnalyticsRepository, Depends(get_analytics_repository)],
    products: Annotated[ProductRepository, Depends(get_product_repository)],
) -> DashboardService:
    return DashboardService(analytics, products)


def get_settings_repository() -> SettingsRepository:
    return FirestoreSettingsRepository(get_db())


def get_product_service(
    products: Annotated[ProductRepository, Depends(get_product_repository)],
    categories: Annotated[CategoryRepository, Depends(get_category_repository)],
    orders: Annotated[OrderRepository, Depends(get_order_repository)],
) -> ProductService:
    return ProductService(products, categories, orders)


def get_upload_signer() -> CloudinarySigner:
    """503 when the Cloudinary variables are not set."""
    return build_signer(get_settings())


def get_category_service(
    categories: Annotated[CategoryRepository, Depends(get_category_repository)],
    products: Annotated[ProductRepository, Depends(get_product_repository)],
) -> CategoryService:
    return CategoryService(categories, products)


def get_catalog_service(
    products: Annotated[ProductRepository, Depends(get_product_repository)],
    categories: Annotated[CategoryRepository, Depends(get_category_repository)],
) -> CatalogService:
    return CatalogService(products, categories)


def get_settings_service(
    settings: Annotated[SettingsRepository, Depends(get_settings_repository)],
) -> SettingsService:
    return SettingsService(settings)


ProductServiceDep = Annotated[ProductService, Depends(get_product_service)]
CategoryServiceDep = Annotated[CategoryService, Depends(get_category_service)]
CatalogServiceDep = Annotated[CatalogService, Depends(get_catalog_service)]
SettingsServiceDep = Annotated[SettingsService, Depends(get_settings_service)]
OrderServiceDep = Annotated[OrderService, Depends(get_order_service)]
NotifierDep = Annotated[Notifier, Depends(get_notifier)]
UploadSignerDep = Annotated[CloudinarySigner, Depends(get_upload_signer)]
ReviewServiceDep = Annotated[ReviewService, Depends(get_review_service)]
EventServiceDep = Annotated[EventService, Depends(get_event_service)]
DashboardServiceDep = Annotated[DashboardService, Depends(get_dashboard_service)]
BlacklistServiceDep = Annotated[BlacklistService, Depends(get_blacklist_service)]
