from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field

from app.schemas.common import ApiModel, Language

EventType = Literal[
    "product_view",
    "product_click",
    "add_to_cart",
    "checkout_start",
    "order_placed",
]


class Event(ApiModel):
    """Analytics event stored at ``events/{id}`` only after analytics consent."""

    id: str = Field(min_length=1, description="Firestore document ID.")
    type: EventType
    product_id: str | None = Field(
        default=None,
        description="Related products/{id}, or null for events not tied to one product.",
    )
    session_id: str = Field(min_length=1, description="Anonymous visitor session ID.")
    lang: Language
    created_at: datetime
    expires_at: datetime = Field(
        description="createdAt + 90 days; a Firestore TTL policy deletes the event then."
    )
