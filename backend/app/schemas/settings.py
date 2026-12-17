from __future__ import annotations

from pydantic import Field

from app.schemas.common import ApiModel, LocalizedText


class SocialLinks(ApiModel):
    """Social profile URLs; null when a network is not configured."""

    facebook: str | None = None
    instagram: str | None = None
    tiktok: str | None = None
    youtube: str | None = None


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
