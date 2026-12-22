from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import ConfigDict, Field

from app.schemas.common import ApiModel
from app.utils.sanitize import CleanMultilineStr, CleanStr

ReviewStatus = Literal["pending", "approved", "rejected"]
ModerationStatus = Literal["approved", "rejected"]

MAX_AUTHOR_LENGTH = 60
MAX_COMMENT_LENGTH = 1000

# Message keys the storefront translates (ar/fr/en); never a sentence.
REVIEW_PENDING_MESSAGE_KEY = "reviews.submitted.pending"


class Review(ApiModel):
    """Product review stored at ``reviews/{id}``; only approved reviews are public."""

    id: str = Field(min_length=1, description="Firestore document ID.")
    product_id: str = Field(min_length=1, description="Reference to products/{id}.")
    author_name: CleanStr = Field(min_length=1, description="HTML stripped, trimmed.")
    rating: int = Field(ge=1, le=5)
    comment: CleanMultilineStr = Field(default="", description="HTML stripped, trimmed.")
    status: ReviewStatus = "pending"
    created_at: datetime


class ReviewCreate(ApiModel):
    """``POST /api/v1/products/{id}/reviews`` body.

    Unknown fields (photos, a phone number, ...) are ignored rather than rejected.
    """

    model_config = ConfigDict(extra="ignore")

    author_name: CleanStr = Field(min_length=2, max_length=MAX_AUTHOR_LENGTH)
    rating: int = Field(ge=1, le=5, strict=True)
    comment: CleanMultilineStr = Field(default="", max_length=MAX_COMMENT_LENGTH)
    website: str = Field(
        default="",
        description="Honeypot: hidden from people, so it must stay empty. Bots fill it in.",
    )


class ReviewSubmitted(ApiModel):
    """``POST /api/v1/products/{id}/reviews`` response."""

    status: Literal["pending"] = "pending"
    message_key: str = Field(
        default=REVIEW_PENDING_MESSAGE_KEY,
        description="Translation key for the confirmation shown to the shopper.",
    )


class PublicReview(ApiModel):
    """An approved review as the storefront shows it."""

    id: str
    author_name: str
    rating: int = Field(ge=1, le=5)
    comment: str
    created_at: datetime


class RatingSummary(ApiModel):
    average: float = Field(ge=0, le=5, description="0 when there are no approved reviews.")
    count: int = Field(ge=0)
    distribution: dict[str, int] = Field(
        description='Approved reviews per star, always all five keys: {"1": 0, ..., "5": 3}.'
    )


class ProductReviews(ApiModel):
    """``GET /api/v1/products/{id}/reviews``: one page of approved reviews, newest first."""

    items: list[PublicReview]
    next_cursor: str | None = None
    summary: RatingSummary


class ReviewModeration(ApiModel):
    """``PATCH /api/v1/admin/reviews/{id}``."""

    status: ModerationStatus
