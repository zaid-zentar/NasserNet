from __future__ import annotations

import logging
import threading
from typing import Any

import firebase_admin
from firebase_admin import credentials, firestore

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


def get_app(settings: Settings | None = None) -> firebase_admin.App:
    """Return the singleton Firebase Admin app, initializing it on first use."""
    global _app

    if _app is not None:
        return _app

    with _lock:
        if _app is not None:
            return _app

        resolved_settings = settings or get_settings()
        service_account = resolved_settings.firebase_credentials
        if service_account is None:
            raise RuntimeError(_MISSING_CREDENTIALS_MESSAGE)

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
    get_db().collection("settings").document("store").get(timeout=timeout)
