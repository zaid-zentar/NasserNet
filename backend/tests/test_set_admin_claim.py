from __future__ import annotations

import importlib.util
from pathlib import Path
from types import ModuleType, SimpleNamespace
from typing import Any

import pytest

SCRIPT_PATH = Path(__file__).resolve().parents[2] / "scripts" / "set_admin_claim.py"


@pytest.fixture(scope="module")
def admin_script() -> ModuleType:
    spec = importlib.util.spec_from_file_location("set_admin_claim_script", SCRIPT_PATH)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_set_admin_claim_looks_up_by_email_and_sets_claim(
    admin_script: ModuleType,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_app = object()
    user = SimpleNamespace(uid="uid-123", email="admin@example.com", custom_claims=None)
    calls: dict[str, Any] = {}

    def fake_get_user_by_email(email: str, app: Any = None) -> SimpleNamespace:
        calls["lookup"] = (email, app)
        return user

    def fake_set_claims(uid: str, claims: dict[str, Any], app: Any = None) -> None:
        calls["set_claims"] = (uid, claims, app)

    monkeypatch.setattr(admin_script, "get_app", lambda: fake_app)
    monkeypatch.setattr(admin_script.auth, "get_user_by_email", fake_get_user_by_email)
    monkeypatch.setattr(admin_script.auth, "set_custom_user_claims", fake_set_claims)

    result = admin_script.set_admin_claim("  admin@example.com  ")

    assert result is user
    assert calls["lookup"] == ("admin@example.com", fake_app)
    assert calls["set_claims"] == ("uid-123", {"admin": True}, fake_app)


def test_set_admin_claim_preserves_existing_custom_claims(
    admin_script: ModuleType,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_app = object()
    user = SimpleNamespace(
        uid="uid-456",
        email="owner@example.com",
        custom_claims={"editor": True, "role": "owner"},
    )
    claims_calls: list[tuple[str, dict[str, Any], Any]] = []

    monkeypatch.setattr(admin_script, "get_app", lambda: fake_app)
    monkeypatch.setattr(
        admin_script.auth,
        "get_user_by_email",
        lambda email, app=None: user,
    )

    def fake_set_claims(uid: str, claims: dict[str, Any], app: Any = None) -> None:
        claims_calls.append((uid, claims, app))

    monkeypatch.setattr(admin_script.auth, "set_custom_user_claims", fake_set_claims)

    admin_script.set_admin_claim("owner@example.com")

    assert claims_calls == [
        ("uid-456", {"editor": True, "role": "owner", "admin": True}, fake_app),
    ]


def test_set_admin_claim_reports_unknown_email(
    admin_script: ModuleType,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(admin_script, "get_app", lambda: object())

    def raise_not_found(email: str, app: Any = None) -> None:
        raise admin_script.auth.UserNotFoundError("User not found")

    monkeypatch.setattr(admin_script.auth, "get_user_by_email", raise_not_found)

    with pytest.raises(LookupError, match="No Firebase Authentication user found"):
        admin_script.set_admin_claim("missing@example.com")


def test_set_admin_claim_rejects_blank_email(admin_script: ModuleType) -> None:
    with pytest.raises(ValueError, match="must not be empty"):
        admin_script.set_admin_claim("   ")


def test_main_prints_success_and_refresh_hint(
    admin_script: ModuleType,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setattr(
        admin_script,
        "set_admin_claim",
        lambda email: SimpleNamespace(uid="uid-789", email=email),
    )

    exit_code = admin_script.main(["admin@example.com"])

    assert exit_code == 0
    output = capsys.readouterr().out
    assert "Granted admin=true to admin@example.com (uid: uid-789)." in output
    assert "sign out and sign in again" in output


def test_main_returns_error_exit_code_for_missing_user(
    admin_script: ModuleType,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    def fake_set_admin_claim(email: str) -> None:
        raise LookupError("No Firebase Authentication user found")

    monkeypatch.setattr(admin_script, "set_admin_claim", fake_set_admin_claim)

    exit_code = admin_script.main(["missing@example.com"])

    assert exit_code == 1
    captured = capsys.readouterr()
    assert captured.out == ""
    assert "Error: No Firebase Authentication user found" in captured.err
