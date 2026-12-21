from __future__ import annotations

from datetime import datetime
from typing import Literal, Self

from pydantic import Field, model_validator

from app.schemas.common import ApiModel, Language, LocalizedText, ProductVariant
from app.utils.sanitize import CleanMultilineStr, CleanStr

PaymentMethod = Literal["cod"]
OrderStatus = Literal[
    "new",
    "confirmed",
    "shipped",
    "delivered",
    "cancelled",
    "no_answer",
]

PUBLIC_CODE_PATTERN = r"^NN-\d{4}-\d{6}$"


class OrderItem(ApiModel):
    """Immutable snapshot of one ordered product line."""

    product_id: str = Field(min_length=1)
    title: LocalizedText = Field(description="Product title snapshot at order time.")
    price: int = Field(ge=0, description="Unit price snapshot in integer MAD.")
    qty: int = Field(ge=1)
    variant: ProductVariant | None = Field(
        default=None,
        description="Selected size/color snapshot, or null when no variant was chosen.",
    )


class Customer(ApiModel):
    """Delivery details captured with the order.

    Every field is shopper-typed, so HTML is stripped and whitespace trimmed before
    the length checks run (``"<b></b>"`` is rejected as empty).
    """

    full_name: CleanStr = Field(min_length=1)
    phone: CleanStr = Field(min_length=1)
    city: CleanStr = Field(min_length=1)
    address: CleanStr = Field(min_length=1)
    notes: CleanMultilineStr = ""


class Order(ApiModel):
    """Cash-on-delivery order stored at ``orders/{id}``. All amounts are integer MAD."""

    id: str = Field(min_length=1, description="Firestore document ID.")
    public_code: str = Field(
        pattern=PUBLIC_CODE_PATTERN,
        description="Customer-facing unique code, e.g. NN-2026-000123.",
    )
    items: list[OrderItem] = Field(min_length=1)
    customer: Customer
    subtotal: int = Field(ge=0)
    delivery_fee: int = Field(ge=0)
    total: int = Field(ge=0)
    payment_method: PaymentMethod = "cod"
    status: OrderStatus = "new"
    admin_notes: str = ""
    lang: Language = Field(description="Storefront language used when the order was placed.")
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def validate_total(self) -> Self:
        if self.total != self.subtotal + self.delivery_fee:
            raise ValueError("total must equal subtotal + deliveryFee")
        return self
