"""Per-IP rate limiting with slowapi.

* Every public route shares one budget of :data:`GENERAL_LIMIT` per client IP,
  enforced by :func:`general_rate_limit`, an app-wide dependency.
* Placing or tracking an order and submitting a review have their own, stricter budgets.
  Decorate the route handler, which must take a ``request: Request`` argument::

      @router.post("/orders", status_code=201)
      @order_create_limit
      def create_order(request: Request, payload: OrderCreate) -> Order: ...

  Decorated routes are checked only against their own limit, not the general one.
* Routes protected by ``require_admin`` are exempt from the general limit.

Counters live in ``RATE_LIMIT_STORAGE_URI`` (in-process memory by default).
"""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from typing import Any

from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute
from slowapi import Limiter
from starlette.requests import Request

from app.core.config import get_settings
from app.core.security import require_admin

GENERAL_LIMIT = "120/minute"
ORDER_CREATE_LIMIT = "5 per 10 minutes"
REVIEW_SUBMIT_LIMIT = "3/hour"
# Strict because order codes are sequential: it stops guessing the phone of an order.
ORDER_TRACK_LIMIT = "10 per 10 minutes"


def client_ip(request: Request) -> str:
    """Return the caller's IP address, the key every limit is counted under.

    When ``TRUST_PROXY_HEADERS`` is on, the right-most ``X-Forwarded-For`` entry is
    used: that is the address the proxy in front of us saw, and the only one a
    client cannot forge by sending its own header. ``CLIENT_IP_HEADER`` names a header to
    read first, for hosts whose own proxies are the last entries.
    """
    if getattr(request.app.state, "trust_proxy_headers", False):
        header = getattr(request.app.state, "client_ip_header", None)
        if header and (address := request.headers.get(header, "").strip()):
            return address
        forwarded = request.headers.get("x-forwarded-for", "")
        candidate = forwarded.rsplit(",", 1)[-1].strip()
        if candidate:
            return candidate
    return request.client.host if request.client else "unknown"


_settings = get_settings()

limiter = Limiter(
    key_func=client_ip,
    application_limits=[GENERAL_LIMIT],
    storage_uri=_settings.rate_limit_storage_uri,
    enabled=_settings.rate_limit_enabled,
    key_prefix="nassernet",
)

order_create_limit: Callable[[Callable[..., Any]], Callable[..., Any]] = limiter.limit(
    ORDER_CREATE_LIMIT, error_message="Too many orders from this address. Try again later."
)
review_submit_limit: Callable[[Callable[..., Any]], Callable[..., Any]] = limiter.limit(
    REVIEW_SUBMIT_LIMIT, error_message="Too many reviews from this address. Try again later."
)


order_track_limit: Callable[[Callable[..., Any]], Callable[..., Any]] = limiter.limit(
    ORDER_TRACK_LIMIT, error_message="Too many tracking requests. Try again later."
)


def _requires_admin(dependant: Dependant) -> bool:
    return any(
        dependency.call is require_admin or _requires_admin(dependency)
        for dependency in dependant.dependencies
    )


async def general_rate_limit(request: Request) -> None:
    """App-wide dependency: count the request against :data:`GENERAL_LIMIT`.

    It runs after routing, so it sees the matched route. (slowapi's middleware
    looks routes up in ``app.routes``, which no longer lists the routes of included
    routers in current FastAPI, so it would silently limit nothing.)

    Skipped for routes guarded by ``require_admin``, detected from the route's
    dependencies rather than its URL, so a new admin router is exempt as soon as it
    uses ``require_admin`` and a public route never is. Also skipped for routes
    with their own limit, such as order creation.
    """
    route = request.scope.get("route")
    endpoint = request.scope.get("endpoint")
    if not isinstance(route, APIRoute) or endpoint is None:
        return
    if _requires_admin(route.dependant):
        return
    if f"{endpoint.__module__}.{endpoint.__name__}" in limiter._route_limits:
        return
    # in_middleware=True applies the application-wide limits; raises RateLimitExceeded.
    limiter._check_request_limit(request, endpoint, in_middleware=True)


def retry_after_seconds(request: Request) -> int | None:
    """Seconds until the limit that rejected ``request`` lets it through again."""
    view_limit = getattr(request.state, "view_rate_limit", None)
    if not view_limit:
        return None
    item, args = view_limit
    try:
        reset_at, _remaining = limiter.limiter.get_window_stats(item, *args)
    except Exception:  # storage unreachable: fall back to the full window
        return int(item.get_expiry())
    return max(1, math.ceil(reset_at - time.time()))
