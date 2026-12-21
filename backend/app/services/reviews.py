"""Product reviews: public submission and listing, admin moderation.

Each product keeps ``ratingCounts`` (approved reviews per star). Every change in
whether a review is approved adjusts that map and recomputes ``ratingAvg`` and
``ratingCount`` from it, in the same Firestore transaction as the review change.
The average is always derived from the counts, so it cannot drift.
"""

from __future__ import annotations

import itertools
from collections.abc import Callable, Iterator
from datetime import UTC, datetime
from typing import Any

from app.repositories import InvalidCursorError, ProductRepository
from app.repositories.reviews import ReviewRepository, ReviewTransaction
from app.schemas import (
    ModerationStatus,
    Page,
    Product,
    ProductReviews,
    PublicReview,
    RatingSummary,
    Review,
    ReviewCreate,
    ReviewStatus,
)
from app.services.errors import InvalidRequestError, NotFoundError
from app.services.orders import SpamRejectedError

DEFAULT_PAGE_SIZE = 10
MAX_PAGE_SIZE = 50
STARS = ("1", "2", "3", "4", "5")


def _utcnow() -> datetime:
    return datetime.now(UTC)


def normalized_counts(counts: dict[str, int] | None) -> dict[str, int]:
    """All five star keys, never negative (older products may lack the map)."""
    counts = counts or {}
    return {star: max(0, int(counts.get(star, 0))) for star in STARS}


def rating_fields(counts: dict[str, int]) -> dict[str, Any]:
    """The product fields derived from the per-star counts."""
    counts = normalized_counts(counts)
    total = sum(counts.values())
    weighted = sum(int(star) * n for star, n in counts.items())
    return {
        "ratingCounts": counts,
        "ratingCount": total,
        "ratingAvg": round(weighted / total, 2) if total else 0.0,
    }


def summary_of(product: Product) -> RatingSummary:
    fields = rating_fields(product.rating_counts)
    return RatingSummary(
        average=fields["ratingAvg"],
        count=fields["ratingCount"],
        distribution=fields["ratingCounts"],
    )


def _to_public(review: Review) -> PublicReview:
    return PublicReview(
        id=review.id,
        author_name=review.author_name,
        rating=review.rating,
        comment=review.comment,
        created_at=review.created_at,
    )


class ReviewService:
    def __init__(
        self,
        reviews: ReviewRepository,
        products: ProductRepository,
        *,
        clock: Callable[[], datetime] = _utcnow,
    ) -> None:
        self._reviews = reviews
        self._products = products
        self._clock = clock

    # --- Storefront ---------------------------------------------------------------

    def submit(self, product_id: str, payload: ReviewCreate) -> tuple[Review, Product]:
        """Save a ``pending`` review. Returns the product too, for the notification."""
        if payload.website.strip():
            raise SpamRejectedError("Review rejected.")
        product = self._public_product(product_id)
        review = self._reviews.create(
            {
                "productId": product.id,
                "authorName": payload.author_name,
                "rating": payload.rating,
                "comment": payload.comment,
                "status": "pending",
                "createdAt": self._clock(),
            }
        )
        return review, product

    def list_public(
        self, product_id: str, *, limit: int = DEFAULT_PAGE_SIZE, cursor: str | None = None
    ) -> ProductReviews:
        """Approved reviews only, newest first, with the product's rating summary."""
        product = self._public_product(product_id)
        page = self._page(
            self._reviews.iter_approved_for_product(product.id, after_id=cursor), limit
        )
        return ProductReviews(
            items=[_to_public(r) for r in page.items],
            next_cursor=page.next_cursor,
            summary=summary_of(product),
        )

    # --- Admin --------------------------------------------------------------------

    def list_admin(
        self,
        status: ReviewStatus | None,
        *,
        limit: int = DEFAULT_PAGE_SIZE,
        cursor: str | None = None,
    ) -> Page[Review]:
        return self._page(self._reviews.iter_by_status(status, after_id=cursor), limit)

    def moderate(self, review_id: str, status: ModerationStatus) -> Review:
        """Approve or reject. The product's rating changes only when the review
        enters or leaves the approved state."""

        def work(tx: ReviewTransaction) -> Review:
            review = self._load(tx, review_id)
            delta = int(status == "approved") - int(review.status == "approved")
            product = tx.get_product(review.product_id) if delta else None
            if review.status == status:
                return review
            if product is not None:
                tx.update_product(product.id, self._adjusted(product, review.rating, delta))
            tx.update_review(review_id, {"status": status})
            return review.model_copy(update={"status": status})

        return self._reviews.run_transaction(work)

    def delete(self, review_id: str) -> None:
        """Delete permanently; an approved review is taken out of the rating first."""

        def work(tx: ReviewTransaction) -> None:
            review = self._load(tx, review_id)
            product = tx.get_product(review.product_id) if review.status == "approved" else None
            if product is not None:
                tx.update_product(product.id, self._adjusted(product, review.rating, -1))
            tx.delete_review(review_id)

        self._reviews.run_transaction(work)

    # --- Helpers ------------------------------------------------------------------

    def _adjusted(self, product: Product, rating: int, delta: int) -> dict[str, Any]:
        counts = normalized_counts(product.rating_counts)
        counts[str(rating)] = max(0, counts[str(rating)] + delta)
        return {**rating_fields(counts), "updatedAt": self._clock()}

    @staticmethod
    def _load(tx: ReviewTransaction, review_id: str) -> Review:
        review = tx.get_review(review_id)
        if review is None:
            raise NotFoundError("Review not found.")
        return review

    def _public_product(self, product_id: str) -> Product:
        product = self._products.get(product_id)
        if product is None or not product.is_active or product.deleted_at is not None:
            raise NotFoundError("Product not found.")
        return product

    @staticmethod
    def _page(reviews: Iterator[Review], limit: int) -> Page[Review]:
        if not 1 <= limit <= MAX_PAGE_SIZE:
            raise InvalidRequestError(f"limit must be between 1 and {MAX_PAGE_SIZE}.")
        try:
            matches = list(itertools.islice(reviews, limit + 1))
        except InvalidCursorError as exc:
            raise InvalidRequestError("Invalid cursor.") from exc
        items = matches[:limit]
        return Page[Review](items=items, next_cursor=items[-1].id if len(matches) > limit else None)
