from __future__ import annotations

from typing import Any


class ServiceError(Exception):
    """Base class for business errors. ``app.main`` maps these to JSON error responses."""

    status_code = 400
    # Machine-readable ``error.code``; None means the generic code for the status
    # (``conflict`` for 409, ...). Set it where the client must tell errors apart.
    code: str | None = None

    def __init__(self, message: str, *, details: Any = None) -> None:
        super().__init__(message)
        self.message = message
        # Machine-readable context for the client, e.g. which product ran out.
        self.details = details


class NotFoundError(ServiceError):
    status_code = 404


class ConflictError(ServiceError):
    """The request clashes with existing data, e.g. a duplicate slug."""

    status_code = 409


class InvalidRequestError(ServiceError):
    """The request is well-formed but cannot be served, e.g. a stale cursor."""

    status_code = 400


class InvalidReferenceError(ServiceError):
    """A field points at a document that does not exist, e.g. an unknown categoryId."""

    status_code = 422


class BusinessRuleError(ServiceError):
    """The resulting document would break a data-model rule, e.g. priceAfter > priceBefore."""

    status_code = 422


class ServiceUnavailableError(ServiceError):
    """Required configuration or data is missing, e.g. ``settings/store`` not created yet."""

    status_code = 503
