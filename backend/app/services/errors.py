from __future__ import annotations


class ServiceError(Exception):
    """Base class for business errors. ``app.main`` maps these to JSON error responses."""

    status_code = 400

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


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
