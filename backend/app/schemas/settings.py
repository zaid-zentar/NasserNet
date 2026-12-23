from __future__ import annotations

from typing import Annotated

from pydantic import AfterValidator, Field

from app.schemas.common import ApiModel, LocalizedText, OptionalHttpsUrl, TrimmedStr
from app.utils.phone import normalize_whatsapp_number


class SocialLinks(ApiModel):
    """Social profile URLs; null when a network is not configured."""

    facebook: str | None = None
    instagram: str | None = None
    tiktok: str | None = None
    youtube: str | None = None


class BusinessInfo(ApiModel):
    """Who sells: shown on the contact and legal pages. Empty text hides a line."""

    legal_name: str = ""
    email: str = ""
    address: str = ""
    ice: str = Field(default="", description="Identifiant commun de l'entreprise, 15 digits.")
    rc: str = Field(default="", description="Trade register number and city.")


class Settings(ApiModel):
    """Store settings stored in the single document ``settings/store``."""

    store_name: str = Field(min_length=1)
    whatsapp_number: str = Field(min_length=1)
    delivery_fee: int = Field(ge=0, description="Standard delivery fee in integer MAD.")
    free_delivery_threshold: int = Field(
        ge=0,
        description="Order subtotal in integer MAD at or above which delivery is free.",
    )
    announcement_banner: LocalizedText = Field(
        description="Announcement banner text per language; empty strings hide the banner."
    )
    social_links: SocialLinks
    business: BusinessInfo = Field(default_factory=BusinessInfo)


class PublicSettings(ApiModel):
    """``GET /api/v1/settings/public``: what the storefront needs from ``settings/store``.

    Built field by field from :class:`Settings`, so a private setting added there
    later is never served here by accident.
    """

    store_name: str
    whatsapp_number: str
    delivery_fee: int = Field(ge=0, description="Standard delivery fee in integer MAD.")
    free_delivery_threshold: int = Field(
        ge=0,
        description="Order subtotal in integer MAD at or above which delivery is free.",
    )
    announcement_banner: LocalizedText
    social_links: SocialLinks
    business: BusinessInfo


class SocialLinksInput(ApiModel):
    facebook: OptionalHttpsUrl = None
    instagram: OptionalHttpsUrl = None
    tiktok: OptionalHttpsUrl = None
    youtube: OptionalHttpsUrl = None


class BannerInput(ApiModel):
    """Announcement text per language; an empty string hides the banner there."""

    ar: TrimmedStr = Field(default="", max_length=200)
    fr: TrimmedStr = Field(default="", max_length=200)
    en: TrimmedStr = Field(default="", max_length=200)


class BusinessInput(ApiModel):
    legal_name: TrimmedStr = Field(default="", max_length=120)
    email: TrimmedStr = Field(default="", max_length=120, pattern=r"^$|^[^@\s]+@[^@\s]+\.[^@\s]+$")
    address: TrimmedStr = Field(default="", max_length=250)
    ice: TrimmedStr = Field(default="", pattern=r"^$|^[0-9]{15}$")
    rc: TrimmedStr = Field(default="", max_length=60)


class SettingsUpdate(ApiModel):
    """``PUT /api/v1/admin/settings``: the whole ``settings/store`` document."""

    store_name: TrimmedStr = Field(min_length=1, max_length=80)
    whatsapp_number: Annotated[TrimmedStr, AfterValidator(normalize_whatsapp_number)] = Field(
        description="Moroccan formats are normalized to +212...; others must be E.164."
    )
    delivery_fee: int = Field(ge=0, le=10_000)
    free_delivery_threshold: int = Field(ge=0, le=1_000_000)
    announcement_banner: BannerInput = Field(default_factory=BannerInput)
    social_links: SocialLinksInput = Field(default_factory=SocialLinksInput)
    business: BusinessInput = Field(default_factory=BusinessInput)
