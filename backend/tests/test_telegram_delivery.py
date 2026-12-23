"""When notifications are sent, and the Telegram setup script."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from types import ModuleType

import httpx
import pytest
from fastapi import BackgroundTasks

from app.core.config import Settings
from app.routers import deps

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "telegram_setup.py"
TOKEN = "123456789:" + "a" * 35


@pytest.mark.parametrize("before_response", [True, False])
def test_notification_timing(before_response: bool, monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings(_env_file=None, env="test", notify_before_response=before_response)
    monkeypatch.setattr(deps, "get_settings", lambda: settings)
    sent: list[object] = []
    tasks = BackgroundTasks()

    deps.send_notification(tasks, sent.append, "order")

    assert sent == (["order"] if before_response else [])
    assert len(tasks.tasks) == (0 if before_response else 1)


@pytest.fixture
def script(monkeypatch: pytest.MonkeyPatch) -> ModuleType:
    spec = importlib.util.spec_from_file_location("telegram_setup_script", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setattr(module.getpass, "getpass", lambda _prompt: TOKEN)
    return module


def _client(updates: list[object], sent: list[object]) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        method = request.url.path.rsplit("/", 1)[-1]
        if method == "sendMessage":
            sent.append(json.loads(request.content)["chat_id"])
        result = {"getMe": {"username": "shop_bot"}, "getUpdates": updates}.get(method, {})
        return httpx.Response(200, json={"ok": True, "result": result})

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_script_lists_private_and_group_chats(
    script: ModuleType, capsys: pytest.CaptureFixture[str]
) -> None:
    updates: list[object] = [
        {"message": {"chat": {"id": 987654, "type": "private", "first_name": "Owner"}}},
        {"my_chat_member": {"chat": {"id": -100123456, "type": "supergroup", "title": "Shop"}}},
    ]

    assert script.main([], _client(updates, [])) == 0
    out = capsys.readouterr().out
    assert "TELEGRAM_CHAT_ID=987654 " in out
    assert "TELEGRAM_CHAT_ID=-100123456 " in out


def test_script_sends_a_test_message(script: ModuleType) -> None:
    sent: list[object] = []

    # A group ID starts with "-": argparse must not take it for an option.
    assert script.main(["--test", "-100123456"], _client([], sent)) == 0
    assert sent == ["-100123456"]


def test_script_never_shows_the_token(
    script: ModuleType, capsys: pytest.CaptureFixture[str]
) -> None:
    def fail(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(f"cannot reach {request.url}")

    assert script.main([], httpx.Client(transport=httpx.MockTransport(fail))) == 1
    captured = capsys.readouterr()
    assert TOKEN not in captured.out + captured.err
