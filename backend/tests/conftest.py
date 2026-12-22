from __future__ import annotations

import os
from collections.abc import Iterator

# Tests never use the real backend/.env credentials: environment variables win
# over the .env file, so blank them before any app module reads the settings.
# Without this, a developer's filled-in .env makes tests reach live Firestore,
# Cloudinary or Telegram.
for _name in (
    "FIREBASE_PROJECT_ID",
    "FIREBASE_CREDENTIALS_JSON",
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_CHAT_ID",
):
    os.environ[_name] = ""

import pytest  # noqa: E402

from app.core.rate_limit import limiter  # noqa: E402
from app.services.dashboard import dashboard_cache  # noqa: E402


@pytest.fixture(autouse=True)
def reset_process_state() -> Iterator[None]:
    """Fresh rate-limit counters and dashboard cache for every test (both are
    process-wide)."""
    limiter.reset()
    dashboard_cache.clear()
    yield
    limiter.reset()
    dashboard_cache.clear()
