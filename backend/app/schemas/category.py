from __future__ import annotations

from pydantic import Field

from app.schemas.common import (
    SLUG_PATTERN,
    ApiModel,
    HttpsUrl,
    LocalizedText,
    NameInput,
    OptionalSlug,
    PartialUpdateModel,
)


class Category(ApiModel):
    """Catalog category stored at ``categories/{id}``."""

    id: str = Field(min_length=1, description="Firestore document ID.")
    slug: str = Field(min_length=1, pattern=SLUG_PATTERN, description="Unique URL slug.")
    name: LocalizedText
    image: str = Field(description="Cloudinary image URL.")
    order: int = Field(ge=0, description="Ascending storefront display order.")


class CategoryCreate(ApiModel):
    """``POST /api/v1/admin/categories``. ``id`` is assigned by Firestore."""

    slug: OptionalSlug = Field(
        default=None, description="Leave empty to generate one from the French name."
    )
    name: NameInput
    image: HttpsUrl
    order: int = Field(ge=0, le=10_000)


class CategoryUpdate(PartialUpdateModel):
    """``PATCH /api/v1/admin/categories/{id}``. Only the fields sent are changed."""

    slug: str | None = Field(default=None, min_length=1, max_length=80, pattern=SLUG_PATTERN)
    name: NameInput | None = None
    image: HttpsUrl | None = None
    order: int | None = Field(default=None, ge=0, le=10_000)
