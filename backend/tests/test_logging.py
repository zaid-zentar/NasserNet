from __future__ import annotations

import json
import logging
import sys

from app.core.logging import JsonFormatter


def test_json_formatter_outputs_structured_payload_with_extras() -> None:
    record = logging.LogRecord(
        name="app.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=10,
        msg="Order %s created",
        args=("123",),
        exc_info=None,
    )
    record.event = "order_created"
    record.request_id = "req-123"

    payload = json.loads(JsonFormatter().format(record))

    assert payload["level"] == "INFO"
    assert payload["logger"] == "app.test"
    assert payload["message"] == "Order 123 created"
    assert payload["event"] == "order_created"
    assert payload["request_id"] == "req-123"
    assert payload["timestamp"].endswith("Z")


def test_json_formatter_includes_exception_details() -> None:
    try:
        raise ValueError("boom")
    except ValueError:
        record = logging.LogRecord(
            name="app.test",
            level=logging.ERROR,
            pathname=__file__,
            lineno=20,
            msg="Something failed",
            args=(),
            exc_info=sys.exc_info(),
        )

    payload = json.loads(JsonFormatter().format(record))

    assert "ValueError: boom" in payload["exception"]
    assert payload["level"] == "ERROR"
