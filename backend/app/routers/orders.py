"""Cash-on-Delivery checkout (``POST /api/v1/orders``) and admin order management."""

from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response, status

from app.core.rate_limit import order_create_limit, order_track_limit
from app.core.security import require_admin
from app.repositories import OrderFilters
from app.routers.deps import NotifierDep, OrderServiceDep, no_store
from app.schemas import (
    CallLog,
    NewOrdersSummary,
    Order,
    OrderCreate,
    OrderPlaced,
    OrderStatus,
    OrderTrack,
    OrderUpdate,
    Page,
    TrackedOrder,
)
from app.services.order_export import orders_to_csv
from app.services.orders import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE

router = APIRouter(prefix="/orders", tags=["orders"])
admin_router = APIRouter(
    prefix="/admin/orders",
    tags=["admin: orders"],
    dependencies=[Depends(require_admin), Depends(no_store)],
)

StatusFilter = Annotated[OrderStatus | None, Query(alias="status", description="Only this status.")]
FromFilter = Annotated[
    datetime | None,
    Query(alias="from", description="Created at or after (ISO 8601; naive means UTC)."),
]
ToFilter = Annotated[
    datetime | None,
    Query(alias="to", description="Created before (ISO 8601; naive means UTC)."),
]
SearchFilter = Annotated[
    str | None,
    Query(max_length=100, description="Part of the order code, customer name, city or phone."),
]


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=UTC)


def _filters(
    status_filter: OrderStatus | None, created_from: datetime | None, created_to: datetime | None
) -> OrderFilters:
    return OrderFilters(
        status=status_filter,
        created_from=_as_utc(created_from),
        created_to=_as_utc(created_to),
    )


@router.post(
    "",
    response_model=OrderPlaced,
    status_code=status.HTTP_201_CREATED,
    summary="Place a Cash-on-Delivery order",
    responses={
        409: {"description": "Out of stock, unavailable product, or duplicate order."},
        429: {"description": "More than 5 orders from this IP in 10 minutes."},
    },
)
@order_create_limit
def create_order(
    request: Request,
    payload: OrderCreate,
    background_tasks: BackgroundTasks,
    service: OrderServiceDep,
    notifier: NotifierDep,
) -> OrderPlaced:
    """Prices come from the catalog; any price, subtotal or total in the body is ignored.

    Returns only the public order code and the amount to pay on delivery.
    """
    order = service.place_order(payload)
    # Runs after the response is sent; it logs failures and never raises.
    background_tasks.add_task(notifier.notify_new_order, order)
    return OrderPlaced(public_code=order.public_code, total=order.total)


@router.post(
    "/track",
    response_model=TrackedOrder,
    summary="Track an order",
    dependencies=[Depends(no_store)],
    responses={
        404: {"description": "No order has this code and phone number."},
        429: {"description": "More than 10 tracking requests from this IP in 10 minutes."},
    },
)
@order_track_limit
def track_order(request: Request, payload: OrderTrack, service: OrderServiceDep) -> TrackedOrder:
    """Needs the order code and the phone number used for the order. Returns the status,
    items and amounts, never the customer's name, address or notes."""
    return service.track(payload)


@admin_router.get("", response_model=Page[Order], summary="List orders")
def admin_list_orders(
    service: OrderServiceDep,
    status_filter: StatusFilter = None,
    created_from: FromFilter = None,
    created_to: ToFilter = None,
    search: SearchFilter = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
    cursor: Annotated[str | None, Query(description="`nextCursor` of the previous page.")] = None,
) -> Page[Order]:
    """Newest first."""
    return service.list_admin(
        _filters(status_filter, created_from, created_to),
        search=search,
        limit=limit,
        cursor=cursor,
    )


@admin_router.get(
    "/export.csv",
    response_class=Response,
    summary="Export orders as CSV",
    responses={200: {"content": {"text/csv": {}}}},
)
def admin_export_orders(
    service: OrderServiceDep,
    status_filter: StatusFilter = None,
    created_from: FromFilter = None,
    created_to: ToFilter = None,
    search: SearchFilter = None,
) -> Response:
    """Every order matching the same filters as the list, newest first (UTF-8 with BOM)."""
    orders = service.export(_filters(status_filter, created_from, created_to), search=search)
    filename = f"orders-{date.today().isoformat()}.csv"
    return Response(
        content=orders_to_csv(orders),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@admin_router.get("/summary", response_model=NewOrdersSummary, summary="New orders since a moment")
def admin_new_orders_summary(
    service: OrderServiceDep,
    since: Annotated[
        datetime,
        Query(description="Count orders created after this moment (ISO 8601; naive means UTC)."),
    ],
) -> NewOrdersSummary:
    """Polled by the admin every 15 seconds while its tab is visible. One count
    aggregation and one small query: cheap enough to poll. Send `serverTime` back as
    the next `since`."""
    utc_since = _as_utc(since)
    assert utc_since is not None
    return service.new_orders_summary(utc_since)


@admin_router.get("/{order_id}", response_model=Order, summary="Get an order")
def admin_get_order(order_id: str, service: OrderServiceDep) -> Order:
    return service.get(order_id)


@admin_router.patch("/{order_id}", response_model=Order, summary="Update status or notes")
def admin_update_order(order_id: str, payload: OrderUpdate, service: OrderServiceDep) -> Order:
    """`cancelled` and `returned` put the items back in stock; such an order is final."""
    return service.update(order_id, payload)


@admin_router.post("/{order_id}/calls", response_model=Order, summary="Log a confirmation call")
def admin_log_call(order_id: str, payload: CallLog, service: OrderServiceDep) -> Order:
    """The outcome becomes the order's status and the attempt is counted. Only for orders
    still waiting for a call (`new`, `no_answer`, `postponed`), otherwise 409."""
    return service.log_call(order_id, payload)


@admin_router.delete(
    "/{order_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Delete an order",
)
def admin_delete_order(order_id: str, service: OrderServiceDep) -> Response:
    """Permanent. Stock is not returned; cancel the order first for that."""
    service.delete(order_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
