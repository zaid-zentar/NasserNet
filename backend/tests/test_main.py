from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import APP_VERSION, create_app

ALLOWED_ORIGIN = "https://shop.example.com"


def _build_app(env: str = "development", **kwargs: Any) -> FastAPI:
    """The app with test settings. ``development`` keeps the OpenAPI docs on, which
    several tests read; pass another ``env`` to test production behaviour."""
    settings = Settings(
        _env_file=None,
        env=env,
        allowed_origins=[ALLOWED_ORIGIN],
        firebase_credentials_json=None,
    )
    return create_app(settings, **kwargs)


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(_build_app(), raise_server_exceptions=False) as test_client:
        yield test_client


def test_health_check(client: TestClient) -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "environment": "development",
        "version": APP_VERSION,
    }
    assert response.headers["content-type"].startswith("application/json")
    assert response.headers["x-request-id"]


def test_swagger_docs_and_openapi_are_available(client: TestClient) -> None:
    docs_response = client.get("/docs")
    assert docs_response.status_code == 200
    assert "Swagger UI" in docs_response.text

    schema_response = client.get("/openapi.json")
    assert schema_response.status_code == 200
    schema = schema_response.json()
    assert schema["info"]["title"] == "NasserNet API"
    assert "/health" in schema["paths"]


def test_cors_allows_configured_origin(client: TestClient) -> None:
    response = client.get("/health", headers={"Origin": ALLOWED_ORIGIN})

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert response.headers["access-control-allow-credentials"] == "true"
    assert "X-Request-ID" in response.headers["access-control-expose-headers"]


def test_cors_preflight_allows_configured_origin(client: TestClient) -> None:
    response = client.options(
        "/health",
        headers={
            "Origin": ALLOWED_ORIGIN,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization, Content-Type",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert "GET" in response.headers["access-control-allow-methods"]


def test_cors_rejects_unconfigured_origin(client: TestClient) -> None:
    response = client.get("/health", headers={"Origin": "https://evil.example"})

    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers


def test_request_id_is_preserved_when_valid(client: TestClient) -> None:
    response = client.get("/health", headers={"X-Request-ID": "req-12345"})

    assert response.headers["x-request-id"] == "req-12345"


def test_invalid_request_id_is_replaced(client: TestClient) -> None:
    response = client.get("/health", headers={"X-Request-ID": "invalid id with spaces"})

    assert response.headers["x-request-id"] != "invalid id with spaces"
    assert len(response.headers["x-request-id"]) == 32


def test_not_found_returns_clean_json_error(client: TestClient) -> None:
    response = client.get("/does-not-exist")

    assert response.status_code == 404
    body = response.json()
    assert body["error"] == {
        "code": "not_found",
        "message": "Not Found",
        "details": None,
    }
    assert body["request_id"]


def test_http_exception_returns_clean_json_error_and_preserves_headers() -> None:
    application = _build_app()

    @application.get("/_test/conflict")
    async def conflict() -> None:
        raise HTTPException(
            status_code=409,
            detail="Product already exists",
            headers={"X-Error-Source": "test"},
        )

    with TestClient(application, raise_server_exceptions=False) as client:
        response = client.get("/_test/conflict")

    assert response.status_code == 409
    assert response.headers["x-error-source"] == "test"
    assert response.json()["error"] == {
        "code": "conflict",
        "message": "Product already exists",
        "details": None,
    }


def test_validation_error_returns_clean_json_error() -> None:
    application = _build_app()

    @application.get("/_test/validate")
    async def validate(count: int) -> dict[str, int]:
        return {"count": count}

    with TestClient(application, raise_server_exceptions=False) as client:
        response = client.get("/_test/validate", params={"count": "abc"})

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert error["message"] == "Request validation failed."
    assert error["details"][0]["field"] == "query.count"
    assert error["details"][0]["type"] == "int_parsing"


def test_unhandled_exception_returns_generic_json_error_without_leaking_details() -> None:
    application = _build_app()

    @application.get("/_test/boom")
    async def boom() -> None:
        raise RuntimeError("sensitive database password")

    with TestClient(application, raise_server_exceptions=False) as client:
        response = client.get("/_test/boom")

    assert response.status_code == 500
    assert response.headers["content-type"].startswith("application/json")
    body = response.json()
    assert body["error"] == {
        "code": "internal_server_error",
        "message": "An unexpected error occurred. Please try again later.",
        "details": None,
    }
    assert body["request_id"]
    assert "sensitive database password" not in response.text
    assert "RuntimeError" not in response.text
