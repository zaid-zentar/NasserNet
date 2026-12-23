"""Clean customer-supplied free text before it is validated or stored.

Every free-text field a shopper can fill in (names, phone, city, address, order
notes, review comments) goes through :func:`sanitize_text`: HTML tags and
comments are removed (``<script>``/``<style>`` together with their contents),
entities are decoded, control characters are dropped and whitespace is trimmed.
The result is plain text: the frontend still renders it as text, never as HTML.

Use the annotated types on Pydantic fields so the cleaning happens before
``min_length`` and other constraints are checked::

    class Customer(ApiModel):
        full_name: CleanStr = Field(min_length=1)
        notes: CleanMultilineStr = ""
"""

from __future__ import annotations

import re
import unicodedata
from html.parser import HTMLParser
from typing import Annotated, Any

from pydantic import BeforeValidator

__all__ = [
    "CleanMultilineStr",
    "CleanStr",
    "sanitize_text",
    "strip_html",
]

# Elements whose text content is code, not something the shopper meant to write.
_DROP_CONTENT_TAGS = frozenset({"script", "style", "noscript", "template", "iframe", "object"})

# Encoded markup such as "&amp;lt;b&amp;gt;" needs one pass per encoding level.
_MAX_PASSES = 10

# Bidirectional embedding/override/isolate controls can visually reorder text
# (for example to disguise a phone number). Plain LRM/RLM marks are kept because
# Arabic and mixed-direction text uses them legitimately.
_BIDI_CONTROLS = frozenset("\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069")

_HORIZONTAL_SPACE = re.compile(r"[^\S\n]+")
_EXTRA_BLANK_LINES = re.compile(r"\n{3,}")


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._dropping = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _DROP_CONTENT_TAGS:
            self._dropping += 1
        elif tag in {"br", "p", "div", "li"}:
            self.parts.append("\n")

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "br":
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in _DROP_CONTENT_TAGS and self._dropping:
            self._dropping -= 1

    def handle_data(self, data: str) -> None:
        if not self._dropping:
            self.parts.append(data)


def _strip_once(value: str) -> str:
    parser = _TextExtractor()
    parser.feed(value)
    parser.close()
    return "".join(parser.parts)


def strip_html(value: str) -> str:
    """Remove HTML tags, comments and entities, repeating until nothing changes."""
    for _ in range(_MAX_PASSES):
        stripped = _strip_once(value)
        if stripped == value:
            break
        value = stripped
    return value


def _drop_control_chars(value: str, *, keep_newlines: bool) -> str:
    kept: list[str] = []
    for char in value:
        if char == "\n" and keep_newlines:
            kept.append(char)
        elif char in "\t\n\r\f\v":
            kept.append(" ")
        elif char in _BIDI_CONTROLS or unicodedata.category(char) == "Cc":
            continue
        else:
            kept.append(char)
    return "".join(kept)


def sanitize_text(value: str, *, multiline: bool = False) -> str:
    """Return ``value`` as trimmed plain text with all HTML removed.

    Cleaning the result again never changes it. That matters: stored documents are
    cleaned on every read, so text that kept shrinking could turn into an empty name
    and make the document unreadable. Text that never settles raises ``ValueError``.

    Single-line text collapses every run of whitespace to one space. With
    ``multiline=True`` line breaks are kept, each line is trimmed and runs of
    blank lines are reduced to one.
    """
    for _ in range(_MAX_PASSES):
        cleaned = _clean_once(value, multiline=multiline)
        if cleaned == value:
            return cleaned
        value = cleaned
    raise ValueError("Too much nested markup.")


def _clean_once(value: str, *, multiline: bool) -> str:
    text = unicodedata.normalize("NFC", value)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    # First: "<\0b>" is not a tag until the control character is gone.
    text = _drop_control_chars(text, keep_newlines=True)
    text = strip_html(text)
    text = _drop_control_chars(text, keep_newlines=multiline)

    if not multiline:
        return " ".join(text.split())

    lines = [_HORIZONTAL_SPACE.sub(" ", line).strip() for line in text.split("\n")]
    return _EXTRA_BLANK_LINES.sub("\n\n", "\n".join(lines)).strip()


def _clean_single_line(value: Any) -> Any:
    return sanitize_text(value) if isinstance(value, str) else value


def _clean_multiline(value: Any) -> Any:
    return sanitize_text(value, multiline=True) if isinstance(value, str) else value


# Non-string input is passed through untouched so Pydantic reports the usual type error.
CleanStr = Annotated[str, BeforeValidator(_clean_single_line)]
CleanMultilineStr = Annotated[str, BeforeValidator(_clean_multiline)]
