"""CSV export of orders for spreadsheets (Excel, Google Sheets, LibreOffice)."""

from __future__ import annotations

import csv
import io
import re
from collections.abc import Iterable

from app.schemas import Order, localized

# Excel needs the BOM to read UTF-8, otherwise Arabic and accents come out garbled.
UTF8_BOM = "\ufeff"

COLUMNS = [
    "publicCode",
    "createdAt",
    "status",
    "fullName",
    "phone",
    "city",
    "address",
    "customerNotes",
    "items",
    "subtotal",
    "deliveryFee",
    "total",
    "paymentMethod",
    "lang",
    "adminNotes",
]

# A cell starting with one of these (or its full-width form) is run as a formula by
# spreadsheet apps ("CSV injection"); customer-typed text must never be able to do that.
# Excel splits the file on the PC's own list separator (";" on a French Windows), so any
# separator inside the text may start a new cell too.
_FORMULA_START = re.compile(r"""(^|[;,\t])([\s"']*)(?=[=+\-@＝＋－＠])""")  # noqa: RUF001


def _safe(value: object) -> str:
    text = "" if value is None else str(value)
    # One line per order: a line break could start a new row.
    return _FORMULA_START.sub(r"\1'\2", " ".join(text.splitlines()))


def _items_cell(order: Order) -> str:
    parts = []
    for item in order.items:
        options = [v for v in (item.variant.size, item.variant.color) if v] if item.variant else []
        suffix = f" ({' / '.join(options)})" if options else ""
        title = localized(item.title, order.lang)
        # Shown only when a quantity offer made the line cheaper than qty x price.
        offer = f" = {item.amount}" if item.amount != item.price * item.qty else ""
        parts.append(f"{item.qty} x {title}{suffix} @ {item.price}{offer}")
    return "; ".join(parts)


def orders_to_csv(orders: Iterable[Order]) -> str:
    buffer = io.StringIO()
    buffer.write(UTF8_BOM)
    writer = csv.writer(buffer, lineterminator="\r\n")
    writer.writerow(COLUMNS)
    for order in orders:
        row = [
            order.public_code,
            order.created_at.isoformat(),
            order.status,
            order.customer.full_name,
            order.customer.phone,
            order.customer.city,
            order.customer.address,
            order.customer.notes,
            _items_cell(order),
            order.subtotal,
            order.delivery_fee,
            order.total,
            order.payment_method,
            order.lang,
            order.admin_notes,
        ]
        writer.writerow([_safe(value) for value in row])
    return buffer.getvalue()
