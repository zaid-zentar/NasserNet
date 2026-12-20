from __future__ import annotations

from datetime import datetime
from typing import Self

from pydantic import Field, model_validator

from app.schemas.common import (
    SLUG_PATTERN,
    ApiModel,
    LocalizedText,
    PartialUpdateModel,
    ProductVariant,
)


class Product(ApiModel):
    """Product document stored at ``products/{id}``. Prices are whole MAD."""

    id: str = Field(min_length=1, description="Firestore document ID.")
    slug: str = Field(min_length=1, pattern=SLUG_PATTERN, description="Unique URL slug.")
    title: LocalizedText
    description: LocalizedText
    category_id: str = Field(min_length=1, description="Reference to categories/{id}.")
    images: list[str] = Field(description="Ordered Cloudinary image URLs.")
    price_before: int = Field(ge=0, description="Original price in integer MAD.")
    price_after: int = Field(ge=0, description="Current selling price in integer MAD.")
    discount_percent: int = Field(
        ge=0,
        le=100,
        description="Computed by the backend from priceBefore and priceAfter.",
    )
    stock: int = Field(ge=0)
    variants: list[ProductVariant] = Field(
        default_factory=list,
        description="Optional size/color variants; empty when the product has none.",
    )
    is_active: bool
    is_featured: bool
    views: int = Field(ge=0)
    clicks: int = Field(ge=0)
    sold_count: int = Field(ge=0)
    rating_avg: float = Field(ge=0, le=5)
    rating_count: int = Field(ge=0)
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def validate_prices(self) -> Self:
        if self.price_after > self.price_before:
            raise ValueError("priceAfter must be less than or equal to priceBefore")
        return self


class ProductCreate(ApiModel):
    """Admin request body to create a product.

    ``id``, ``discountPercent``, the counters (``views``, ``clicks``, ``soldCount``,
    ``ratingAvg``, ``ratingCount``) and timestamps are set by the backend.
    """

    slug: str = Field(min_length=1, pattern=SLUG_PATTERN)
    title: LocalizedText
    description: LocalizedText
    category_id: str = Field(min_length=1)
    images: list[str] = Field(default_factory=list)
    price_before: int = Field(ge=0)
    price_after: int = Field(ge=0)
    stock: int = Field(ge=0)
    variants: list[ProductVariant] = Field(default_factory=list)
    is_active: bool = True
    is_featured: bool = False

    @model_validator(mode="after")
    def validate_prices(self) -> Self:
        if self.price_after > self.price_before:
            raise ValueError("priceAfter must be less than or equal to priceBefore")
        return self


class ProductUpdate(PartialUpdateModel):
    """Admin PATCH body for a product. Only the fields sent are changed.

    The price rule (``priceAfter <= priceBefore``) is checked against the merged
    product, so either price may be sent on its own.
    """

    slug: str | None = Field(default=None, min_length=1, pattern=SLUG_PATTERN)
    title: LocalizedText | None = None
    description: LocalizedText | None = None
    category_id: str | None = Field(default=None, min_length=1)
    images: list[str] | None = None
    price_before: int | None = Field(default=None, ge=0)
    price_after: int | None = Field(default=None, ge=0)
    stock: int | None = Field(default=None, ge=0)
    variants: list[ProductVariant] | None = None
    is_active: bool | None = None
    is_featured: bool | None = None
