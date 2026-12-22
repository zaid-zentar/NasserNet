from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import pytest
from google.auth.credentials import AnonymousCredentials
from google.cloud import firestore

from app.core import firebase as firebase_module
from app.core.config import Settings

SERVICE_ACCOUNT: dict[str, Any] = {
    "type": "service_account",
    "project_id": "nassernet-test",
    "private_key_id": "test-key-id",
    "private_key": "-----BEGIN PRIVATE KEY-----\ntest\n-----END PRIVATE KEY-----\n",
    "client_email": "firebase-adminsdk@nassernet-test.iam.gserviceaccount.com",
}


@pytest.fixture(autouse=True)
def reset_firebase_singletons() -> Iterator[None]:
    firebase_module._app = None
    firebase_module._db = None
    yield
    firebase_module._app = None
    firebase_module._db = None


def _settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "_env_file": None,
        "firebase_project_id": "nassernet-test",
        "firebase_credentials_json": json.dumps(SERVICE_ACCOUNT),
    }
    values.update(overrides)
    return Settings(**values)


def test_get_db_initializes_firebase_and_firestore_only_once(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = _settings()
    monkeypatch.setattr(firebase_module, "get_settings", lambda: settings)

    fake_app = SimpleNamespace(name="[DEFAULT]")
    fake_db = object()
    certificate_calls: list[dict[str, Any]] = []
    initialize_calls: list[tuple[Any, dict[str, Any] | None]] = []
    client_calls: list[Any] = []

    def fake_certificate(data: dict[str, Any]) -> str:
        certificate_calls.append(data)
        return "fake-certificate"

    def fake_initialize_app(
        credential: Any, options: dict[str, Any] | None = None
    ) -> SimpleNamespace:
        initialize_calls.append((credential, options))
        return fake_app

    def fake_client(app: Any = None) -> object:
        client_calls.append(app)
        return fake_db

    monkeypatch.setattr(firebase_module.credentials, "Certificate", fake_certificate)
    monkeypatch.setattr(firebase_module.firebase_admin, "initialize_app", fake_initialize_app)
    monkeypatch.setattr(firebase_module.firestore, "client", fake_client)

    assert firebase_module.get_db() is fake_db
    assert firebase_module.get_db() is fake_db
    assert firebase_module.get_app() is fake_app
    assert firebase_module.get_app() is fake_app

    assert certificate_calls == [SERVICE_ACCOUNT]
    assert initialize_calls == [("fake-certificate", {"projectId": "nassernet-test"})]
    assert client_calls == [fake_app]


def test_initialize_omits_project_option_when_project_id_is_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = _settings(firebase_project_id=None)
    monkeypatch.setattr(firebase_module, "get_settings", lambda: settings)

    fake_app = object()
    initialize_calls: list[tuple[Any, dict[str, Any] | None]] = []

    def fake_initialize_app(credential: Any, options: dict[str, Any] | None = None) -> object:
        initialize_calls.append((credential, options))
        return fake_app

    monkeypatch.setattr(firebase_module.credentials, "Certificate", lambda data: "cert")
    monkeypatch.setattr(firebase_module.firebase_admin, "initialize_app", fake_initialize_app)

    assert firebase_module.get_app() is fake_app
    assert initialize_calls == [("cert", None)]


def test_get_db_without_firebase_credentials_fails_with_clear_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = _settings(firebase_credentials_json=None)
    monkeypatch.setattr(firebase_module, "get_settings", lambda: settings)
    initialized = False

    def fake_initialize_app(*args: Any, **kwargs: Any) -> None:
        nonlocal initialized
        initialized = True

    monkeypatch.setattr(firebase_module.firebase_admin, "initialize_app", fake_initialize_app)

    with pytest.raises(RuntimeError, match="FIREBASE_CREDENTIALS_JSON is not configured"):
        firebase_module.get_db()

    assert initialized is False


def test_existing_default_firebase_app_is_reused(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = _settings()
    monkeypatch.setattr(firebase_module, "get_settings", lambda: settings)

    existing_app = object()
    monkeypatch.setattr(firebase_module.credentials, "Certificate", lambda data: "cert")

    def fake_initialize_app(*args: Any, **kwargs: Any) -> None:
        raise ValueError("The default Firebase app already exists.")

    monkeypatch.setattr(firebase_module.firebase_admin, "initialize_app", fake_initialize_app)
    monkeypatch.setattr(firebase_module.firebase_admin, "get_app", lambda: existing_app)

    assert firebase_module.get_app() is existing_app


def test_unrelated_firebase_initialization_error_is_not_swallowed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = _settings()
    monkeypatch.setattr(firebase_module, "get_settings", lambda: settings)
    monkeypatch.setattr(firebase_module.credentials, "Certificate", lambda data: "cert")

    def fake_initialize_app(*args: Any, **kwargs: Any) -> None:
        raise ValueError("invalid credential options")

    monkeypatch.setattr(firebase_module.firebase_admin, "initialize_app", fake_initialize_app)

    with pytest.raises(ValueError, match="invalid credential options"):
        firebase_module.get_app()


def test_ping_gives_up_quickly_when_firestore_is_unreachable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The real client library, on a closed port: its own retries must not keep /ready waiting."""
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:1")
    firebase_module._db = firestore.Client(
        project=firebase_module.EMULATOR_PROJECT_ID, credentials=AnonymousCredentials()
    )
    errors: list[Exception] = []

    def ping() -> None:
        try:
            firebase_module.ping_firestore(timeout=1.0)
        except Exception as exc:
            errors.append(exc)

    # In a daemon thread, so a regression fails here instead of blocking the suite.
    thread = threading.Thread(target=ping, daemon=True)
    thread.start()
    thread.join(timeout=15)

    assert not thread.is_alive(), "still retrying after 15 seconds"
    assert len(errors) == 1
