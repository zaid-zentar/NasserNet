"""Optional admin notifications on Telegram: new orders and reviews awaiting moderation.

Always sent from a FastAPI background task after the response, so a slow or
failing Telegram API never delays or changes a customer's response; failures are
logged. Until ``TELEGRAM_BOT_TOKEN`` and ``TELEGRAM_CHAT_ID`` hold real values
(placeholders such as ``your-bot-token`` do not count), every notification is
skipped and one info line is logged per process. Fill in the two variables and
restart to turn it on.
"""

from __future__ import annotations

import logging
import re
import threading
from typing import Protocol

import httpx

from app.core.config import Settings
from app.schemas import Language, Order, Review, localized

logger = logging.getLogger(__name__)

TELEGRAM_API = "https://api.telegram.org"
TELEGRAM_TIMEOUT_SECONDS = 5.0
# Admins read item titles in this language.
ADMIN_LANGUAGE: Language = "fr"


# A real bot token is "<bot id>:<35-ish chars>"; a chat ID is a (negative) number
# or an @channel name. Anything else, such as "your-bot-token", is a placeholder.
_BOT_TOKEN = re.compile(r"^\d{5,}:[A-Za-z0-9_-]{30,}$")
_CHAT_ID = re.compile(r"^(-?\d{5,}|@[A-Za-z][A-Za-z0-9_]{4,})$")


class Notifier(Protocol):
    def notify_new_order(self, order: Order) -> None: ...

    def notify_new_review(self, review: Review, product_title: str) -> None: ...


def telegram_is_configured(bot_token: str | None, chat_id: str | None) -> bool:
    """True only for values shaped like a real bot token and chat ID."""
    return bool(
        bot_token
        and chat_id
        and _BOT_TOKEN.fullmatch(bot_token.strip())
        and _CHAT_ID.fullmatch(chat_id.strip())
    )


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
        title = localized(item.title, ADMIN_LANGUAGE)
        lines.append(f"• {item.qty} × {title}{suffix} — {item.amount} MAD")
    return "\n".join(lines)


def format_new_review_message(review: Review, product_title: str) -> str:
    stars = "★" * review.rating + "☆" * (5 - review.rating)
    lines = [
        "📝 Nouvel avis à modérer",
        f"Produit : {product_title}",
        f"Note : {stars} ({review.rating}/5)",
        f"Auteur : {review.author_name}",
    ]
    if review.comment:
        comment = review.comment if len(review.comment) <= 300 else review.comment[:297] + "..."
        lines.append(f"Commentaire : {comment}")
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
        self._send(format_new_order_message(order), kind="order", ref=order.public_code)

    def notify_new_review(self, review: Review, product_title: str) -> None:
        self._send(format_new_review_message(review, product_title), kind="review", ref=review.id)

    def _send(self, text: str, *, kind: str, ref: str) -> None:
        """Post the message; never raises."""
        payload = {"chat_id": self._chat_id, "text": text, "disable_web_page_preview": True}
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
                    "kind": kind,
                    "ref": ref,
                    "error_type": type(exc).__name__,
                    "status_code": status,
                },
            )
            return
        logger.info(
            "Telegram notification sent",
            extra={"event": "telegram_notification_sent", "kind": kind, "ref": ref},
        )


class DisabledNotifier:
    """Used until Telegram is configured: skips every notification quietly."""

    _logged = False
    _lock = threading.Lock()

    def __init__(self) -> None:
        with DisabledNotifier._lock:
            if not DisabledNotifier._logged:
                DisabledNotifier._logged = True
                logger.info(
                    "Telegram notifications are off: set TELEGRAM_BOT_TOKEN and "
                    "TELEGRAM_CHAT_ID to turn them on",
                    extra={"event": "telegram_not_configured"},
                )

    def notify_new_order(self, order: Order) -> None:
        return None

    def notify_new_review(self, review: Review, product_title: str) -> None:
        return None


def build_notifier(settings: Settings) -> Notifier:
    token, chat_id = settings.telegram_bot_token, settings.telegram_chat_id
    if token and chat_id and telegram_is_configured(token, chat_id):
        return TelegramNotifier(token.strip(), chat_id.strip())
    return DisabledNotifier()
