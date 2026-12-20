from __future__ import annotations

from pydantic import Field

from app.schemas.common import SLUG_PATTERN, ApiModel, LocalizedText, PartialUpdateModel


class Category(ApiModel):
    """Catalog category stored at ``categories/{id}``."""

    id: str = Field(min_length=1, description="Firestore document ID.")
    slug: str = Field(min_length=1, pattern=SLUG_PATTERN, description="Unique URL slug.")
    name: LocalizedText
    image: str = Field(description="Cloudinary image URL.")
    order: int = Field(ge=0, description="Ascending storefront display order.")


class CategoryCreate(ApiModel):
    """Admin request body to create a category. ``id`` is assigned by Firestore."""

    slug: str = Field(min_length=1, pattern=SLUG_PATTERN)
    name: LocalizedText
    image: str
    order: int = Field(ge=0)


class CategoryUpdate(PartialUpdateModel):
    """Admin PATCH body for a category. Only the fields sent are changed."""

    slug: str | None = Field(default=None, min_length=1, pattern=SLUG_PATTERN)
    name: LocalizedText | None = None
    image: str | None = None
    order: int | None = Field(default=None, ge=0)
