from __future__ import annotations

import json
from collections.abc import Iterator

import pytest
from pydantic import ValidationError

from app.core.config import BACKEND_DIR, Settings

_ENV_VARS = (
    "ENV",
    "ALLOWED_ORIGINS",
    "FIREBASE_PROJECT_ID",
    "FIREBASE_CREDENTIALS_JSON",
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_CHAT_ID",
)


@pytest.fixture(autouse=True)
def clear_settings_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for name in _ENV_VARS:
        monkeypatch.delenv(name, raising=False)
    yield


def test_allowed_origins_parses_and_normalizes_comma_separated_values() -> None:
    settings = Settings(
        _env_file=None,
        env="TEST",
        allowed_origins=(
            "https://shop.example.com/, http://localhost:5173, https://shop.example.com"
        ),
    )

    assert settings.env == "test"
    assert settings.is_production is False
    assert settings.allowed_origins == ["https://shop.example.com", "http://localhost:5173"]


def test_allowed_origins_accepts_wildcard() -> None:
    settings = Settings(_env_file=None, allowed_origins="*")

    assert settings.allowed_origins == ["*"]


@pytest.mark.parametrize(
    "origin",
    ["ftp://example.com", "https://example.com/path", "localhost:5173", "not an origin"],
)
def test_invalid_allowed_origin_is_rejected(origin: str) -> None:
    with pytest.raises(ValidationError, match="Invalid origin in ALLOWED_ORIGINS"):
        Settings(_env_file=None, allowed_origins=origin)


def test_firebase_credentials_json_is_parsed_from_single_line_string() -> None:
    credentials = {
        "type": "service_account",
        "project_id": "demo-project",
        "private_key": "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
    }
    settings = Settings(
        _env_file=None,
        firebase_project_id="demo-project",
        firebase_credentials_json=json.dumps(credentials),
    )

    assert settings.firebase_credentials == credentials
    assert "private_key" not in repr(settings)


def test_invalid_firebase_credentials_json_is_rejected() -> None:
    with pytest.raises(ValidationError, match="FIREBASE_CREDENTIALS_JSON must be valid JSON"):
        Settings(_env_file=None, firebase_credentials_json="{not-json}")

    with pytest.raises(ValidationError, match="must contain a JSON object"):
        Settings(_env_file=None, firebase_credentials_json='["not", "an", "object"]')


def test_env_example_loads_with_placeholder_values() -> None:
    settings = Settings(_env_file=BACKEND_DIR / ".env.example")

    assert settings.env == "development"
    assert settings.allowed_origins == [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    assert settings.firebase_project_id == "your-project-id"
    assert settings.firebase_credentials is not None
    assert settings.firebase_credentials["type"] == "service_account"
    assert settings.cloudinary_cloud_name == "your-cloud-name"
    assert settings.telegram_chat_id == "your-chat-id"
