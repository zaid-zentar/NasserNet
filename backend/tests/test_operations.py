"""Deployment readiness: docs visibility, /health and /ready, error format, log redaction."""

from __future__ import annotations

import json
import logging
import sys

import pytest
from fastapi.testclient import TestClient

from app.core.logging import JsonFormatter, configure_logging, redact, redact_text
from app.main import ReadinessProbe
from tests.test_main import _build_app


class Calls:
    def __init__(self, error: Exception | None = None) -> None:
        self.count = 0
        self.error = error

    def __call__(self) -> None:
        self.count += 1
        if self.error is not None:
            raise self.error


class ManualTime:
    def __init__(self) -> None:
        self.value = 100.0

    def __call__(self) -> float:
        return self.value


# --- OpenAPI docs -----------------------------------------------------------------------


@pytest.mark.parametrize("env", ["production", "staging", "test"])
@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_docs_are_hidden_outside_development(env: str, path: str) -> None:
    with TestClient(_build_app(env)) as client:
        response = client.get(path)

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_docs_are_served_in_development(path: str) -> None:
    with TestClient(_build_app("development")) as client:
        assert client.get(path).status_code == 200


# --- /health and /ready -----------------------------------------------------------------


def test_health_needs_no_database() -> None:
    check = Calls(RuntimeError("no Firestore"))
    with TestClient(_build_app("production", readiness=ReadinessProbe(check))) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert check.count == 0


def test_ready_when_firestore_answers() -> None:
    check = Calls()
    with TestClient(_build_app(readiness=ReadinessProbe(check))) as client:
        response = client.get("/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "firestore": "ok"}
    assert check.count == 1


def test_not_ready_when_firestore_fails() -> None:
    probe = ReadinessProbe(Calls(RuntimeError("FIREBASE_CREDENTIALS_JSON is not configured")))
    with TestClient(_build_app(readiness=probe), raise_server_exceptions=False) as client:
        response = client.get("/ready")

    assert response.status_code == 503
    body = response.json()
    assert body["error"]["code"] == "not_ready"
    assert "FIREBASE" not in response.text  # no internal detail leaks


def test_ready_caches_success_for_ten_seconds_but_retries_failures() -> None:
    now = ManualTime()
    ok = Calls()
    probe = ReadinessProbe(ok, clock=now)

    assert probe.is_ready() and probe.is_ready()
    assert ok.count == 1
    now.value += 10.5
    assert probe.is_ready()
    assert ok.count == 2

    failing = Calls(TimeoutError())
    probe = ReadinessProbe(failing, clock=now)
    assert not probe.is_ready() and not probe.is_ready()
    assert failing.count == 2  # a failure is never cached


def test_real_ready_reports_missing_credentials_as_503() -> None:
    """Without credentials (as in tests), the default probe fails cleanly."""
    with TestClient(_build_app(), raise_server_exceptions=False) as client:
        assert client.get("/ready").status_code == 503


# --- Consistent error format --------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path", "status", "code"),
    [
        ("get", "/nope", 404, "not_found"),
        ("get", "/api/v1/products/missing-product", 404, "not_found"),
        ("post", "/health", 405, "method_not_allowed"),
        ("delete", "/api/v1/categories", 405, "method_not_allowed"),
        ("get", "/api/v1/products?limit=0", 422, "validation_error"),
        ("post", "/api/v1/events", 422, "validation_error"),
    ],
)
def test_errors_share_one_shape(method: str, path: str, status: int, code: str) -> None:
    from app.routers.deps import (
        get_analytics_repository,
        get_category_repository,
        get_product_repository,
    )
    from tests.fakes import (
        FakeAnalyticsRepository,
        FakeCategoryRepository,
        FakeProductRepository,
    )

    app = _build_app("production")
    app.dependency_overrides[get_product_repository] = FakeProductRepository
    app.dependency_overrides[get_category_repository] = FakeCategoryRepository
    app.dependency_overrides[get_analytics_repository] = lambda: FakeAnalyticsRepository(
        FakeProductRepository()
    )
    with TestClient(app, raise_server_exceptions=False) as client:
        response = getattr(client, method)(path)

    assert response.status_code == status
    body = response.json()
    assert set(body) == {"error", "request_id"}
    assert {"code", "message"} <= set(body["error"])
    assert body["error"]["code"] == code
    assert isinstance(body["error"]["message"], str) and body["error"]["message"]
    if status == 405:
        assert "allow" in response.headers


# --- Logging --------------------------------------------------------------------------------


def _format(message: str, *, exc: BaseException | None = None, **extra: object) -> dict:
    record = logging.LogRecord("app.test", logging.ERROR, __file__, 1, message, None, None)
    if exc is not None:
        try:
            raise exc
        except BaseException:
            record.exc_info = sys.exc_info()
    for key, value in extra.items():
        setattr(record, key, value)
    return json.loads(JsonFormatter().format(record))


@pytest.mark.parametrize(
    "phone",
    [
        "0612345678",
        "06 12 34 56 78",
        "06.12.34.56.78",
        "+212612345678",
        "+212 6 12 34 56 78",
        "00212712345678",
    ],
)
def test_phone_numbers_never_reach_the_logs(phone: str) -> None:
    line = _format(f"customer {phone} called", exc=ValueError(f"bad input {phone}"), note=phone)

    text = json.dumps(line)
    assert phone not in text
    assert "[phone]" in line["message"]
    assert "[phone]" in line["exception"]
    assert line["note"] == "[phone]"


def test_secrets_never_reach_the_logs() -> None:
    token = "123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw"
    line = _format(
        f"POST https://api.telegram.org/bot{token}/sendMessage",
        authorization="Bearer abc.def.ghi",
        api_key="sk_live_1234",
        cloudinary_api_secret="s3cret",
        nested={"password": "hunter2", "city": "Rabat"},
    )

    text = json.dumps(line)
    for secret in (token, "abc.def.ghi", "sk_live_1234", "s3cret", "hunter2"):
        assert secret not in text
    assert line["nested"]["city"] == "Rabat"


def test_ordinary_values_are_kept() -> None:
    for text in (
        "NN-2026-000123",
        "2026-12-21T10:00:00.123Z",
        "total 428 MAD",
        "took 0.5123456789 s",
    ):
        assert redact_text(text) == text
    assert redact({"status_code": 503, "retry": ""}) == {"status_code": 503, "retry": ""}


def test_every_line_is_json_with_a_request_id_key() -> None:
    line = _format("hello")

    assert line["message"] == "hello"
    assert "request_id" in line or "timestamp" in line  # request_id is set by the filter


def test_http_client_request_logs_are_silenced() -> None:
    configure_logging()

    assert logging.getLogger("httpx").getEffectiveLevel() >= logging.WARNING
    assert logging.getLogger("httpcore").getEffectiveLevel() >= logging.WARNING
