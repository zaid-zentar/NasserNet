"""Every admin route is guarded, bad IDs never reach Firestore, outages are 503s, and
the emulator can never be mixed with a real project."""

from __future__ import annotations

import importlib.util
import json
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from types import ModuleType
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from google.api_core import exceptions as google_errors

from app.core import firebase as firebase_module
from app.core import security
from app.core.config import Settings
from app.repositories import (
    FirestoreOrderRepository,
    FirestoreProductRepository,
    FirestoreReviewRepository,
    InvalidCursorError,
    OrderFilters,
)
from app.repositories.firestore import TransactionContentionError, run_in_transaction
from app.routers import deps as deps_module
from app.routers.deps import get_catalog_service
from app.utils.ids import is_document_id
from tests.test_main import _build_app

BAD_IDS = ["a/b", "a/b/c", "__x__", "..", ".", "", "x" * 129, "é"]


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    def fake_verify(token: str) -> dict[str, Any]:
        if token == "customer":
            return {"uid": "u1", "admin": "true"}  # a string is not the claim
        raise security.auth.InvalidIdTokenError("bad token")

    monkeypatch.setattr(security, "verify_id_token", fake_verify)
    with TestClient(_build_app(), raise_server_exceptions=False) as test_client:
        yield test_client


def test_every_admin_route_answers_401_and_403(client: TestClient) -> None:
    """Built from the live schema, so a new admin route without the guard fails here."""
    spec = client.get("/openapi.json").json()
    routes = [
        (method.upper(), path.replace("{", "").replace("}", ""))
        for path, item in spec["paths"].items()
        if "/admin" in path
        for method in item
    ]
    assert len(routes) >= 25
    for method, path in routes:
        assert client.request(method, path).status_code == 401, (method, path)
        customer = client.request(method, path, headers={"Authorization": "Bearer customer"})
        assert customer.status_code == 403, (method, path)


@pytest.mark.parametrize("bad", BAD_IDS)
def test_bad_ids_never_reach_firestore(bad: str) -> None:
    assert not is_document_id(bad)
    db = MagicMock()
    assert FirestoreProductRepository(db).get(bad) is None
    assert FirestoreOrderRepository(db).get(bad) is None
    assert FirestoreReviewRepository(db).get(bad) is None
    if bad:
        with pytest.raises(InvalidCursorError):
            list(FirestoreOrderRepository(db).iter_orders(OrderFilters(), after_id=bad))
        with pytest.raises(InvalidCursorError):
            list(FirestoreReviewRepository(db).iter_approved_for_product("p", after_id=bad))
    assert not db.collection.return_value.document.called


@pytest.mark.parametrize("bad", ["a/b", "__x__", ".."])
def test_bad_product_ids_are_a_422(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, bad: str
) -> None:
    db = MagicMock()
    monkeypatch.setattr(deps_module, "get_db", lambda: db)
    order = {
        "items": [{"productId": bad, "qty": 1}],
        "customer": {
            "fullName": "Test Client",
            "phone": "0612345678",
            "city": "Rabat",
            "address": "12 Rue Hassan II",
        },
        "lang": "fr",
    }
    assert client.post("/api/v1/orders", json=order).status_code == 422
    events = {
        "sessionId": "a" * 32,
        "lang": "fr",
        "events": [{"type": "product_view", "productId": bad}],
    }
    assert client.post("/api/v1/events", json=events).status_code == 422
    assert not db.transaction.called


@pytest.mark.parametrize(
    "error",
    [
        google_errors.ServiceUnavailable("10.0.0.1 is down"),
        google_errors.DeadlineExceeded("slow"),
        google_errors.RetryError("gave up", cause=Exception("x")),
        TransactionContentionError("busy"),
        firebase_module.FirebaseNotConfiguredError("FIREBASE_CREDENTIALS_JSON is missing"),
    ],
)
def test_database_trouble_is_a_503_without_internals(error: Exception) -> None:
    def broken() -> Any:
        raise error

    app = _build_app()
    app.dependency_overrides[get_catalog_service] = broken
    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/v1/products")

    assert response.status_code == 503
    assert response.headers["retry-after"] == "5"
    assert response.json()["error"]["code"] == "service_unavailable"
    assert str(error) not in response.text


def test_a_database_bug_stays_a_500_without_internals() -> None:
    def broken() -> Any:
        raise google_errors.FailedPrecondition("create the index at https://console...")

    app = _build_app()
    app.dependency_overrides[get_catalog_service] = broken
    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/v1/products")
    assert response.status_code == 500
    assert "console" not in response.text


def test_contention_is_told_apart_from_other_value_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.repositories import firestore as module

    def exhausted(_fn: Any) -> Any:
        def call(_transaction: Any) -> Any:
            raise ValueError("Failed to commit") from google_errors.Aborted("contention")

        return call

    monkeypatch.setattr(module, "transactional", exhausted)
    with pytest.raises(TransactionContentionError):
        run_in_transaction(MagicMock(), lambda tx: None)

    def plain(_transaction: Any) -> Any:
        raise ValueError("a bug")

    monkeypatch.setattr(module, "transactional", lambda fn: fn)
    with pytest.raises(ValueError, match="a bug"):
        run_in_transaction(MagicMock(), plain)


# --- Emulators --------------------------------------------------------------------------


def _settings(env: str = "test") -> Settings:
    return Settings(_env_file=None, env=env)


def test_auth_emulator_alone_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    """It accepts unsigned tokens: with the real Firestore, anyone would be admin."""
    monkeypatch.delenv("FIRESTORE_EMULATOR_HOST", raising=False)
    monkeypatch.setenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099")
    with pytest.raises(firebase_module.FirebaseNotConfiguredError):
        firebase_module.using_emulators(_settings())


@pytest.mark.parametrize("env", ["production", "staging"])
def test_emulators_are_refused_outside_development(
    monkeypatch: pytest.MonkeyPatch, env: str
) -> None:
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080")
    with pytest.raises(firebase_module.FirebaseNotConfiguredError):
        firebase_module.using_emulators(_settings(env))


def test_emulator_uses_the_offline_project_and_no_credentials(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080")
    monkeypatch.setattr(firebase_module, "_app", None)
    calls: list[tuple[Any, Any]] = []
    monkeypatch.setattr(
        firebase_module.firebase_admin, "initialize_app", lambda c, o: calls.append((c, o))
    )
    real = Settings(
        _env_file=None,
        env="development",
        firebase_project_id="real-store",
        firebase_credentials_json=json.dumps({"project_id": "real-store"}),
    )
    firebase_module.get_app(real)
    ((credential, options),) = calls
    assert options == {"projectId": "demo-nassernet"}
    assert isinstance(credential, firebase_module._EmulatorCredential)


# --- Seed script -------------------------------------------------------------------------


@pytest.fixture(scope="module")
def seed() -> ModuleType:
    path = Path(__file__).resolve().parents[2] / "scripts" / "seed.py"
    spec = importlib.util.spec_from_file_location("seed_script", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_seed_data_is_valid_and_invents_no_reviews(seed: ModuleType) -> None:
    data = seed.load_data()
    categories = seed.category_documents(data)
    products = seed.product_documents(data, datetime(2026, 12, 22, tzinfo=UTC))
    assert seed.settings_document(data)["storeName"] == "NasserNet"
    assert categories and products
    for product in products.values():
        assert product["categoryId"] in categories
        assert (product["soldCount"], product["ratingCount"]) == (0, 0)
        assert set(product["boughtTogether"]) <= set(products)


@pytest.mark.parametrize(
    ("argv", "configured"),
    [
        ([], "store"),
        (["--project", "other"], "store"),
        (["--project", "store", "--emulator-users"], "store"),
    ],
)
def test_seed_refuses_a_real_project_that_was_not_named(
    seed: ModuleType, argv: list[str], configured: str
) -> None:
    with pytest.raises(seed.SeedError):
        seed.check_target(seed.parse_args(argv), emulators=False, configured=configured)


def test_seed_accepts_the_named_project_and_the_emulators(seed: ModuleType) -> None:
    seed.check_target(seed.parse_args(["--project", "store"]), emulators=False, configured="store")
    seed.check_target(seed.parse_args(["--emulator-users"]), emulators=True, configured=None)
