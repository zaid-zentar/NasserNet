from __future__ import annotations

import json
import logging
from collections.abc import Iterator

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.core.logging import JsonFormatter, RequestIdFilter
from app.core.middleware import SECURITY_HEADERS
from app.main import create_app
from tests.test_main import ALLOWED_ORIGIN

MAX_BYTES = 1024


def _app() -> FastAPI:
    settings = Settings(
        _env_file=None,
        env="test",
        allowed_origins=[ALLOWED_ORIGIN],
        firebase_credentials_json=None,
        max_request_body_bytes=MAX_BYTES,
    )
    application = create_app(settings)

    @application.post("/_test/echo")
    async def echo(request: Request) -> dict[str, int]:
        return {"bytes": len(await request.body())}

    @application.post("/_test/json")
    def json_body(payload: dict[str, str]) -> dict[str, int]:
        return {"keys": len(payload)}

    return application


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(_app(), raise_server_exceptions=False) as test_client:
        yield test_client


# --- Security headers -------------------------------------------------------


def _assert_security_headers(response: object) -> None:
    headers = response.headers  # type: ignore[attr-defined]
    for name, value in SECURITY_HEADERS.items():
        assert headers[name] == value, name


def test_security_headers_on_success_and_errors(client: TestClient) -> None:
    _assert_security_headers(client.get("/health"))
    _assert_security_headers(client.get("/does-not-exist"))
    _assert_security_headers(client.post("/_test/json", content=b"x" * (MAX_BYTES + 1)))


def test_security_headers_on_cors_preflight(client: TestClient) -> None:
    response = client.options(
        "/health",
        headers={"Origin": ALLOWED_ORIGIN, "Access-Control-Request-Method": "GET"},
    )

    assert response.status_code == 200
    _assert_security_headers(response)


def test_route_can_override_a_security_header() -> None:
    application = _app()

    @application.get("/_test/framable")
    def framable() -> object:
        from fastapi.responses import JSONResponse

        return JSONResponse({}, headers={"X-Frame-Options": "SAMEORIGIN"})

    with TestClient(application) as client:
        assert client.get("/_test/framable").headers["x-frame-options"] == "SAMEORIGIN"


# --- CORS -------------------------------------------------------------------


def test_wildcard_origin_is_rejected_in_production() -> None:
    with pytest.raises(ValidationError, match="cannot contain"):
        Settings(_env_file=None, env="production", allowed_origins="*")


def test_explicit_origins_are_allowed_in_production() -> None:
    settings = Settings(_env_file=None, env="production", allowed_origins=ALLOWED_ORIGIN)

    assert settings.allowed_origins == [ALLOWED_ORIGIN]


def test_cors_preflight_rejects_unknown_origin(client: TestClient) -> None:
    response = client.options(
        "/health",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


# --- Request size -----------------------------------------------------------


def test_body_at_the_limit_is_accepted(client: TestClient) -> None:
    response = client.post("/_test/echo", content=b"x" * MAX_BYTES)

    assert response.status_code == 200
    assert response.json() == {"bytes": MAX_BYTES}


def test_declared_oversized_body_is_rejected_before_the_route(client: TestClient) -> None:
    response = client.post(
        "/_test/echo",
        content=b"x" * (MAX_BYTES + 1),
        headers={"Origin": ALLOWED_ORIGIN},
    )

    assert response.status_code == 413
    body = response.json()
    assert body["error"]["code"] == "payload_too_large"
    assert body["request_id"] == response.headers["x-request-id"]
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN


@pytest.mark.parametrize("path", ["/_test/echo", "/_test/json"])
def test_streamed_oversized_body_is_cut_off(client: TestClient, path: str) -> None:
    chunks = iter([b"x" * 600, b"x" * 600])  # no Content-Length: sent chunked

    response = client.post(path, content=chunks)

    assert response.status_code == 413
    assert response.json()["error"]["code"] == "payload_too_large"


def test_default_limit_is_one_mebibyte() -> None:
    assert Settings(_env_file=None).max_request_body_bytes == 1024 * 1024


def test_limit_must_be_positive() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, max_request_body_bytes=0)


# --- Request ID on every log line ---------------------------------------------


class _ListHandler(logging.Handler):
    def __init__(self) -> None:
        super().__init__()
        self.records: list[logging.LogRecord] = []
        self.addFilter(RequestIdFilter())

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


@pytest.fixture
def captured() -> Iterator[_ListHandler]:
    handler = _ListHandler()
    logger = logging.getLogger("app.test_middleware")
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    yield handler
    logger.removeHandler(handler)


def test_logs_inside_sync_and_async_handlers_carry_the_request_id(
    captured: _ListHandler,
) -> None:
    application = _app()
    logger = logging.getLogger("app.test_middleware")

    @application.get("/_test/log-async")
    async def log_async() -> dict[str, bool]:
        logger.info("from async handler")
        return {"ok": True}

    @application.get("/_test/log-sync")
    def log_sync() -> dict[str, bool]:  # runs in the thread pool
        logger.info("from sync handler")
        return {"ok": True}

    with TestClient(application) as client:
        async_response = client.get("/_test/log-async")
        sync_response = client.get("/_test/log-sync", headers={"X-Request-ID": "req-sync-1"})

    by_message = {record.getMessage(): record for record in captured.records}
    assert by_message["from async handler"].request_id == async_response.headers["x-request-id"]
    assert by_message["from sync handler"].request_id == "req-sync-1"
    assert sync_response.headers["x-request-id"] == "req-sync-1"


def test_logs_outside_a_request_have_a_null_request_id(captured: _ListHandler) -> None:
    logging.getLogger("app.test_middleware").info("background work")

    record = captured.records[-1]
    assert record.request_id is None
    assert json.loads(JsonFormatter().format(record))["request_id"] is None


def test_configure_logging_installs_the_request_id_filter() -> None:
    _app()  # create_app() calls configure_logging()

    (handler,) = logging.getLogger().handlers
    assert any(isinstance(f, RequestIdFilter) for f in handler.filters)
