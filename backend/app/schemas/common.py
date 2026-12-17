from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

Language = Literal["ar", "fr", "en"]

SLUG_PATTERN = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"


class ApiModel(BaseModel):
    """Base schema that accepts Python names and serializes Firestore/API camelCase."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        serialize_by_alias=True,
        extra="forbid",
    )


class LocalizedText(ApiModel):
    """Translated text for each supported storefront language."""

    ar: str
    fr: str
    en: str


class ProductVariant(ApiModel):
    """One selectable size/color combination; either dimension may be null."""

    size: str | None = None
    color: str | None = None
