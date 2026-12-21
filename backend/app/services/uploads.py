"""Signed direct uploads to Cloudinary.

The browser asks the API for a signature, then uploads the file straight to
Cloudinary. The API secret only ever signs on the server; the browser sees the
signature, which is bound to the folder, formats and timestamp below and expires
after one hour (Cloudinary rejects older timestamps).
"""

from __future__ import annotations

import time
from collections.abc import Callable

from cloudinary.utils import api_sign_request
from pydantic import Field

from app.core.config import Settings
from app.schemas import ApiModel
from app.services.errors import ServiceUnavailableError

PRODUCT_FOLDER = "nassernet/products"
ALLOWED_FORMATS = ("jpg", "png", "webp")
MAX_UPLOAD_BYTES = 5 * 1024 * 1024


class UploadSignature(ApiModel):
    """Everything the browser sends to Cloudinary along with the file."""

    upload_url: str = Field(description="POST the file here as multipart form data.")
    cloud_name: str
    api_key: str = Field(description="Public key; the secret is never sent.")
    timestamp: int
    signature: str
    folder: str
    allowed_formats: str = Field(description="Comma-separated, as Cloudinary expects.")
    max_file_size: int = Field(
        description=(
            "Bytes. Not part of the signature (Cloudinary has no signed size limit): "
            "the browser checks it before uploading."
        )
    )


class CloudinarySigner:
    def __init__(
        self,
        cloud_name: str,
        api_key: str,
        api_secret: str,
        *,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self._cloud_name = cloud_name
        self._api_key = api_key
        self._api_secret = api_secret
        self._clock = clock

    def sign_product_upload(self) -> UploadSignature:
        timestamp = int(self._clock())
        allowed_formats = ",".join(ALLOWED_FORMATS)
        # Every parameter the browser sends (except file, api_key and the signature
        # itself) must be signed, so none of them can be changed client-side.
        params = {
            "allowed_formats": allowed_formats,
            "folder": PRODUCT_FOLDER,
            "timestamp": timestamp,
        }
        return UploadSignature(
            upload_url=f"https://api.cloudinary.com/v1_1/{self._cloud_name}/image/upload",
            cloud_name=self._cloud_name,
            api_key=self._api_key,
            timestamp=timestamp,
            signature=api_sign_request(params, self._api_secret),
            folder=PRODUCT_FOLDER,
            allowed_formats=allowed_formats,
            max_file_size=MAX_UPLOAD_BYTES,
        )


def build_signer(settings: Settings) -> CloudinarySigner:
    if not (
        settings.cloudinary_cloud_name
        and settings.cloudinary_api_key
        and settings.cloudinary_api_secret
    ):
        raise ServiceUnavailableError("Image uploads are not configured.")
    return CloudinarySigner(
        settings.cloudinary_cloud_name,
        settings.cloudinary_api_key,
        settings.cloudinary_api_secret,
    )
