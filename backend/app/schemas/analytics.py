from __future__ import annotations

from datetime import datetime
from typing import Literal, Self

from pydantic import Field, model_validator

from app.schemas.common import ApiModel, Language, LocalizedText

# What the storefront may send. order_placed is written by POST /orders itself.
PublicEventType = Literal["product_view", "product_click", "add_to_cart", "checkout_start"]
MAX_EVENTS_PER_REQUEST = 20
SESSION_ID_PATTERN = r"^[A-Za-z0-9_-]{8,128}$"

DashboardRange = Literal["7d", "30d", "90d"]
Severity = Literal["high", "medium", "low"]


class EventInput(ApiModel):
    type: PublicEventType
    product_id: str | None = Field(default=None, min_length=1, max_length=128)

    @model_validator(mode="after")
    def product_required(self) -> Self:
        if self.type != "checkout_start" and self.product_id is None:
            raise ValueError(f"{self.type} needs a productId")
        return self


class EventBatch(ApiModel):
    """``POST /api/v1/events``. Sent only after the visitor accepted analytics cookies;
    the anonymous ``sessionId`` is required."""

    session_id: str = Field(pattern=SESSION_ID_PATTERN)
    lang: Language
    events: list[EventInput] = Field(min_length=1, max_length=MAX_EVENTS_PER_REQUEST)


class EventsAccepted(ApiModel):
    accepted: int = Field(description="Events stored.")
    skipped: int = Field(
        description="Duplicates within 30 minutes, unknown products, or a bot request."
    )


# --- Dashboard -----------------------------------------------------------------------


class DashboardKpis(ApiModel):
    orders: int = Field(description="Orders placed in the range, any status.")
    revenue: int = Field(description="MAD, orders that are not cancelled.")
    average_order_value: int = Field(description="Revenue / orders that are not cancelled.")
    new_orders_waiting: int = Field(description='All orders with status "new", any date.')
    conversion_rate: float = Field(description="Orders / sessions with a product view, 0..1.")
    cancellation_rate: float = Field(description="Cancelled / orders, 0..1.")
    sessions_with_views: int


class DailyPoint(ApiModel):
    date: str
    orders: int
    revenue: int


class ProductMetric(ApiModel):
    product_id: str
    title: LocalizedText | None = Field(description="null when the product no longer exists.")
    value: int


class LowStockItem(ApiModel):
    product_id: str
    title: LocalizedText
    stock: int


class Recommendation(ApiModel):
    type: str
    product_id: str | None = Field(description="null for rules about a city, not a product.")
    message_key: str = Field(
        description="Translation key; the storefront's ar/fr/en files hold the text."
    )
    params: dict[str, str | int | float]
    severity: Severity


class Dashboard(ApiModel):
    range: DashboardRange
    generated_at: datetime
    kpis: DashboardKpis
    series: list[DailyPoint]
    best_selling: list[ProductMetric]
    most_clicked: list[ProductMetric]
    most_viewed: list[ProductMetric]
    low_stock: list[LowStockItem]
    recommendations: list[Recommendation]
