"""The real API for the Playwright tests and `npm run demo`, never on a real project.

``python -m tests.e2e_server`` (from ``backend/``) serves the app on port 8100 with the
seed data. Only the storage differs from production:

- default: the in-memory repositories of ``tests/fakes.py`` (no Java needed);
- ``E2E_STORE=firestore``: the Firestore emulator on 127.0.0.1:8080.

Sign-in always goes through the Firebase Auth emulator on 127.0.0.1:9099.
"""

from __future__ import annotations

import os
import sys
import threading
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

# Set before the app reads its settings: these win over backend/.env.
os.environ.update(
    {
        "ENV": "test",
        "ALLOWED_ORIGINS": os.environ.get("E2E_ORIGIN", "http://127.0.0.1:5181"),
        "FIRESTORE_EMULATOR_HOST": "127.0.0.1:8080",
        "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099",
        "FIREBASE_PROJECT_ID": "",
        "FIREBASE_CREDENTIALS_JSON": "",
        "CLOUDINARY_CLOUD_NAME": "e2e",
        "CLOUDINARY_API_KEY": "e2e",
        "CLOUDINARY_API_SECRET": "not-a-secret",
        "TELEGRAM_BOT_TOKEN": "",
        "TELEGRAM_CHAT_ID": "",
        # The suite places many orders from one address; tests/ covers the limits.
        "RATE_LIMIT_ENABLED": "false",
    }
)
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))

import seed  # noqa: E402
import uvicorn  # noqa: E402
from firebase_admin.exceptions import FirebaseError  # noqa: E402
from google.auth.exceptions import TransportError  # noqa: E402

from app.core.firebase import get_app, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.routers import deps  # noqa: E402
from tests import fakes  # noqa: E402

PORT = int(os.environ.get("E2E_PORT", "8100"))


class OneAtATime:
    """Firestore transactions are serializable; the in-memory ones need a lock."""

    lock = threading.RLock()

    def run_transaction(self, work: Callable[[Any], Any]) -> Any:
        with self.lock:
            return super().run_transaction(work)  # type: ignore[misc]


class Orders(OneAtATime, fakes.FakeOrderRepository):
    pass


class Reviews(OneAtATime, fakes.FakeReviewRepository):
    pass


class Analytics(OneAtATime, fakes.FakeAnalyticsRepository):
    pass


def use_memory_store() -> None:
    data = seed.load_data()
    categories = fakes.FakeCategoryRepository()
    categories.docs.update(seed.category_documents(data))
    products = fakes.FakeProductRepository()
    products.docs.update(seed.product_documents(data, datetime.now(UTC)))
    settings = fakes.FakeSettingsRepository(seed.settings_document(data))
    orders = Orders(products)
    reviews = Reviews(products)
    analytics = Analytics(products, orders)
    blacklist = fakes.FakeBlacklistRepository()
    app.dependency_overrides.update(
        {
            deps.get_category_repository: lambda: categories,
            deps.get_product_repository: lambda: products,
            deps.get_settings_repository: lambda: settings,
            deps.get_order_repository: lambda: orders,
            deps.get_review_repository: lambda: reviews,
            deps.get_analytics_repository: lambda: analytics,
            deps.get_blacklist_repository: lambda: blacklist,
        }
    )


def use_firestore_emulator() -> None:
    data = seed.load_data()
    db = get_db()
    for name in ("settings", "categories", "products", "orders", "reviews", "events"):
        db.recursive_delete(db.collection(name))
    for name in ("orderLocks", "counters", "dailyStats", "eventDedupe", "blacklist"):
        db.recursive_delete(db.collection(name))
    seed.create_missing(db, "settings", {"store": seed.settings_document(data)})
    seed.create_missing(db, "categories", seed.category_documents(data))
    seed.create_missing(db, "products", seed.product_documents(data, datetime.now(UTC)))


def create_accounts() -> None:
    for attempt in range(30):
        try:
            return seed.create_emulator_users(get_app())
        except (FirebaseError, TransportError):
            if attempt == 29:
                raise
            time.sleep(1)


if __name__ == "__main__":
    if os.environ.get("E2E_STORE") == "firestore":
        use_firestore_emulator()
    else:
        use_memory_store()
    create_accounts()
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
