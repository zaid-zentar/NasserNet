"""Storefront analytics events and the admin dashboard."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request, status
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError

from app.core.security import require_admin
from app.routers.deps import DashboardServiceDep, EventServiceDep, no_store
from app.schemas import Dashboard, DashboardRange, EventBatch, EventsAccepted

router = APIRouter(tags=["analytics"])
admin_router = APIRouter(
    prefix="/admin",
    tags=["admin: dashboard"],
    dependencies=[Depends(require_admin), Depends(no_store)],
)


async def _event_batch(request: Request) -> EventBatch:
    """The JSON body, sent as ``application/json`` or as ``text/plain``.

    ``navigator.sendBeacon`` (used when the page is hidden or closed) can only send
    a cross-origin body without a CORS preflight when its type is ``text/plain``,
    so the body is parsed as JSON whatever the content type says.
    """
    try:
        return EventBatch.model_validate_json(await request.body())
    except ValidationError as exc:
        raise RequestValidationError(
            [{**error, "loc": ("body", *error.get("loc", ()))} for error in exc.errors()]
        ) from exc


_EVENT_BATCH_SCHEMA = {
    "requestBody": {
        "required": True,
        "content": {
            "application/json": {"schema": {"$ref": "#/components/schemas/EventBatch"}},
            "text/plain": {"schema": {"$ref": "#/components/schemas/EventBatch"}},
        },
    }
}


@router.post(
    "/events",
    response_model=EventsAccepted,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Record storefront analytics events",
    openapi_extra=_EVENT_BATCH_SCHEMA,
)
async def record_events(
    batch: Annotated[EventBatch, Depends(_event_batch)],
    service: EventServiceDep,
    user_agent: Annotated[str | None, Header()] = None,
) -> EventsAccepted:
    """Up to 20 events of `product_view`, `product_click`, `add_to_cart` and
    `checkout_start`. Call only after analytics consent; `sessionId` is required.
    Bots, unknown products and repeats within 30 minutes are skipped silently.

    The body may be sent as `text/plain` (what `navigator.sendBeacon` uses)."""
    return await run_in_threadpool(service.record, batch, user_agent=user_agent)


@admin_router.get("/dashboard", response_model=Dashboard, summary="Admin dashboard")
def admin_dashboard(
    service: DashboardServiceDep,
    range_: Annotated[DashboardRange, Query(alias="range")] = "30d",
) -> Dashboard:
    """KPIs, daily series, top products, low stock and recommendations.
    Cached for 60 seconds."""
    return service.get(range_)
