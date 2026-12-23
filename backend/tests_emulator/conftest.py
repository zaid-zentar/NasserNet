"""Tests against the real Firestore and Auth emulators.

Not part of the default ``pytest`` run (they need Java). Run them with::

    npm --prefix frontend run test:emulator

Each run works in the offline project ``demo-nassernet``; the variables below make it
impossible to reach a real project.
"""

from __future__ import annotations

import os
from collections.abc import Iterator

import httpx
import pytest

FIRESTORE = os.environ.get("FIRESTORE_EMULATOR_HOST")
AUTH = os.environ.get("FIREBASE_AUTH_EMULATOR_HOST")
if not FIRESTORE or not AUTH:
    pytest.exit("Start the Firebase emulators first: npm --prefix frontend run test:emulator", 2)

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
os.environ["ENV"] = "test"

from fastapi.testclient import TestClient  # noqa: E402

from app.core.firebase import EMULATOR_PROJECT_ID, get_db  # noqa: E402
from app.core.rate_limit import limiter  # noqa: E402
from app.main import app  # noqa: E402
from app.repositories.products import active_products_cache  # noqa: E402
from app.services.dashboard import dashboard_cache  # noqa: E402
from tests.fakes import category_data, product_data, settings_data  # noqa: E402

FIRESTORE_REST = f"http://{FIRESTORE}/v1/projects/{EMULATOR_PROJECT_ID}/databases/(default)"
AUTH_REST = f"http://{AUTH}/identitytoolkit.googleapis.com/v1"


@pytest.fixture(autouse=True)
def clean_store() -> Iterator[None]:
    httpx.delete(
        f"http://{FIRESTORE}/emulator/v1/projects/{EMULATOR_PROJECT_ID}"
        "/databases/(default)/documents",
        timeout=30,
    ).raise_for_status()
    limiter.reset()
    limiter.enabled = False
    dashboard_cache.clear()
    active_products_cache.clear()
    db = get_db()
    db.collection("settings").document("store").set(
        settings_data(deliveryFee=30, freeDeliveryThreshold=5000)
    )
    db.collection("categories").document("audio").set(category_data(slug="audio"))
    db.collection("products").document("buds").set(
        product_data(slug="buds", categoryId="audio", priceAfter=200, stock=5)
    )
    yield
    limiter.enabled = True


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def sign_up(email: str, claims: dict[str, bool]) -> str:
    """Create a user in the Auth emulator and return a fresh ID token."""
    from firebase_admin import auth

    from app.core.firebase import get_app

    password = "emulator-only-password"
    try:
        user = auth.create_user(email=email, password=password, app=get_app())
    except auth.EmailAlreadyExistsError:
        user = auth.get_user_by_email(email, app=get_app())
    auth.set_custom_user_claims(user.uid, claims, app=get_app())
    response = httpx.post(
        f"{AUTH_REST}/accounts:signInWithPassword?key=emulator",
        json={"email": email, "password": password, "returnSecureToken": True},
        timeout=30,
    )
    response.raise_for_status()
    token: str = response.json()["idToken"]
    return token


@pytest.fixture
def admin() -> dict[str, str]:
    return {"Authorization": f"Bearer {sign_up('admin@nassernet.test', {'admin': True})}"}


@pytest.fixture
def customer() -> dict[str, str]:
    return {"Authorization": f"Bearer {sign_up('customer@nassernet.test', {})}"}
