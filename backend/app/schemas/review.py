from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field

from app.schemas.common import ApiModel
from app.utils.sanitize import CleanMultilineStr, CleanStr

ReviewStatus = Literal["pending", "approved", "rejected"]


class Review(ApiModel):
    """Product review stored at ``reviews/{id}``; only approved reviews are public."""

    id: str = Field(min_length=1, description="Firestore document ID.")
    product_id: str = Field(min_length=1, description="Reference to products/{id}.")
    author_name: CleanStr = Field(min_length=1, description="HTML stripped, trimmed.")
    rating: int = Field(ge=1, le=5)
    comment: CleanMultilineStr = Field(default="", description="HTML stripped, trimmed.")
    status: ReviewStatus = "pending"
    created_at: datetime
