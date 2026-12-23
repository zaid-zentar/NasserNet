"""Cash-on-Delivery checkout and admin order management.

Checkout never trusts the client with money: it loads every product inside the
transaction, snapshots its current title and ``priceAfter``, and computes the
subtotal, delivery fee and total from ``settings/store``.
"""

from __future__ import annotations

import hashlib
import hmac
import itertools
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from app.repositories import (
    InvalidCursorError,
    OrderFilters,
    OrderRepository,
    OrderTransaction,
    SettingsRepository,
)
from app.schemas import (
    AWAITING_CALL_STATUSES,
    CLOSED_STATUSES,
    MAX_ADMIN_NOTES,
    MAX_LINE_QTY,
    CallLog,
    Customer,
    NewOrderBrief,
    NewOrdersSummary,
    Order,
    OrderCreate,
    OrderItem,
    OrderItemInput,
    OrderTrack,
    OrderUpdate,
    Page,
    Product,
    ProductVariant,
    TrackedOrder,
    localized,
)
from app.services.errors import (
    BusinessRuleError,
    ConflictError,
    InvalidRequestError,
    NotFoundError,
    ServiceUnavailableError,
)
from app.services.pricing import line_total
from app.services.stats import (
    day_key,
    order_placed_delta,
    order_removed_delta,
    status_change_delta,
)
from app.utils.phone import phone_search_digits

DUPLICATE_WINDOW = timedelta(minutes=5)
EVENT_RETENTION = timedelta(days=90)
DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100
SUMMARY_LATEST = 5


class SpamRejectedError(InvalidRequestError):
    """The honeypot field was filled in. The message stays vague on purpose."""


class ProductUnavailableError(ConflictError):
    """A product in the cart is missing, inactive, or the variant does not exist."""

    code = "product_unavailable"


class OutOfStockError(ConflictError):
    """A product does not have enough stock for the quantity ordered."""

    code = "out_of_stock"


class DuplicateOrderError(ConflictError):
    """The same phone ordered the same items within :data:`DUPLICATE_WINDOW`."""

    code = "duplicate_order"


def _utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass(frozen=True)
class _Line:
    product_id: str
    variant: ProductVariant | None
    qty: int


def _normalize_variant(variant: ProductVariant | None) -> ProductVariant | None:
    if variant is None or (variant.size is None and variant.color is None):
        return None
    return variant


def _merge_lines(items: list[OrderItemInput]) -> list[_Line]:
    """Combine repeated (product, variant) lines, keeping the cart's order."""
    merged: dict[tuple[str, str | None, str | None], int] = {}
    for item in items:
        variant = _normalize_variant(item.variant)
        key = (
            item.product_id,
            variant.size if variant else None,
            variant.color if variant else None,
        )
        merged[key] = merged.get(key, 0) + item.qty

    lines: list[_Line] = []
    for (product_id, size, color), qty in merged.items():
        if qty > MAX_LINE_QTY:
            raise BusinessRuleError(
                f"At most {MAX_LINE_QTY} of the same item per order.",
                details={"productId": product_id},
            )
        variant = None if size is None and color is None else ProductVariant(size=size, color=color)
        lines.append(_Line(product_id, variant, qty))
    return lines


def _qty_per_product(lines: list[_Line] | list[OrderItem]) -> dict[str, int]:
    """Total quantity per product: variants of one product share its stock."""
    totals: dict[str, int] = {}
    for line in lines:
        totals[line.product_id] = totals.get(line.product_id, 0) + line.qty
    return totals


def duplicate_key(phone: str, lines: list[_Line]) -> str:
    """Hash of the phone and the exact items: the ``orderLocks`` document ID.

    Stored instead of the phone itself, so the lock collection holds no personal data.
    """
    parts = sorted(
        f"{line.product_id}|{line.variant.size if line.variant else ''}"
        f"|{line.variant.color if line.variant else ''}|{line.qty}"
        for line in lines
    )
    return hashlib.sha256("\n".join([phone, *parts]).encode()).hexdigest()


def format_public_code(year: int, number: int) -> str:
    return f"NN-{year:04d}-{number:06d}"


def _search_matcher(search: str | None) -> Callable[[Order], bool]:
    """Match the order code, name or city (any case), or the phone (any typed format)."""
    if not search or not search.strip():
        return lambda _order: True
    text = search.strip().casefold()
    digits = phone_search_digits(search)

    def matches(order: Order) -> bool:
        fields = (order.public_code, order.customer.full_name, order.customer.city)
        if any(text in field.casefold() for field in fields):
            return True
        return len(digits) >= 4 and digits in order.customer.phone

    return matches


class OrderService:
    def __init__(
        self,
        orders: OrderRepository,
        settings: SettingsRepository,
        *,
        clock: Callable[[], datetime] = _utcnow,
    ) -> None:
        self._orders = orders
        self._settings = settings
        self._clock = clock

    # --- Checkout -------------------------------------------------------------

    def place_order(self, payload: OrderCreate) -> Order:
        """Price, reserve stock and record the order in one transaction."""
        if payload.website.strip():
            raise SpamRejectedError("Order rejected.")

        store = self._settings.get()
        if store is None:
            raise ServiceUnavailableError("Ordering is not available yet. Please try later.")

        lines = _merge_lines(payload.items)
        customer = Customer.model_validate(payload.customer.model_dump())
        now = self._clock()
        lock_key = duplicate_key(customer.phone, lines)

        def work(tx: OrderTransaction) -> Order:
            # Reads first (Firestore rule), then checks, then writes.
            products = tx.get_products(sorted({line.product_id for line in lines}))
            locked_at = tx.get_duplicate_lock(lock_key)
            number = tx.get_order_counter(now.year) + 1

            if locked_at is not None and locked_at > now - DUPLICATE_WINDOW:
                raise DuplicateOrderError(
                    "This order was already placed a moment ago. We will call you to confirm it."
                )

            items = [self._price_line(line, products) for line in lines]
            for product_id, qty in _qty_per_product(lines).items():
                product = products[product_id]
                if product.stock < qty:
                    title = localized(product.title, payload.lang)
                    raise OutOfStockError(
                        f"Only {product.stock} left of “{title}”."
                        if product.stock
                        else f"“{title}” is out of stock.",
                        details={"productId": product_id, "available": product.stock},
                    )

            subtotal = sum(item.amount for item in items)
            delivery_fee = 0 if subtotal >= store.free_delivery_threshold else store.delivery_fee
            data: dict[str, Any] = {
                "publicCode": format_public_code(now.year, number),
                "items": [item.model_dump(mode="python") for item in items],
                "customer": customer.model_dump(mode="python"),
                "subtotal": subtotal,
                "deliveryFee": delivery_fee,
                "total": subtotal + delivery_fee,
                "paymentMethod": "cod",
                "status": "new",
                "adminNotes": "",
                "lang": payload.lang,
                "productIds": sorted(_qty_per_product(lines)),
                "callAttempts": 0,
                "lastCallAt": None,
                "nextCallAt": None,
                "attribution": (
                    payload.attribution.model_dump(mode="python") if payload.attribution else None
                ),
                "createdAt": now,
                "updatedAt": now,
            }

            for product_id, qty in _qty_per_product(lines).items():
                product = products[product_id]
                tx.update_product(
                    product_id,
                    {
                        "stock": product.stock - qty,
                        "soldCount": product.sold_count + qty,
                        "updatedAt": now,
                    },
                )
            tx.set_order_counter(now.year, number)
            order_id = tx.create_order(data)
            tx.set_duplicate_lock(lock_key, created_at=now, order_id=order_id)
            order = Order.model_validate({**data, "id": order_id})
            tx.add_daily_stats(day_key(now), order_placed_delta(order))
            if payload.session_id:
                # Only with analytics consent (the storefront sends a session ID
                # only then). No customer data in the event.
                tx.create_event(
                    {
                        "type": "order_placed",
                        "productId": None,
                        "sessionId": payload.session_id,
                        "lang": payload.lang,
                        "createdAt": now,
                        "expiresAt": now + EVENT_RETENTION,
                    }
                )
            return order

        return self._orders.run_transaction(work)

    @staticmethod
    def _price_line(line: _Line, products: dict[str, Product]) -> OrderItem:
        product = products.get(line.product_id)
        if product is None or not product.is_active:
            raise ProductUnavailableError(
                "A product in your cart is no longer available.",
                details={"productId": line.product_id},
            )
        if product.variants and line.variant not in product.variants:
            raise ProductUnavailableError(
                "Choose one of the available sizes or colors.",
                details={"productId": line.product_id},
            )
        if not product.variants and line.variant is not None:
            raise ProductUnavailableError(
                "This product has no size or color options.",
                details={"productId": line.product_id},
            )
        # The server's price, never the client's.
        return OrderItem(
            product_id=product.id,
            title=product.title,
            price=product.price_after,
            qty=line.qty,
            line_total=line_total(line.qty, product.price_after, product.quantity_offers),
            variant=line.variant,
        )

    def track(self, payload: OrderTrack) -> TrackedOrder:
        """The order behind a code, for whoever also knows its phone number.

        A wrong code and a wrong phone give the same answer, so the route cannot be
        used to learn which codes exist.
        """
        order = self._orders.get_by_public_code(payload.code.strip().upper())
        phone = order.customer.phone if order else ""
        if order is None or not hmac.compare_digest(phone, payload.phone):
            raise NotFoundError("No order matches this code and phone number.")
        return TrackedOrder.model_validate(
            order.model_dump(include=set(TrackedOrder.model_fields), mode="python")
        )

    # --- Admin ----------------------------------------------------------------

    def list_admin(
        self,
        filters: OrderFilters,
        *,
        search: str | None = None,
        limit: int = DEFAULT_PAGE_SIZE,
        cursor: str | None = None,
    ) -> Page[Order]:
        """Newest first. ``search`` is applied while streaming the filtered orders."""
        if not 1 <= limit <= MAX_PAGE_SIZE:
            raise InvalidRequestError(f"limit must be between 1 and {MAX_PAGE_SIZE}.")
        matches = list(itertools.islice(self._matching(filters, search, cursor), limit + 1))
        items = matches[:limit]
        next_cursor = items[-1].id if len(matches) > limit else None
        return Page[Order](items=items, next_cursor=next_cursor)

    def new_orders_summary(
        self, since: datetime, *, limit: int = SUMMARY_LATEST
    ) -> NewOrdersSummary:
        """Orders placed after ``since``, for the admin's new-order notifications.

        ``serverTime`` is read before the queries, so an order created while they
        run is reported by the next poll rather than lost.
        """
        now = self._clock()
        if since > now:
            since = now
        latest = self._orders.latest_created_after(since, limit)
        count = len(latest) if len(latest) < limit else self._orders.count_created_after(since)
        return NewOrdersSummary(
            count=count,
            latest=[
                NewOrderBrief(
                    id=order.id,
                    public_code=order.public_code,
                    customer_name=order.customer.full_name,
                    total=order.total,
                    created_at=order.created_at,
                )
                for order in latest
            ],
            server_time=now,
        )

    def export(self, filters: OrderFilters, *, search: str | None = None) -> list[Order]:
        """Every matching order, newest first, for the CSV export."""
        return list(self._matching(filters, search, None))

    def get(self, order_id: str) -> Order:
        order = self._orders.get(order_id)
        if order is None:
            raise NotFoundError("Order not found.")
        return order

    def update(self, order_id: str, payload: OrderUpdate) -> Order:
        """Change status and/or admin notes. Cancelling or returning restocks the items.

        Such an order is final: reopening it would have to take the stock again, which
        may no longer be there. Place a new order instead.
        """
        changes = payload.sent_fields()
        if not changes:
            return self.get(order_id)
        return self._change(order_id, lambda _order: changes)

    def log_call(self, order_id: str, call: CallLog) -> Order:
        """Record one confirmation call: its outcome becomes the order's status."""

        def changes(order: Order) -> dict[str, Any]:
            if order.status not in AWAITING_CALL_STATUSES:
                raise ConflictError("This order is no longer waiting for a call.")
            notes = "\n".join(part for part in (order.admin_notes, call.note) if part)
            if len(notes) > MAX_ADMIN_NOTES:
                raise BusinessRuleError(f"Notes are longer than {MAX_ADMIN_NOTES} characters.")
            again = call.outcome in AWAITING_CALL_STATUSES
            return {
                "status": call.outcome,
                "callAttempts": order.call_attempts + 1,
                "lastCallAt": self._clock(),
                "nextCallAt": call.next_call_at if again else None,
                "adminNotes": notes,
            }

        return self._change(order_id, changes)

    def _change(self, order_id: str, changes_for: Callable[[Order], dict[str, Any]]) -> Order:
        """Apply changes in a transaction, with the stock and statistics they imply."""
        now = self._clock()

        def work(tx: OrderTransaction) -> Order:
            order = tx.get_order(order_id)
            if order is None:
                raise NotFoundError("Order not found.")
            changes = changes_for(order)
            new_status = changes.get("status", order.status)
            was_closed = order.status in CLOSED_STATUSES
            if was_closed and new_status not in CLOSED_STATUSES:
                raise ConflictError(f"A {order.status} order cannot be reopened.")
            closing = new_status in CLOSED_STATUSES and not was_closed

            quantities = _qty_per_product(order.items) if closing else {}
            products = tx.get_products(sorted(quantities)) if quantities else {}

            for product_id, qty in quantities.items():
                product = products.get(product_id)
                if product is None:
                    continue  # deleted since: nothing to put back
                tx.update_product(
                    product_id,
                    {
                        "stock": product.stock + qty,
                        "soldCount": max(0, product.sold_count - qty),
                        "updatedAt": now,
                    },
                )
            update = {**changes, "updatedAt": now}
            tx.update_order(order_id, update)
            if new_status != order.status:
                tx.add_daily_stats(
                    day_key(order.created_at), status_change_delta(order, new_status)
                )
            return Order.model_validate({**order.model_dump(mode="python"), **update})

        return self._orders.run_transaction(work)

    def delete(self, order_id: str) -> None:
        """Permanently delete. Stock is not touched: cancel first to return it.
        The order is also taken out of the daily statistics."""

        def work(tx: OrderTransaction) -> None:
            order = tx.get_order(order_id)
            if order is None:
                raise NotFoundError("Order not found.")
            tx.delete_order(order_id)
            tx.add_daily_stats(day_key(order.created_at), order_removed_delta(order))

        self._orders.run_transaction(work)

    def _matching(
        self, filters: OrderFilters, search: str | None, cursor: str | None
    ) -> Iterator[Order]:
        if (
            filters.created_from is not None
            and filters.created_to is not None
            and filters.created_from >= filters.created_to
        ):
            raise InvalidRequestError("from must be earlier than to.")
        matcher = _search_matcher(search)
        try:
            for order in self._orders.iter_orders(filters, after_id=cursor):
                if matcher(order):
                    yield order
        except InvalidCursorError as exc:
            raise InvalidRequestError("Invalid cursor.") from exc
