"""Store settings: the public storefront view (``/api/v1/settings/public``)."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.security import require_admin
from app.routers.deps import SettingsServiceDep, no_store, public_cache
from app.schemas import PublicSettings, Settings, SettingsUpdate

router = APIRouter(
    prefix="/settings",
    tags=["settings"],
    dependencies=[Depends(public_cache)],
)
admin_router = APIRouter(
    prefix="/admin/settings",
    tags=["admin: settings"],
    dependencies=[Depends(require_admin), Depends(no_store)],
)


@router.get(
    "/public",
    response_model=PublicSettings,
    summary="Public store settings",
    responses={503: {"description": "settings/store has not been created yet."}},
)
def get_public_settings(service: SettingsServiceDep) -> PublicSettings:
    """Store name, WhatsApp number, delivery fee, free-delivery threshold, banner, socials."""
    return service.get_public()


@admin_router.get("", response_model=Settings, summary="Get store settings")
def admin_get_settings(service: SettingsServiceDep) -> Settings:
    """404 until the settings are saved once."""
    return service.get_admin()


@admin_router.put("", response_model=Settings, summary="Save store settings")
def admin_save_settings(payload: SettingsUpdate, service: SettingsServiceDep) -> Settings:
    """Replaces the whole document. The storefront sees it within a minute (CDN cache)."""
    return service.save(payload)
