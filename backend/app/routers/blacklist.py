"""Admin list of flagged phone numbers."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status

from app.core.security import require_admin
from app.routers.deps import BlacklistServiceDep, no_store
from app.schemas import BlacklistCreate, BlacklistEntry

admin_router = APIRouter(
    prefix="/admin/blacklist",
    tags=["admin: blacklist"],
    dependencies=[Depends(require_admin), Depends(no_store)],
)


@admin_router.get("", response_model=list[BlacklistEntry], summary="List flagged numbers")
def admin_list_blacklist(service: BlacklistServiceDep) -> list[BlacklistEntry]:
    """Newest first."""
    return service.list()


@admin_router.post(
    "",
    response_model=BlacklistEntry,
    status_code=status.HTTP_201_CREATED,
    summary="Flag a phone number",
    responses={409: {"description": "Already listed (`already_blacklisted`)."}},
)
def admin_add_to_blacklist(
    payload: BlacklistCreate, service: BlacklistServiceDep
) -> BlacklistEntry:
    """Orders from this number are still accepted, and flagged in the admin."""
    return service.add(payload)


@admin_router.delete(
    "/{entry_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Remove a phone number",
)
def admin_remove_from_blacklist(entry_id: str, service: BlacklistServiceDep) -> Response:
    service.remove(entry_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
