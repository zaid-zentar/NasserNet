from __future__ import annotations

from pydantic import Field

from app.schemas.common import SLUG_PATTERN, ApiModel, LocalizedText


class Category(ApiModel):
    """Catalog category stored at ``categories/{id}``."""

    id: str = Field(min_length=1, description="Firestore document ID.")
    slug: str = Field(min_length=1, pattern=SLUG_PATTERN, description="Unique URL slug.")
    name: LocalizedText
    image: str = Field(description="Cloudinary image URL.")
    order: int = Field(ge=0, description="Ascending storefront display order.")
