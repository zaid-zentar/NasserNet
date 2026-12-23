from __future__ import annotations

from datetime import datetime
from typing import Annotated, Self

from pydantic import Field, model_validator

from app.schemas.common import (
    SLUG_PATTERN,
    ApiModel,
    DescriptionInput,
    HttpsUrl,
    LocalizedText,
    OptionalSlug,
    PartialUpdateModel,
    ProductVariant,
    TitleInput,
)
from app.utils.ids import DocumentId


class QuantityOffer(ApiModel):
    """ "Buy ``qty`` units for ``price``": the total price in integer MAD."""

    qty: int = Field(ge=2, le=10)
    price: int = Field(ge=1, le=1_000_000)


class PublicProduct(ApiModel):
    """The storefront view of a product: every field a shopper may see.

    Internal analytics counters live only on :class:`Product`. Public routes build
    this model explicitly (never by passing a ``Product`` through), so a field
    added to ``Product`` stays private until it is added here too.
    """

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
    quantity_offers: list[QuantityOffer] = Field(
        default_factory=list, description="Quantity prices, applied by the server at checkout."
    )
    bought_together: list[str] = Field(
        default_factory=list, description="IDs of products the admin pairs with this one."
    )
    is_active: bool
    is_featured: bool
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


class Product(PublicProduct):
    """Product document stored at ``products/{id}``. Prices are whole MAD.

    Adds the internal analytics counters to :class:`PublicProduct`.
    """

    views: int = Field(ge=0, description="Internal: product-view count.")
    clicks: int = Field(ge=0, description="Internal: product-click count.")
    rating_counts: dict[str, int] = Field(
        default_factory=dict,
        description='Internal: approved reviews per star, {"1": n, ..., "5": n}.',
    )
    deleted_at: datetime | None = Field(
        default=None,
        description="Internal: set when a product used by past orders is deleted (soft delete).",
    )


class ProductDetail(PublicProduct):
    """``GET /api/v1/products/{slug}``: the product plus products to show next to it."""

    related: list[PublicProduct] = Field(
        default_factory=list,
        description="Active products from the same category first, best sellers first.",
    )


MAX_IMAGES = 10
MAX_VARIANTS = 50
MAX_OFFERS = 3
MAX_PAIRED = 3
MAX_PRICE = 1_000_000
MAX_STOCK = 100_000

Price = Annotated[int, Field(ge=0, le=MAX_PRICE)]
Stock = Annotated[int, Field(ge=0, le=MAX_STOCK)]
Images = Annotated[list[HttpsUrl], Field(max_length=MAX_IMAGES)]
Variants = Annotated[list[ProductVariant], Field(max_length=MAX_VARIANTS)]
Offers = Annotated[list[QuantityOffer], Field(max_length=MAX_OFFERS)]
PairedIds = Annotated[list[DocumentId], Field(max_length=MAX_PAIRED)]


def _check_variants(variants: list[ProductVariant] | None) -> None:
    if not variants:
        return
    seen = {(v.size, v.color) for v in variants}
    if len(seen) != len(variants):
        raise ValueError("variants must not repeat the same size and color")
    if (None, None) in seen:
        raise ValueError("a variant needs a size or a color")


def _check_offers(offers: list[QuantityOffer] | None) -> None:
    if offers and len({o.qty for o in offers}) != len(offers):
        raise ValueError("quantityOffers must not repeat the same quantity")


class _ProductWrite(ApiModel):
    """Fields an admin writes. The backend sets ``id``, ``discountPercent``, the
    counters (``views``, ``clicks``, ``soldCount``, ``ratingAvg``, ``ratingCount``),
    ``deletedAt`` and the timestamps."""

    slug: OptionalSlug = Field(
        default=None,
        description="Leave empty to generate one from the French title (made unique).",
    )
    title: TitleInput
    description: DescriptionInput
    category_id: DocumentId
    images: Images = Field(default_factory=list, description="Ordered https image URLs.")
    price_before: Price
    price_after: Price
    stock: Stock
    variants: Variants = Field(default_factory=list)
    quantity_offers: Offers = Field(default_factory=list)
    bought_together: PairedIds = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_product(self) -> Self:
        if self.price_after > self.price_before:
            raise ValueError("priceAfter must be less than or equal to priceBefore")
        _check_variants(self.variants)
        _check_offers(self.quantity_offers)
        return self


class ProductCreate(_ProductWrite):
    """``POST /api/v1/admin/products``."""

    is_active: bool = True
    is_featured: bool = False


class ProductReplace(_ProductWrite):
    """``PUT /api/v1/admin/products/{id}``: the whole product. Omitting ``slug`` keeps it."""

    is_active: bool
    is_featured: bool


class ProductUpdate(PartialUpdateModel):
    """``PATCH /api/v1/admin/products/{id}``. Only the fields sent are changed.

    The price rule (``priceAfter <= priceBefore``) is checked against the merged
    product, so either price may be sent on its own.
    """

    slug: str | None = Field(default=None, min_length=1, max_length=80, pattern=SLUG_PATTERN)
    title: TitleInput | None = None
    description: DescriptionInput | None = None
    category_id: DocumentId | None = None
    images: Images | None = None
    price_before: Price | None = None
    price_after: Price | None = None
    stock: Stock | None = None
    variants: Variants | None = None
    quantity_offers: Offers | None = None
    bought_together: PairedIds | None = None
    is_active: bool | None = None
    is_featured: bool | None = None

    @model_validator(mode="after")
    def validate_variants(self) -> Self:
        _check_variants(self.variants)
        _check_offers(self.quantity_offers)
        return self


class ProductActiveUpdate(ApiModel):
    """``PATCH /api/v1/admin/products/{id}/active``."""

    is_active: bool


class ProductDeleted(ApiModel):
    """``DELETE /api/v1/admin/products/{id}`` result."""

    id: str
    soft_deleted: bool = Field(
        description=(
            "true: the product is in past orders, so it was hidden (isActive=false, "
            "deletedAt set) instead of removed."
        )
    )
