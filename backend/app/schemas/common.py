from __future__ import annotations

from typing import Generic, Literal, Self, TypeVar

from pydantic import BaseModel, ConfigDict, model_validator
from pydantic.alias_generators import to_camel

Language = Literal["ar", "fr", "en"]

SLUG_PATTERN = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"

T = TypeVar("T")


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


class PartialUpdateModel(ApiModel):
    """Base for PATCH bodies: every field is optional, but a sent field may not be null.

    Use ``model_dump(exclude_unset=True)`` to get only the fields the client sent.
    """

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> Self:
        nulls = sorted(
            (type(self).model_fields[name].alias or name)
            for name in self.model_fields_set
            if getattr(self, name) is None
        )
        if nulls:
            raise ValueError(f"Fields cannot be null: {', '.join(nulls)}")
        return self


class Page(ApiModel, Generic[T]):
    """One page of a cursor-paginated list. Pass ``nextCursor`` back as ``cursor``."""

    items: list[T]
    next_cursor: str | None = None
