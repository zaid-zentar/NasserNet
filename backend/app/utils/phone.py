"""Moroccan phone numbers: validation and normalization to +212XXXXXXXXX."""

from __future__ import annotations

import re

# ASCII digits only: \d would also accept Arabic-Indic digits, stored as another number.
# Mobile (6, 7) and landline (5) numbers in any of the three usual prefixes.
MOROCCAN_PHONE_PATTERN = re.compile(r"^(?:\+212|00212|0)[5-7][0-9]{8}$")

# Separators people type between digit groups: "06 12-34.56 78", "(0)6...".
_SEPARATORS = re.compile(r"[\s.\-()/]")


def normalize_moroccan_phone(value: str) -> str:
    """Return ``value`` as ``+212`` followed by 9 digits, or raise ``ValueError``.

    ``"06 12 34 56 78"``, ``"0612345678"``, ``"00212612345678"`` and
    ``"+212612345678"`` all become ``"+212612345678"``.
    """
    compact = _SEPARATORS.sub("", value)
    if not MOROCCAN_PHONE_PATTERN.fullmatch(compact):
        raise ValueError("Enter a Moroccan phone number, e.g. 0612345678 or +212612345678.")
    return "+212" + compact[-9:]


def phone_search_digits(query: str) -> str:
    """Digits of a (partial) phone number rewritten to the stored ``212...`` form.

    For search: ``"06 12 34"`` gives ``"21261234"`` and ``"00212 6"`` gives
    ``"2126"``; other input keeps its digits.
    """
    digits = re.sub(r"\D", "", query)
    if digits.startswith("00212"):
        return digits[2:]
    if digits.startswith("0"):
        return "212" + digits[1:]
    return digits


_E164 = re.compile(r"^\+[1-9][0-9]{7,14}$")


def normalize_whatsapp_number(value: str) -> str:
    """The store's WhatsApp number: a Moroccan number as +212..., or any E.164 number."""
    try:
        return normalize_moroccan_phone(value)
    except ValueError:
        compact = _SEPARATORS.sub("", value)
        if compact.startswith("00"):
            compact = "+" + compact[2:]
        if not _E164.fullmatch(compact):
            raise ValueError(
                "Enter the WhatsApp number in international format, e.g. +212612345678."
            ) from None
        return compact
