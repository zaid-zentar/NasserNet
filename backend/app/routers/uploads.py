"""Signed Cloudinary uploads for admin images."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.security import require_admin
from app.routers.deps import UploadSignerDep, no_store
from app.services.uploads import UploadSignature

admin_router = APIRouter(
    prefix="/admin/uploads",
    tags=["admin: uploads"],
    dependencies=[Depends(require_admin), Depends(no_store)],
)


@admin_router.post(
    "/sign",
    response_model=UploadSignature,
    summary="Sign a product image upload",
    responses={503: {"description": "Cloudinary is not configured."}},
)
def admin_sign_upload(signer: UploadSignerDep) -> UploadSignature:
    """Upload the image straight to `uploadUrl` with these fields and the `file`.

    Cloudinary then only accepts jpg, png or webp into `nassernet/products`; check
    `maxFileSize` in the browser first. The response's `secure_url` goes in the
    product's `images`.
    """
    return signer.sign_product_upload()
