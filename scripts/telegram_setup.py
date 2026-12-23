#!/usr/bin/env python3
r"""Find the Telegram chat ID for order notifications, and send a test message.

Create a bot with @BotFather, then send it any message (or add it to a group). Usage:

    backend\.venv\Scripts\python.exe scripts\telegram_setup.py
    backend\.venv\Scripts\python.exe scripts\telegram_setup.py --test CHAT_ID

The token is asked for without being shown, and is never printed or saved.
"""

from __future__ import annotations

import argparse
import getpass
import sys
from collections.abc import Sequence
from typing import Any

import httpx

API = "https://api.telegram.org"
TEST_MESSAGE = "✅ NasserNet : les notifications de commande fonctionnent."


class TelegramError(Exception):
    """Telegram refused the request. The message never contains the token."""


def call(client: httpx.Client, token: str, method: str, **params: Any) -> Any:
    try:
        body = client.post(f"{API}/bot{token}/{method}", json=params).json()
    except (httpx.HTTPError, httpx.InvalidURL, ValueError):
        # Not chained: httpx errors can include the address, which holds the token.
        raise TelegramError("Telegram could not be reached. Check the connection.") from None
    if not body.get("ok"):
        raise TelegramError(f"Telegram answered: {body.get('description', 'unknown error')}")
    return body["result"]


def find_chats(updates: list[dict[str, Any]]) -> dict[int, str]:
    """Chat IDs and names in the bot's recent updates."""
    chats: dict[int, str] = {}
    for update in updates:
        for kind in ("message", "channel_post", "my_chat_member"):
            chat = update.get(kind, {}).get("chat")
            if chat:
                name = chat.get("title") or chat.get("first_name") or chat.get("username") or "?"
                chats[chat["id"]] = f"{chat['type']}: {name}"
    return chats


def main(argv: Sequence[str] | None = None, client: httpx.Client | None = None) -> int:
    parser = argparse.ArgumentParser(description="Set up Telegram order notifications.")
    parser.add_argument("--test", metavar="CHAT_ID", help="Send a test message to this chat.")
    args = parser.parse_args(argv)
    token = getpass.getpass("Bot token (hidden while you paste): ").strip()
    try:
        with client or httpx.Client(timeout=10) as http:
            bot = call(http, token, "getMe")
            print(f"Bot: @{bot['username']}")
            if args.test:
                call(http, token, "sendMessage", chat_id=args.test, text=TEST_MESSAGE)
                print("Test message sent. Check Telegram.")
                return 0
            chats = find_chats(call(http, token, "getUpdates"))
    except TelegramError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    if not chats:
        print("No chat yet. Send the bot a new message, then run this again.")
        return 1
    for chat_id, name in chats.items():
        print(f"TELEGRAM_CHAT_ID={chat_id}   ({name})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
