from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.schemas.common import ApiModel
from app.schemas.order import MoroccanPhone
from app.utils.sanitize import CleanStr


class BlacklistEntry(ApiModel):
    """A flagged phone number stored at ``blacklist/{digits}``. Admin only."""

    id: str = Field(min_length=1)
    phone: str = Field(min_length=1, description="Normalized, +212XXXXXXXXX.")
    reason: str
    created_at: datetime


class BlacklistCreate(ApiModel):
    """``POST /api/v1/admin/blacklist``."""

    phone: MoroccanPhone
    reason: CleanStr = Field(default="", max_length=200)
