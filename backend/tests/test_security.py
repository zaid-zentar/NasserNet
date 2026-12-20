from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import Any

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from firebase_admin import auth
from firebase_admin.exceptions import UnknownError

from app.core import security
from app.core.security import AuthenticatedUser, get_current_user, require_admin
from tests.test_main import _build_app

AUTH = {"Authorization": "Bearer token-123"}


def _app() -> FastAPI:
    application = _build_app()

    @application.get("/_test/me")
    def me(user: AuthenticatedUser = Depends(get_current_user)) -> dict[str, Any]:  # noqa: B008
        return {"uid": user.uid, "isAdmin": user.is_admin}

    @application.get("/_test/admin", dependencies=[Depends(require_admin)])
    def admin_only() -> dict[str, bool]:
        return {"ok": True}

    return application


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(_app(), raise_server_exceptions=False) as test_client:
        yield test_client


@pytest.fixture
def set_verifier(monkeypatch: pytest.MonkeyPatch) -> Callable[[Any], list[str]]:
    """Replace token verification with ``result`` (claims dict or exception to raise)."""

    def install(result: Any) -> list[str]:
        seen: list[str] = []

        def fake_verify(token: str) -> dict[str, Any]:
            seen.append(token)
            if isinstance(result, Exception):
                raise result
            return dict(result)

        monkeypatch.setattr(security, "verify_id_token", fake_verify)
        return seen

    return install


def test_missing_token_is_401(client: TestClient) -> None:
    response = client.get("/_test/admin")

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert response.json()["error"]["code"] == "unauthorized"


def test_non_bearer_scheme_is_401(client: TestClient) -> None:
    response = client.get("/_test/admin", headers={"Authorization": "Basic abc"})

    assert response.status_code == 401


@pytest.mark.parametrize(
    "error",
    [
        auth.InvalidIdTokenError("bad"),
        auth.ExpiredIdTokenError("expired", cause=None),
        auth.RevokedIdTokenError("revoked"),
        auth.UserDisabledError("disabled"),
        ValueError("malformed"),
    ],
)
def test_rejected_tokens_are_401(
    client: TestClient, set_verifier: Callable[[Any], list[str]], error: Exception
) -> None:
    set_verifier(error)

    response = client.get("/_test/admin", headers=AUTH)

    assert response.status_code == 401
    assert response.json()["error"]["message"] == "Invalid or expired token."


def test_firebase_outage_is_503(
    client: TestClient, set_verifier: Callable[[Any], list[str]]
) -> None:
    set_verifier(auth.CertificateFetchError("down", cause=None))

    response = client.get("/_test/admin", headers=AUTH)

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "service_unavailable"

    set_verifier(UnknownError("lookup failed"))
    assert client.get("/_test/admin", headers=AUTH).status_code == 503


def test_signed_in_user_without_admin_claim_is_403(
    client: TestClient, set_verifier: Callable[[Any], list[str]]
) -> None:
    seen = set_verifier({"uid": "user-1", "email": "a@example.com"})

    assert client.get("/_test/me", headers=AUTH).json() == {"uid": "user-1", "isAdmin": False}
    response = client.get("/_test/admin", headers=AUTH)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"
    assert seen == ["token-123", "token-123"]


@pytest.mark.parametrize("claim", ["true", 1, "yes"])
def test_admin_claim_must_be_boolean_true(
    client: TestClient, set_verifier: Callable[[Any], list[str]], claim: Any
) -> None:
    set_verifier({"uid": "user-1", "admin": claim})

    assert client.get("/_test/admin", headers=AUTH).status_code == 403


def test_admin_is_allowed(client: TestClient, set_verifier: Callable[[Any], list[str]]) -> None:
    set_verifier({"uid": "admin-1", "admin": True})

    response = client.get("/_test/admin", headers=AUTH)

    assert response.status_code == 200
    assert response.json() == {"ok": True}


def test_verify_id_token_checks_revocation(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[dict[str, Any]] = []
    fake_app = object()
    monkeypatch.setattr(security, "get_app", lambda: fake_app)

    def fake_verify(token: str, **kwargs: Any) -> dict[str, Any]:
        calls.append({"token": token, **kwargs})
        return {"uid": "u"}

    monkeypatch.setattr(security.auth, "verify_id_token", fake_verify)

    assert security.verify_id_token("tok") == {"uid": "u"}
    assert calls == [{"token": "tok", "app": fake_app, "check_revoked": True}]
