"""URL slugs: ``^[a-z0-9]+(?:-[a-z0-9]+)*$`` built from French titles."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Callable

MAX_SLUG_LENGTH = 80
_NON_ALNUM = re.compile(r"[^a-z0-9]+")


def slugify(text: str, *, fallback: str = "item") -> str:
    """``"Écouteurs sans fil – Pro!"`` → ``"ecouteurs-sans-fil-pro"``.

    Accents are folded to ASCII; anything else that is not a letter or digit
    becomes a hyphen. Text with no Latin letters or digits gives ``fallback``.
    """
    ascii_text = (
        unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii").lower()
    )
    slug = _NON_ALNUM.sub("-", ascii_text).strip("-")
    slug = slug[:MAX_SLUG_LENGTH].rstrip("-")
    return slug or fallback


def unique_slug(base: str, is_taken: Callable[[str], bool]) -> str:
    """``base``, or ``base-2``, ``base-3``, ... the first one ``is_taken`` rejects not."""
    if not is_taken(base):
        return base
    for n in range(2, 1000):
        suffix = f"-{n}"
        candidate = base[: MAX_SLUG_LENGTH - len(suffix)].rstrip("-") + suffix
        if not is_taken(candidate):
            return candidate
    raise RuntimeError(f"No free slug for {base!r}")
