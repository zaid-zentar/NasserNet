from __future__ import annotations

from typing import Annotated, Any, ClassVar, Generic, Literal, Self, TypeVar

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, model_validator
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


def _strip(value: Any) -> Any:
    return value.strip() if isinstance(value, str) else value


def _blank_to_none(value: Any) -> Any:
    if isinstance(value, str) and not value.strip():
        return None
    return _strip(value)


# Admin-typed text: trimmed, nothing else (admins may use any punctuation).
TrimmedStr = Annotated[str, BeforeValidator(_strip)]


def _check_https_url(value: str) -> str:
    if not value.startswith("https://") or any(c.isspace() for c in value):
        raise ValueError("Must be an https:// URL")
    return value


HttpsUrl = Annotated[TrimmedStr, Field(max_length=500), AfterValidator(_check_https_url)]
# For optional links: "" and whitespace mean "not set".
OptionalHttpsUrl = Annotated[HttpsUrl | None, BeforeValidator(_blank_to_none)]
# An optional slug: omitted, null or "" all mean "generate one".
Slug = Annotated[str, Field(max_length=80, pattern=SLUG_PATTERN)]
OptionalSlug = Annotated[Slug | None, BeforeValidator(_blank_to_none)]


class _FrenchRequiredText(ApiModel):
    """Admin input for translated text. French is required; Arabic and English may be
    empty, and the storefront then shows the French text."""

    fr: TrimmedStr
    ar: TrimmedStr = ""
    en: TrimmedStr = ""

    max_length: ClassVar[int] = 200

    @model_validator(mode="after")
    def check_lengths(self) -> Self:
        if not self.fr:
            raise ValueError("French text is required")
        for lang in ("fr", "ar", "en"):
            if len(getattr(self, lang)) > self.max_length:
                raise ValueError(f"{lang} text is longer than {self.max_length} characters")
        return self


class TitleInput(_FrenchRequiredText):
    max_length: ClassVar[int] = 150


class DescriptionInput(_FrenchRequiredText):
    max_length: ClassVar[int] = 5000


class NameInput(_FrenchRequiredText):
    max_length: ClassVar[int] = 80


class ProductVariant(ApiModel):
    """One selectable size/color combination; either dimension may be null."""

    size: str | None = None
    color: str | None = None


def localized(text: LocalizedText, lang: Language) -> str:
    """The text in ``lang``, or in French when that translation was left empty."""
    value: str = getattr(text, lang)
    return value or text.fr


class PartialUpdateModel(ApiModel):
    """Base for PATCH bodies: every field is optional, but a sent field may not be null.

    Use :meth:`sent_fields` to get the fields the client sent.
    """

    def sent_fields(self) -> dict[str, Any]:
        """The top-level fields the client sent (camelCase keys), each dumped in full.

        Unlike ``model_dump(exclude_unset=True)``, nested objects keep their
        defaults: a PATCH of ``{"title": {"fr": "..."}}`` writes a complete
        ``{"fr", "ar", "en"}`` title, never a partial one.
        """
        full = self.model_dump(mode="python")
        fields = type(self).model_fields
        aliases = (fields[name].alias or name for name in self.model_fields_set)
        return {alias: full[alias] for alias in aliases}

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
