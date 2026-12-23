"""Product reviews: public submission and listing, admin moderation."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response, status

from app.core.rate_limit import review_submit_limit
from app.core.security import require_admin
from app.routers.deps import (
    NotifierDep,
    ReviewServiceDep,
    no_store,
    public_cache,
    send_notification,
)
from app.schemas import (
    Page,
    ProductReviews,
    Review,
    ReviewCreate,
    ReviewModeration,
    ReviewStatus,
    ReviewSubmitted,
)
from app.services.reviews import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE

router = APIRouter(tags=["reviews"])
admin_router = APIRouter(
    prefix="/admin/reviews",
    tags=["admin: reviews"],
    dependencies=[Depends(require_admin), Depends(no_store)],
)

Limit = Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE, description="Page size.")]
Cursor = Annotated[str | None, Query(description="`nextCursor` of the previous page.")]


@router.get(
    "/products/{product_id}/reviews",
    response_model=ProductReviews,
    summary="Approved reviews of a product",
    dependencies=[Depends(public_cache)],
)
def list_product_reviews(
    product_id: str,
    service: ReviewServiceDep,
    limit: Limit = DEFAULT_PAGE_SIZE,
    cursor: Cursor = None,
) -> ProductReviews:
    """Newest first, with the average and the number of reviews per star.
    Pending and rejected reviews never appear here."""
    return service.list_public(product_id, limit=limit, cursor=cursor)


@router.post(
    "/products/{product_id}/reviews",
    response_model=ReviewSubmitted,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a review",
    responses={429: {"description": "More than 3 reviews from this IP in an hour."}},
)
@review_submit_limit
def submit_review(
    request: Request,
    product_id: str,
    payload: ReviewCreate,
    background_tasks: BackgroundTasks,
    service: ReviewServiceDep,
    notifier: NotifierDep,
) -> ReviewSubmitted:
    """The review waits for moderation. `messageKey` is a translation key for the
    confirmation, e.g. `reviews.submitted.pending`."""
    review, product = service.submit(product_id, payload)
    send_notification(background_tasks, notifier.notify_new_review, review, product.title.fr)
    return ReviewSubmitted()


@admin_router.get("", response_model=Page[Review], summary="List reviews")
def admin_list_reviews(
    service: ReviewServiceDep,
    status_filter: Annotated[
        ReviewStatus | None, Query(alias="status", description="pending, approved or rejected.")
    ] = None,
    limit: Limit = DEFAULT_PAGE_SIZE,
    cursor: Cursor = None,
) -> Page[Review]:
    """Newest first."""
    return service.list_admin(status_filter, limit=limit, cursor=cursor)


@admin_router.patch("/{review_id}", response_model=Review, summary="Approve or reject a review")
def admin_moderate_review(
    review_id: str, payload: ReviewModeration, service: ReviewServiceDep
) -> Review:
    """Recomputes the product's ratingAvg and ratingCount when needed."""
    return service.moderate(review_id, payload.status)


@admin_router.delete(
    "/{review_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Delete a review",
)
def admin_delete_review(review_id: str, service: ReviewServiceDep) -> Response:
    service.delete(review_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
