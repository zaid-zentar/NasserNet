"""Storefront analytics events and the admin dashboard."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, status

from app.core.security import require_admin
from app.routers.deps import DashboardServiceDep, EventServiceDep, no_store
from app.schemas import Dashboard, DashboardRange, EventBatch, EventsAccepted

router = APIRouter(tags=["analytics"])
admin_router = APIRouter(
    prefix="/admin",
    tags=["admin: dashboard"],
    dependencies=[Depends(require_admin), Depends(no_store)],
)


@router.post(
    "/events",
    response_model=EventsAccepted,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Record storefront analytics events",
)
def record_events(
    batch: EventBatch,
    service: EventServiceDep,
    user_agent: Annotated[str | None, Header()] = None,
) -> EventsAccepted:
    """Up to 20 events of `product_view`, `product_click`, `add_to_cart` and
    `checkout_start`. Call only after analytics consent; `sessionId` is required.
    Bots, unknown products and repeats within 30 minutes are skipped silently."""
    return service.record(batch, user_agent=user_agent)


@admin_router.get("/dashboard", response_model=Dashboard, summary="Admin dashboard")
def admin_dashboard(
    service: DashboardServiceDep,
    range_: Annotated[DashboardRange, Query(alias="range")] = "30d",
) -> Dashboard:
    """KPIs, daily series, top products, low stock and recommendations.
    Cached for 60 seconds."""
    return service.get(range_)
