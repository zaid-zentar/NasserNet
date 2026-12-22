from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, AwareDatetime, ConfigDict, Field, model_validator

from app.schemas.common import (
    ApiModel,
    Language,
    LocalizedText,
    PartialUpdateModel,
    ProductVariant,
)
from app.utils.ids import DocumentId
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

# The sale did not happen: the items are back in stock and earn nothing. Final.
CLOSED_STATUSES: frozenset[str] = frozenset({"cancelled", "returned"})
# Waiting for a confirmation call: the only orders a call can be logged on.
AWAITING_CALL_STATUSES: frozenset[str] = frozenset({"new", "no_answer", "postponed"})

PUBLIC_CODE_PATTERN = r"^NN-\d{4}-\d{6}$"


class Attribution(ApiModel):
    """Where the visit came from (utm_* parameters), for ad reporting. Shopper-supplied."""

    model_config = ConfigDict(extra="ignore")

    source: CleanStr | None = Field(default=None, max_length=60)
    medium: CleanStr | None = Field(default=None, max_length=60)
    campaign: CleanStr | None = Field(default=None, max_length=120)
    content: CleanStr | None = Field(default=None, max_length=120)
    landing_path: CleanStr | None = Field(default=None, max_length=300)


class OrderItem(ApiModel):
    """Immutable snapshot of one ordered product line."""

    product_id: str = Field(min_length=1)
    title: LocalizedText = Field(description="Product title snapshot at order time.")
    price: int = Field(ge=0, description="Unit price snapshot in integer MAD.")
    qty: int = Field(ge=1)
    line_total: int | None = Field(
        default=None,
        ge=0,
        description="Line price with quantity offers; null on old orders means price x qty.",
    )
    variant: ProductVariant | None = Field(
        default=None,
        description="Selected size/color snapshot, or null when no variant was chosen.",
    )

    @property
    def amount(self) -> int:
        return self.price * self.qty if self.line_total is None else self.line_total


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
    call_attempts: int = Field(default=0, ge=0, description="Confirmation calls made so far.")
    last_call_at: datetime | None = None
    next_call_at: datetime | None = Field(
        default=None, description="When to call again, after no answer or a postponement."
    )
    attribution: Attribution | None = None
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
MAX_ADMIN_NOTES = 5000

MoroccanPhone = Annotated[CleanStr, AfterValidator(normalize_moroccan_phone)]


class CheckoutModel(ApiModel):
    """Base for the public checkout body: unknown fields are dropped, not rejected.

    Anything the client adds (a ``price``, a ``total``, tracking data) is ignored:
    the server prices every order itself from Firestore.
    """

    model_config = ConfigDict(extra="ignore")


class OrderItemInput(CheckoutModel):
    product_id: DocumentId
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
    attribution: Attribution | None = Field(
        default=None, description="Ad source of the visit, sent only with analytics consent."
    )
    website: str = Field(
        default="",
        max_length=500,
        description="Honeypot: hidden from people, so it must stay empty. Bots fill it in.",
    )


class OrderPlaced(ApiModel):
    """``POST /api/v1/orders`` response: only what the customer needs, no internal IDs."""

    public_code: str = Field(pattern=PUBLIC_CODE_PATTERN)
    total: int = Field(ge=0, description="Amount to pay on delivery, integer MAD.")


class OrderTrack(CheckoutModel):
    """``POST /api/v1/orders/track``: the code and the phone used for the order."""

    code: CleanStr = Field(min_length=1, max_length=32)
    phone: MoroccanPhone


class TrackedOrder(ApiModel):
    """What a customer sees when tracking: no name, phone, address or notes."""

    public_code: str
    status: OrderStatus
    items: list[OrderItem]
    subtotal: int
    delivery_fee: int
    total: int
    created_at: datetime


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
    """``PATCH /api/v1/admin/orders/{id}`` body. ``cancelled`` and ``returned``
    put the items back in stock and are final."""

    status: OrderStatus | None = None
    admin_notes: CleanMultilineStr | None = Field(default=None, max_length=MAX_ADMIN_NOTES)


CallOutcome = Literal["confirmed", "no_answer", "postponed", "cancelled"]


class CallLog(ApiModel):
    """``POST /api/v1/admin/orders/{id}/calls``: the result of one confirmation call."""

    outcome: CallOutcome
    next_call_at: AwareDatetime | None = Field(
        default=None, description="Required for no_answer and postponed."
    )
    note: CleanMultilineStr = Field(default="", max_length=500)

    @model_validator(mode="after")
    def check_next_call(self) -> Self:
        if self.outcome in ("no_answer", "postponed") and self.next_call_at is None:
            raise ValueError(f"{self.outcome} needs nextCallAt")
        return self
