"""Quantity offers: "buy N for X". The storefront shows the same prices
(``frontend/src/lib/offers.ts``), but only this result is ever charged."""

from __future__ import annotations

from collections.abc import Sequence

from app.schemas import QuantityOffer


def line_total(qty: int, unit_price: int, offers: Sequence[QuantityOffer] = ()) -> int:
    """Cheapest total for ``qty`` units, combining offers and single units.

    With "2 for 349" at 199 each, 3 units cost 349 + 199. An offer that is not
    cheaper than buying the units one by one never applies, so a price cut cannot
    make a customer pay more.
    """
    tiers = [o for o in offers if o.price < o.qty * unit_price]
    best = [0] * (qty + 1)
    for n in range(1, qty + 1):
        best[n] = min(
            [best[n - 1] + unit_price] + [best[n - t.qty] + t.price for t in tiers if t.qty <= n]
        )
    return best[qty]
