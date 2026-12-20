"""Firebase ID-token authentication and role checks for FastAPI routes.

Clients send ``Authorization: Bearer <Firebase ID token>``. Admins are users with the
custom claim ``admin=true`` (granted by ``scripts/set_admin_claim.py``).

Usage::

    @router.post("/admin/things", dependencies=[Depends(require_admin)])
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Annotated, Any

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth
from firebase_admin.exceptions import FirebaseError

from app.core.firebase import get_app

logger = logging.getLogger(__name__)

_bearer = HTTPBearer(auto_error=False, description="Firebase ID token")

_UNAUTHORIZED_HEADERS = {"WWW-Authenticate": "Bearer"}

# Token problems the client can fix by signing in again.
_INVALID_TOKEN_ERRORS: tuple[type[Exception], ...] = (
    auth.InvalidIdTokenError,  # also covers ExpiredIdTokenError and RevokedIdTokenError
    auth.UserDisabledError,
    auth.UserNotFoundError,
    ValueError,
)


@dataclass(frozen=True)
class AuthenticatedUser:
    """The caller identified by a verified Firebase ID token."""

    uid: str
    email: str | None = None
    claims: dict[str, Any] = field(default_factory=dict, repr=False)

    @property
    def is_admin(self) -> bool:
        return self.claims.get("admin") is True


def verify_id_token(token: str) -> dict[str, Any]:
    """Verify a Firebase ID token and return its decoded claims.

    ``check_revoked=True`` makes a signed-out or disabled account (or one whose
    refresh tokens were revoked after losing the admin claim) fail immediately
    instead of when the token expires.
    """
    claims: dict[str, Any] = auth.verify_id_token(token, app=get_app(), check_revoked=True)
    return claims


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> AuthenticatedUser:
    """Require a valid Firebase ID token and return the caller."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer token.",
            headers=_UNAUTHORIZED_HEADERS,
        )

    try:
        claims = verify_id_token(credentials.credentials)
    except _INVALID_TOKEN_ERRORS as exc:
        logger.info(
            "Rejected ID token",
            extra={"event": "auth_rejected", "error_type": type(exc).__name__},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
            headers=_UNAUTHORIZED_HEADERS,
        ) from exc
    except FirebaseError as exc:
        # Certificate fetch or user lookup failed on Firebase's side.
        logger.error(
            "Could not verify ID token with Firebase",
            extra={"event": "auth_unavailable", "error_type": type(exc).__name__},
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication is temporarily unavailable.",
        ) from exc

    return AuthenticatedUser(uid=claims["uid"], email=claims.get("email"), claims=claims)


def require_admin(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AuthenticatedUser:
    """Require a signed-in user with the ``admin=true`` custom claim."""
    if not user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required.",
        )
    return user


CurrentUser = Annotated[AuthenticatedUser, Depends(get_current_user)]
AdminUser = Annotated[AuthenticatedUser, Depends(require_admin)]
