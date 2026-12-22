from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, ConfigDict, Field, model_validator

from app.schemas.common import (
    ApiModel,
    Language,
    LocalizedText,
    PartialUpdateModel,
    ProductVariant,
)
from app.utils.phone import normalize_moroccan_phone
from app.utils.sanitize import CleanMultilineStr, CleanStr

PaymentMethod = Literal["cod"]
# COD flow: new -> (no_answer | postponed) -> confirmed -> shipped -> out_for_delivery
# -> delivered, or returned (parcel refused at the door) / cancelled at any point.
OrderStatus = Literal[
    "new",
    "confirmed",
    "shipped",
    "delivered",
    "cancelled",
    "no_answer",
    "postponed",
    "out_for_delivery",
    "returned",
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
    product_ids: list[str] = Field(
        default_factory=list,
        description="Internal: IDs in items, for array-contains queries (product deletion).",
    )
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def validate_total(self) -> Self:
        if self.total != self.subtotal + self.delivery_fee:
            raise ValueError("total must equal subtotal + deliveryFee")
        return self


# --- Checkout input ----------------------------------------------------------

MAX_ORDER_LINES = 20
MAX_LINE_QTY = 10

MoroccanPhone = Annotated[CleanStr, AfterValidator(normalize_moroccan_phone)]


class CheckoutModel(ApiModel):
    """Base for the public checkout body: unknown fields are dropped, not rejected.

    Anything the client adds (a ``price``, a ``total``, tracking data) is ignored:
    the server prices every order itself from Firestore.
    """

    model_config = ConfigDict(extra="ignore")


class OrderItemInput(CheckoutModel):
    product_id: str = Field(min_length=1, max_length=128)
    variant: ProductVariant | None = None
    qty: int = Field(ge=1, le=MAX_LINE_QTY)


class CustomerInput(CheckoutModel):
    """Delivery details typed at checkout. HTML is stripped before the length checks."""

    full_name: CleanStr = Field(min_length=3, max_length=100)
    phone: MoroccanPhone = Field(description="Normalized to +212XXXXXXXXX.")
    city: CleanStr = Field(min_length=2, max_length=80)
    address: CleanStr = Field(min_length=10, max_length=300)
    notes: CleanMultilineStr = Field(default="", max_length=500)


class OrderCreate(CheckoutModel):
    """``POST /api/v1/orders`` body."""

    items: list[OrderItemInput] = Field(min_length=1, max_length=MAX_ORDER_LINES)
    customer: CustomerInput
    lang: Language
    session_id: str | None = Field(
        default=None,
        pattern=r"^[A-Za-z0-9_-]{8,128}$",
        description=(
            "Analytics session, sent only after analytics consent; an order_placed "
            "event is recorded only when it is present."
        ),
    )
    website: str = Field(
        default="",
        description="Honeypot: hidden from people, so it must stay empty. Bots fill it in.",
    )


class OrderPlaced(ApiModel):
    """``POST /api/v1/orders`` response: only what the customer needs, no internal IDs."""

    public_code: str = Field(pattern=PUBLIC_CODE_PATTERN)
    total: int = Field(ge=0, description="Amount to pay on delivery, integer MAD.")


# --- Admin input ---------------------------------------------------------------


class NewOrderBrief(ApiModel):
    """One recent order in :class:`NewOrdersSummary`: enough for a notification."""

    id: str
    public_code: str
    customer_name: str
    total: int
    created_at: datetime


class NewOrdersSummary(ApiModel):
    """``GET /api/v1/admin/orders/summary``: orders placed after ``since``."""

    count: int = Field(ge=0, description="Orders created strictly after `since`.")
    latest: list[NewOrderBrief] = Field(description="The newest of them, newest first.")
    server_time: datetime = Field(
        description="Pass this back as the next `since`, so no order is missed or repeated."
    )


class OrderUpdate(PartialUpdateModel):
    """``PATCH /api/v1/admin/orders/{id}`` body. Cancelling puts the stock back."""

    status: OrderStatus | None = None
    admin_notes: CleanMultilineStr | None = Field(default=None, max_length=5000)
