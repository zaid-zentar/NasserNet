from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field

from app.schemas.common import ApiModel

ReviewStatus = Literal["pending", "approved", "rejected"]


class Review(ApiModel):
    """Product review stored at ``reviews/{id}``; only approved reviews are public."""

    id: str = Field(min_length=1, description="Firestore document ID.")
    product_id: str = Field(min_length=1, description="Reference to products/{id}.")
    author_name: str = Field(min_length=1)
    rating: int = Field(ge=1, le=5)
    comment: str = ""
    status: ReviewStatus = "pending"
    created_at: datetime
