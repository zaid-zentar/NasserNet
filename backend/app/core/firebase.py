from __future__ import annotations

import logging
import os
import threading
from typing import Any

import firebase_admin
from firebase_admin import credentials, firestore
from google.auth.credentials import AnonymousCredentials

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)

# Firebase Admin initializes a process-wide default app. Keep both the app and
# Firestore client behind a re-entrant lock so concurrent first requests cannot
# initialize either one twice.
_lock = threading.RLock()
_app: firebase_admin.App | None = None
_db: firestore.Client | None = None

_MISSING_CREDENTIALS_MESSAGE = (
    "FIREBASE_CREDENTIALS_JSON is not configured. Add the full Firebase "
    "service-account JSON as a single-line string to backend/.env (or the "
    "process environment) before calling get_db()."
)


FIRESTORE_EMULATOR_ENV = "FIRESTORE_EMULATOR_HOST"
AUTH_EMULATOR_ENV = "FIREBASE_AUTH_EMULATOR_HOST"
# Firebase treats "demo-" projects as offline: the SDKs and emulators can never reach
# a real project under this ID, even by mistake.
EMULATOR_PROJECT_ID = "demo-nassernet"


class FirebaseNotConfiguredError(RuntimeError):
    """Firebase credentials are missing, or the emulator variables are unsafe."""


class _EmulatorCredential(credentials.Base):
    """No credential at all: the emulators do not check any."""

    def get_credential(self) -> AnonymousCredentials:
        return AnonymousCredentials()


def using_emulators(settings: Settings) -> bool:
    """True when the Firestore emulator is selected (``FIRESTORE_EMULATOR_HOST``).

    The Auth emulator accepts unsigned tokens, so anyone could be admin. It is
    therefore refused together with the real Firestore, and both are refused outside
    development and tests.
    """
    firestore_host = os.environ.get(FIRESTORE_EMULATOR_ENV)
    auth_host = os.environ.get(AUTH_EMULATOR_ENV)
    if not firestore_host and not auth_host:
        return False
    if settings.env not in ("development", "test"):
        raise FirebaseNotConfiguredError(
            f"{FIRESTORE_EMULATOR_ENV} and {AUTH_EMULATOR_ENV} must not be set when "
            f"ENV={settings.env}."
        )
    if not firestore_host:
        raise FirebaseNotConfiguredError(
            f"{AUTH_EMULATOR_ENV} needs {FIRESTORE_EMULATOR_ENV}: emulator sign-ins must "
            "never open the real database."
        )
    return True


def get_app(settings: Settings | None = None) -> firebase_admin.App:
    """Return the singleton Firebase Admin app, initializing it on first use."""
    global _app

    if _app is not None:
        return _app

    with _lock:
        if _app is not None:
            return _app

        resolved_settings = settings or get_settings()
        if using_emulators(resolved_settings):
            _app = firebase_admin.initialize_app(
                _EmulatorCredential(), {"projectId": EMULATOR_PROJECT_ID}
            )
            logger.warning("Using the Firebase emulators", extra={"event": "firebase_emulator"})
            return _app

        service_account = resolved_settings.firebase_credentials
        if service_account is None:
            raise FirebaseNotConfiguredError(_MISSING_CREDENTIALS_MESSAGE)

        options: dict[str, Any] = {}
        if resolved_settings.firebase_project_id:
            options["projectId"] = resolved_settings.firebase_project_id

        try:
            app = firebase_admin.initialize_app(
                credentials.Certificate(service_account),
                options or None,
            )
        except ValueError as exc:
            # Another part of the process may already have initialized the
            # default app. Reuse it instead of failing on a duplicate init.
            if "already exists" not in str(exc).lower():
                raise
            app = firebase_admin.get_app()

        _app = app
        logger.info(
            "Firebase Admin initialized",
            extra={
                "event": "firebase_initialized",
                "project_id": service_account.get("project_id")
                or resolved_settings.firebase_project_id,
            },
        )
        return app


def get_db() -> firestore.Client:
    """Return the singleton Firestore client for the Firebase Admin app."""
    global _db

    if _db is not None:
        return _db

    with _lock:
        if _db is not None:
            return _db
        _db = firestore.client(app=get_app())
        return _db


READY_TIMEOUT_SECONDS = 3.0


def ping_firestore(timeout: float = READY_TIMEOUT_SECONDS) -> None:
    """Raise unless Firestore answers: one small document read (``settings/store``).

    Billed as one read, so ``/ready`` caches its answer for a few seconds and
    platform health checks should use ``/health`` instead.
    """
    # Without retry=None the client library retries for minutes and ignores ``timeout``.
    get_db().collection("settings").document("store").get(retry=None, timeout=timeout)
