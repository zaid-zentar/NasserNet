"""Serverless entry point and deployment files."""

from __future__ import annotations

import importlib
import json
from pathlib import Path

from fastapi import FastAPI

BACKEND = Path(__file__).resolve().parents[1]


def test_vercel_entry_point_exposes_the_app() -> None:
    module = importlib.import_module("api.index")

    assert isinstance(module.app, FastAPI)
    from app.main import app

    assert module.app is app


def test_vercel_routes_every_path_to_the_app() -> None:
    config = json.loads((BACKEND / "vercel.json").read_text(encoding="utf-8"))

    assert config["rewrites"] == [{"source": "/(.*)", "destination": "/api/index"}]
    assert "api/index.py" in config["functions"]


def test_importing_the_app_does_not_touch_firebase() -> None:
    """Cold starts must not open Firestore: the client is created on first use."""
    from app.core import firebase

    importlib.import_module("api.index")

    assert firebase._db is None


def test_runtime_requirements_exclude_test_tools() -> None:
    runtime = (BACKEND / "requirements.txt").read_text(encoding="utf-8")

    for tool in ("pytest", "ruff", "httpx2"):
        assert f"\n{tool}" not in runtime
    assert "-r requirements.txt" in (BACKEND / "requirements-dev.txt").read_text(encoding="utf-8")


def test_endpoint_docs_list_every_route() -> None:
    """docs/api-endpoints.md must mention every method + path the app serves."""
    from fastapi.testclient import TestClient

    from tests.test_main import _build_app

    docs = (BACKEND.parent / "docs" / "api-endpoints.md").read_text(encoding="utf-8")
    spec = TestClient(_build_app()).get("/openapi.json").json()

    missing = [
        f"{method.upper()} {path}"
        for path, item in spec["paths"].items()
        for method in item
        if f"| {method.upper()} | `{path}` |" not in docs
    ]
    assert missing == []
