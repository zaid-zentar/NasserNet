"""ASGI middleware for response security headers and request body size limits."""

from __future__ import annotations

from typing import Any

from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

SECURITY_HEADERS: dict[str, str] = {
    # Never let a browser guess a different content type for a response.
    "X-Content-Type-Options": "nosniff",
    # The API is never meant to be framed (clickjacking).
    "X-Frame-Options": "DENY",
    # API URLs can carry order codes and cursors; never leak them in Referer.
    "Referrer-Policy": "no-referrer",
    # Browsers ignore HSTS on plain-HTTP responses, so local development is unaffected.
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
}


class SecurityHeadersMiddleware:
    """Add :data:`SECURITY_HEADERS` to every HTTP response, unless a route set its own."""

    def __init__(self, app: ASGIApp, headers: dict[str, str] | None = None) -> None:
        self.app = app
        self.headers = SECURITY_HEADERS if headers is None else headers

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                response_headers = MutableHeaders(scope=message)
                for name, value in self.headers.items():
                    if name not in response_headers:
                        response_headers[name] = value
            await send(message)

        await self.app(scope, receive, send_with_headers)


class RequestBodyTooLarge(HTTPException):
    def __init__(self, max_bytes: int) -> None:
        super().__init__(
            status_code=413,
            detail=f"Request body is larger than the {max_bytes}-byte limit.",
        )


def _too_large_response(scope: Scope, exc: HTTPException) -> JSONResponse:
    content: dict[str, Any] = {
        "error": {"code": "payload_too_large", "message": exc.detail, "details": None}
    }
    request_id = scope.get("state", {}).get("request_id")
    if request_id:
        content["request_id"] = request_id
    return JSONResponse(status_code=413, content=content)


class BodySizeLimitMiddleware:
    """Reject request bodies larger than ``max_bytes`` with 413.

    A declared ``Content-Length`` over the limit is refused before the route runs
    (so no token check or database work happens). Bodies without a length, such as
    chunked uploads, are counted as they are read and cut off at the limit.
    """

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        if max_bytes <= 0:
            raise ValueError("max_bytes must be positive")
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        # The server rejects malformed Content-Length values itself; anything we
        # cannot parse here is still capped by the byte count below.
        content_length = Headers(scope=scope).get("content-length", "")
        if content_length.isdigit() and int(content_length) > self.max_bytes:
            response = _too_large_response(scope, RequestBodyTooLarge(self.max_bytes))
            await response(scope, receive, send)
            return

        received = 0
        response_started = False

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    # FastAPI re-raises HTTPException from body parsing, so this
                    # normally reaches the app's 413 handler.
                    raise RequestBodyTooLarge(self.max_bytes)
            return message

        async def tracking_send(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, tracking_send)
        except RequestBodyTooLarge as exc:
            if response_started:
                raise
            await _too_large_response(scope, exc)(scope, receive, send)
