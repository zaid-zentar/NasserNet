from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any, Literal, Self
from urllib.parse import urlsplit

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]

Environment = Literal["development", "staging", "production", "test"]


class Settings(BaseSettings):
    """Application settings loaded from environment variables (and backend/.env)."""

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    env: Environment = "development"
    allowed_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"]
    )

    firebase_project_id: str | None = None
    firebase_credentials_json: str | None = Field(default=None, repr=False)

    cloudinary_cloud_name: str | None = None
    cloudinary_api_key: str | None = None
    cloudinary_api_secret: str | None = Field(default=None, repr=False)

    telegram_bot_token: str | None = Field(default=None, repr=False)
    telegram_chat_id: str | None = None
    # Send Telegram messages before answering instead of just after. Needed where the
    # host pauses the app once the response is sent (Cloud Run, Vercel).
    notify_before_response: bool = False

    # Largest request body accepted, in bytes (413 above it). 1 MiB fits any JSON
    # order or review many times over; images go to Cloudinary, not through here.
    max_request_body_bytes: int = Field(default=1_048_576, gt=0)

    # Rate limiting (slowapi). "memory://" counts per process; point this at a
    # shared store such as "redis://host:6379" when running several instances.
    rate_limit_enabled: bool = True
    rate_limit_storage_uri: str = "memory://"
    # Read the client IP from X-Forwarded-For. Enable only behind a proxy that
    # sets that header itself (Vercel does), or clients can spoof their IP.
    trust_proxy_headers: bool = False
    # With trust_proxy_headers: a header the host's edge always overwrites with the
    # client IP, such as "CF-Connecting-IP" on Render. It is used when the last
    # X-Forwarded-For entry is one of the host's own proxies.
    client_ip_header: str | None = None

    @property
    def is_production(self) -> bool:
        return self.env == "production"

    @property
    def firebase_credentials(self) -> dict[str, Any] | None:
        """Return the parsed Firebase service-account object, if configured."""
        if not self.firebase_credentials_json:
            return None
        credentials: dict[str, Any] = json.loads(self.firebase_credentials_json)
        return credentials

    @field_validator("env", mode="before")
    @classmethod
    def normalize_env(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def parse_allowed_origins(cls, value: Any) -> list[str]:
        """Accept a comma-separated string (env/.env) or a list and normalize origins."""
        if value is None:
            return []

        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return []
            items: list[Any]
            if raw.startswith("["):
                try:
                    parsed = json.loads(raw)
                except json.JSONDecodeError:
                    items = raw.split(",")
                else:
                    items = parsed if isinstance(parsed, list) else raw.split(",")
            else:
                items = raw.split(",")
        elif isinstance(value, (list, tuple, set)):
            items = list(value)
        else:
            raise ValueError("ALLOWED_ORIGINS must be a comma-separated list of origins")

        origins: list[str] = []
        for item in items:
            if not isinstance(item, str):
                raise ValueError("Each entry in ALLOWED_ORIGINS must be a string")

            origin = item.strip().rstrip("/")
            if not origin:
                continue

            if origin == "*":
                normalized = "*"
            else:
                parts = urlsplit(origin)
                if (
                    parts.scheme not in {"http", "https"}
                    or not parts.netloc
                    or parts.path
                    or parts.query
                    or parts.fragment
                ):
                    raise ValueError(
                        f"Invalid origin in ALLOWED_ORIGINS: {item!r}. "
                        "Use scheme://host[:port] without a path."
                    )
                normalized = f"{parts.scheme.lower()}://{parts.netloc.lower()}"

            if normalized not in origins:
                origins.append(normalized)

        return origins

    @model_validator(mode="after")
    def forbid_wildcard_origin_in_production(self) -> Self:
        if self.is_production and "*" in self.allowed_origins:
            raise ValueError("ALLOWED_ORIGINS cannot contain '*' in production")
        return self

    @field_validator(
        "firebase_project_id",
        "cloudinary_cloud_name",
        "cloudinary_api_key",
        "cloudinary_api_secret",
        "telegram_bot_token",
        "telegram_chat_id",
        "client_ip_header",
        mode="before",
    )
    @classmethod
    def empty_string_to_none(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip() or None
        return value

    @field_validator("firebase_credentials_json", mode="before")
    @classmethod
    def validate_firebase_credentials_json(cls, value: Any) -> str | None:
        if value is None:
            return None
        if isinstance(value, dict):
            return json.dumps(value, separators=(",", ":"))
        if not isinstance(value, str):
            raise ValueError("FIREBASE_CREDENTIALS_JSON must be a JSON object string")

        raw = value.strip()
        if not raw:
            return None
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise ValueError("FIREBASE_CREDENTIALS_JSON must be valid JSON") from exc
        if not isinstance(parsed, dict):
            raise ValueError("FIREBASE_CREDENTIALS_JSON must contain a JSON object")
        return raw


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
