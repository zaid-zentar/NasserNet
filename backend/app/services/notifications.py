"""Admin notifications for new orders (Telegram).

Sent from a FastAPI background task after the response, so a slow or failing
Telegram API never delays or fails a customer's checkout. Failures are logged.
"""

from __future__ import annotations

import logging
from typing import Protocol

import httpx

from app.core.config import Settings
from app.schemas import Order

logger = logging.getLogger(__name__)

TELEGRAM_API = "https://api.telegram.org"
TELEGRAM_TIMEOUT_SECONDS = 5.0
# Admins read item titles in this language.
ADMIN_LANGUAGE = "fr"


class OrderNotifier(Protocol):
    def notify_new_order(self, order: Order) -> None: ...


def format_new_order_message(order: Order) -> str:
    """Plain text (no Markdown), so customer-typed text needs no escaping."""
    lines = [
        f"🛒 Nouvelle commande {order.public_code}",
        f"Client : {order.customer.full_name}",
        f"Téléphone : {order.customer.phone}",
        f"Ville : {order.customer.city}",
        f"Total : {order.total} MAD (livraison {order.delivery_fee} MAD)",
        "Articles :",
    ]
    for item in order.items:
        options = [v for v in (item.variant.size, item.variant.color) if v] if item.variant else []
        suffix = f" ({' / '.join(options)})" if options else ""
        title = getattr(item.title, ADMIN_LANGUAGE)
        lines.append(f"• {item.qty} × {title}{suffix} — {item.price * item.qty} MAD")
    return "\n".join(lines)


class TelegramNotifier:
    def __init__(
        self,
        bot_token: str,
        chat_id: str,
        *,
        transport: httpx.BaseTransport | None = None,
        timeout: float = TELEGRAM_TIMEOUT_SECONDS,
    ) -> None:
        self._url = f"{TELEGRAM_API}/bot{bot_token}/sendMessage"
        self._chat_id = chat_id
        self._transport = transport
        self._timeout = timeout

    def notify_new_order(self, order: Order) -> None:
        """Send the message; never raises."""
        payload = {
            "chat_id": self._chat_id,
            "text": format_new_order_message(order),
            "disable_web_page_preview": True,
        }
        try:
            with httpx.Client(transport=self._transport, timeout=self._timeout) as client:
                response = client.post(self._url, json=payload)
                response.raise_for_status()
        except Exception as exc:
            # Log only the error type and status: httpx messages include the
            # request URL, and the URL contains the bot token.
            status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else None
            logger.error(
                "Telegram notification failed",
                extra={
                    "event": "telegram_notification_failed",
                    "public_code": order.public_code,
                    "error_type": type(exc).__name__,
                    "status_code": status,
                },
            )
            return
        logger.info(
            "Telegram notification sent",
            extra={"event": "telegram_notification_sent", "public_code": order.public_code},
        )


class DisabledNotifier:
    """Used when TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not set."""

    def notify_new_order(self, order: Order) -> None:
        logger.warning(
            "Telegram is not configured; new order not notified",
            extra={"event": "telegram_not_configured", "public_code": order.public_code},
        )


def build_notifier(settings: Settings) -> OrderNotifier:
    if settings.telegram_bot_token and settings.telegram_chat_id:
        return TelegramNotifier(settings.telegram_bot_token, settings.telegram_chat_id)
    return DisabledNotifier()
