from __future__ import annotations

from app.repositories import SettingsRepository
from app.schemas import PublicSettings, Settings, SettingsUpdate
from app.services.errors import NotFoundError, ServiceUnavailableError

_PUBLIC_FIELDS = frozenset(PublicSettings.model_fields)


class SettingsService:
    """Store settings use cases."""

    def __init__(self, settings: SettingsRepository) -> None:
        self._settings = settings

    def get_public(self) -> PublicSettings:
        """The storefront's view of ``settings/store``.

        A missing document is a 503, not a 404: the store is not configured yet.
        The storefront falls back to its built-in defaults on a 503.
        """
        settings = self._settings.get()
        if settings is None:
            raise ServiceUnavailableError("Store settings are not configured yet.")
        return PublicSettings.model_validate(settings.model_dump(include=_PUBLIC_FIELDS))

    def get_admin(self) -> Settings:
        settings = self._settings.get()
        if settings is None:
            raise NotFoundError("Store settings have not been saved yet.")
        return settings

    def save(self, payload: SettingsUpdate) -> Settings:
        """Replace ``settings/store`` (creating it the first time).

        The storefront sees the change within a minute: public settings are
        CDN-cached with ``s-maxage=60``.
        """
        settings = Settings.model_validate(payload.model_dump(mode="python"))
        self._settings.save(settings)
        return settings
