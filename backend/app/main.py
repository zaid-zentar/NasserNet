from __future__ import annotations

import logging
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from http import HTTPStatus
from typing import Any, Literal

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from google.api_core import exceptions as google_errors
from pydantic import BaseModel
from slowapi.errors import RateLimitExceeded
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.config import Settings, get_settings
from app.core.firebase import FirebaseNotConfiguredError, ping_firestore
from app.core.logging import RequestLoggingMiddleware, configure_logging
from app.core.middleware import BodySizeLimitMiddleware, SecurityHeadersMiddleware
from app.core.rate_limit import general_rate_limit, limiter, retry_after_seconds
from app.repositories.firestore import TransactionContentionError
from app.routers import analytics, blacklist, categories, orders, products, reviews, uploads
from app.routers import settings as settings_routes
from app.services.errors import ServiceError

APP_NAME = "NasserNet API"
API_PREFIX = "/api/v1"
APP_VERSION = "0.1.0"
API_DESCRIPTION = "Backend API for NasserNet — a Cash on Delivery store for the Moroccan market."

logger = logging.getLogger(__name__)

_ERROR_CODES: dict[int, str] = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    413: "payload_too_large",
    422: "validation_error",
    429: "too_many_requests",
    503: "service_unavailable",
}


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    environment: str
    version: str


class ReadyResponse(BaseModel):
    status: Literal["ready"] = "ready"
    firestore: Literal["ok"] = "ok"


READY_CACHE_SECONDS = 10.0


class ReadinessProbe:
    """Checks Firestore at most once per ``READY_CACHE_SECONDS`` (each check is a read)."""

    def __init__(
        self,
        check: Callable[[], None],
        *,
        clock: Callable[[], float] = time.monotonic,
        ttl: float = READY_CACHE_SECONDS,
    ) -> None:
        self._check = check
        self._clock = clock
        self._ttl = ttl
        self._ready_until = 0.0

    def is_ready(self) -> bool:
        if self._clock() < self._ready_until:
            return True
        try:
            self._check()
        except Exception as exc:
            logger.warning(
                "Readiness check failed",
                extra={"event": "not_ready", "error_type": type(exc).__name__},
            )
            return False
        self._ready_until = self._clock() + self._ttl
        return True


def _error_response(
    request: Request,
    *,
    status_code: int,
    code: str,
    message: str,
    details: Any = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    content: dict[str, Any] = {
        "error": {
            "code": code,
            "message": message,
            "details": details,
        }
    }
    request_id = getattr(request.state, "request_id", None)
    if request_id:
        content["request_id"] = request_id
    return JSONResponse(status_code=status_code, content=content, headers=headers)


async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    code = _ERROR_CODES.get(exc.status_code, "http_error")
    if isinstance(exc.detail, str):
        message = exc.detail
        details = None
    else:
        try:
            message = HTTPStatus(exc.status_code).phrase
        except ValueError:
            message = "Request failed."
        details = exc.detail

    return _error_response(
        request,
        status_code=exc.status_code,
        code=code,
        message=message,
        details=details,
        headers=exc.headers,
    )


async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    details = [
        {
            "field": ".".join(str(part) for part in error.get("loc", ())),
            "message": error.get("msg", "Invalid value"),
            "type": error.get("type", "value_error"),
        }
        for error in exc.errors()
    ]
    return _error_response(
        request,
        status_code=422,
        code="validation_error",
        message="Request validation failed.",
        details=details,
    )


async def rate_limit_exceeded_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RateLimitExceeded)
    retry_after = retry_after_seconds(request)
    logger.warning(
        "Rate limit exceeded",
        extra={
            "event": "rate_limited",
            "method": request.method,
            "path": request.url.path,
            "limit": str(exc.limit.limit) if exc.limit else None,
        },
    )
    return _error_response(
        request,
        status_code=429,
        code="too_many_requests",
        message=exc.detail if isinstance(exc.detail, str) else "Too many requests.",
        headers={"Retry-After": str(retry_after)} if retry_after is not None else None,
    )


async def service_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, ServiceError)
    return _error_response(
        request,
        status_code=exc.status_code,
        code=exc.code or _ERROR_CODES.get(exc.status_code, "http_error"),
        message=exc.message,
        details=exc.details,
    )


# Firestore is unreachable, overloaded or too contended: worth retrying, unlike a bug
# (missing index, wrong argument), which stays a 500.
_TEMPORARY_ERRORS: tuple[type[Exception], ...] = (
    FirebaseNotConfiguredError,
    TransactionContentionError,
    google_errors.Aborted,
    google_errors.DeadlineExceeded,
    google_errors.GatewayTimeout,
    google_errors.ResourceExhausted,
    google_errors.RetryError,
    google_errors.ServiceUnavailable,
    google_errors.TooManyRequests,
)


async def database_unavailable_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.error(
        "Database temporarily unavailable",
        extra={
            "event": "database_unavailable",
            "method": request.method,
            "path": request.url.path,
            "error_type": type(exc).__name__,
        },
    )
    return _error_response(
        request,
        status_code=503,
        code="service_unavailable",
        message="The service is temporarily unavailable. Please try again.",
        headers={"Retry-After": "5"},
    )


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    request_id = getattr(request.state, "request_id", None)
    logger.error(
        "Unhandled exception",
        extra={
            "event": "unhandled_exception",
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "error_type": type(exc).__name__,
        },
        exc_info=(type(exc), exc, exc.__traceback__),
    )
    return _error_response(
        request,
        status_code=500,
        code="internal_server_error",
        message="An unexpected error occurred. Please try again later.",
    )


def create_app(
    settings: Settings | None = None, *, readiness: ReadinessProbe | None = None
) -> FastAPI:
    app_settings = settings or get_settings()
    configure_logging()
    probe = readiness or ReadinessProbe(ping_firestore)
    # Swagger UI, ReDoc and the OpenAPI schema exist only in development.
    docs_enabled = app_settings.env == "development"

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        logger.info(
            "Application starting",
            extra={"event": "application_startup", "environment": app_settings.env},
        )
        yield
        logger.info("Application stopped", extra={"event": "application_shutdown"})

    application = FastAPI(
        title=APP_NAME,
        version=APP_VERSION,
        description=API_DESCRIPTION,
        lifespan=lifespan,
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
        # Runs before each route's own dependencies, so a rate-limited caller is
        # turned away before any token check or database work.
        dependencies=[Depends(general_rate_limit)],
    )
    application.state.limiter = limiter
    application.state.trust_proxy_headers = app_settings.trust_proxy_headers
    application.state.client_ip_header = app_settings.client_ip_header

    # Middleware runs outermost-last-added. Request order, outside in:
    #   RequestLogging -> SecurityHeaders -> CORS -> BodySizeLimit -> routes
    # Logging is outermost so every line (and every error body) carries the
    # request ID; CORS wraps the 413/429 rejections so browsers can read them.
    # Rate limits are checked in dependencies (see app.core.rate_limit).
    # Innermost: product lists and exports are several times smaller compressed.
    application.add_middleware(GZipMiddleware, minimum_size=1000)
    application.add_middleware(
        BodySizeLimitMiddleware, max_bytes=app_settings.max_request_body_bytes
    )

    # CORS is driven entirely by ALLOWED_ORIGINS (no "*" in production, see
    # Settings). Wildcard mode disables credentialed CORS because browsers
    # reject "*" with credentials.
    application.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.allowed_origins,
        allow_credentials="*" not in app_settings.allowed_origins,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept"],
        expose_headers=["X-Request-ID"],
        max_age=600,
    )
    application.add_middleware(SecurityHeadersMiddleware)
    application.add_middleware(RequestLoggingMiddleware)

    application.add_exception_handler(StarletteHTTPException, http_exception_handler)
    application.add_exception_handler(RequestValidationError, validation_exception_handler)
    application.add_exception_handler(ServiceError, service_exception_handler)
    application.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)
    for temporary_error in _TEMPORARY_ERRORS:
        application.add_exception_handler(temporary_error, database_unavailable_handler)
    application.add_exception_handler(Exception, unhandled_exception_handler)

    # Every API route lives under /api/v1 (set VITE_API_URL to <backend>/api/v1);
    # /health and the docs stay at the root.
    for router_module in (products, categories, orders, reviews, analytics):
        application.include_router(router_module.router, prefix=API_PREFIX)
        application.include_router(router_module.admin_router, prefix=API_PREFIX)
    application.include_router(settings_routes.router, prefix=API_PREFIX)
    application.include_router(settings_routes.admin_router, prefix=API_PREFIX)
    application.include_router(uploads.admin_router, prefix=API_PREFIX)
    application.include_router(blacklist.admin_router, prefix=API_PREFIX)

    @application.get(
        "/health",
        response_model=HealthResponse,
        tags=["system"],
        summary="Service health check",
    )
    @limiter.exempt
    async def health_check() -> HealthResponse:
        """Always fast: no database or network call. Use it for platform health checks."""
        return HealthResponse(environment=app_settings.env, version=APP_VERSION)

    @application.get(
        "/ready",
        response_model=ReadyResponse,
        tags=["system"],
        summary="Readiness check (Firestore)",
        responses={503: {"description": "Firestore is unreachable or not configured."}},
    )
    @limiter.exempt
    def readiness_check(request: Request) -> Any:
        """Reads one Firestore document, at most once every 10 seconds."""
        if probe.is_ready():
            return ReadyResponse()
        return _error_response(
            request,
            status_code=503,
            code="not_ready",
            message="Firestore is not reachable.",
        )

    return application


app = create_app()
