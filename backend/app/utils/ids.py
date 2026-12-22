"""Firestore document IDs received from clients."""

from __future__ import annotations

import re
from typing import Annotated

from pydantic import AfterValidator, Field

# Auto-generated IDs are 20 letters and digits; seeded ones also use "-" and "_".
# Firestore reserves __name__ and treats "/" as a path separator, so anything else
# must never reach ``collection.document()``.
_DOCUMENT_ID = re.compile(r"(?!__.*__$)[A-Za-z0-9_-]{1,128}")


def is_document_id(value: str) -> bool:
    return _DOCUMENT_ID.fullmatch(value) is not None


def _check_document_id(value: str) -> str:
    if not is_document_id(value):
        raise ValueError("Not a valid ID")
    return value


DocumentId = Annotated[str, Field(min_length=1, max_length=128), AfterValidator(_check_document_id)]
