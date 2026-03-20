"""공용 에셋 업로드 API 엔드포인트를 제공한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile, status

from app.core.config import (
    BODY_PRESET_ASSETS_DIR,
    GARMENTS_ASSETS_DIR,
    THUMBNAIL_ASSETS_DIR,
)
from app.core.deps import require_vendor_access
from app.core.exceptions import (
    PayloadTooLargeError,
    UnsupportedMediaTypeError,
    ValidationError as AppValidationError,
)
from app.models.user import User
from app.schemas.asset import AssetCategory, PublicAssetUploadResponse
from app.services import garment as garment_service

router = APIRouter(prefix="/api/v1/assets", tags=["assets"])

UPLOAD_CHUNK_SIZE = 1024 * 1024  # 1MB 청크
PUBLIC_ASSET_MAX_SIZE = 50 * 1024 * 1024  # 공용 업로드 파일 최대 50MB
ALLOWED_GLB_CONTENT_TYPES = {
    "model/gltf-binary",
    "application/octet-stream",
}
ALLOWED_VRM_CONTENT_TYPES = {
    *ALLOWED_GLB_CONTENT_TYPES,
    "application/vrm",
    "model/vrm",
}
ALLOWED_IMAGE_CONTENT_TYPES = {"image/png", "image/jpeg", "image/webp"}
ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}

_IMAGE_MAGIC_BYTES: dict[bytes, str] = {
    b"\x89PNG\r\n\x1a\n": "png",
    b"\xff\xd8\xff": "jpg",
    b"RIFF": "webp",
}


def _build_public_asset_destination(
    category: AssetCategory,
    file_format: str,
) -> tuple[Path, str]:
    """공용 업로드 에셋의 저장 경로와 공개 URL을 반환한다."""
    asset_id = uuid.uuid4()

    if category == AssetCategory.GARMENT:
        filename = f"{asset_id}.{file_format}"
        return GARMENTS_ASSETS_DIR / filename, f"/assets/garments/{filename}"

    if category == AssetCategory.BODY_PRESET:
        filename = f"{asset_id}.{file_format}"
        return (
            BODY_PRESET_ASSETS_DIR / filename,
            f"/assets/body-presets/{filename}",
        )

    filename = f"{asset_id}.{file_format}"
    return THUMBNAIL_ASSETS_DIR / filename, f"/assets/thumbnails/{filename}"


async def _read_upload_file(file: UploadFile) -> bytes:
    """업로드 파일을 읽고 최대 용량을 검증한다."""
    buffer = bytearray()

    while True:
        chunk = await file.read(UPLOAD_CHUNK_SIZE)
        if not chunk:
            break

        buffer.extend(chunk)
        if len(buffer) > PUBLIC_ASSET_MAX_SIZE:
            raise PayloadTooLargeError("파일은 최대 50MB까지 업로드할 수 있습니다.")

    data = bytes(buffer)
    if not data:
        raise AppValidationError("빈 파일은 업로드할 수 없습니다.")

    return data


def _validate_image_signature(data: bytes) -> str:
    """이미지 매직 바이트를 검증하고 포맷을 반환한다."""
    if data.startswith(b"RIFF") and len(data) >= 12 and data[8:12] == b"WEBP":
        return "webp"

    for signature, file_format in _IMAGE_MAGIC_BYTES.items():
        if signature == b"RIFF":
            continue
        if data.startswith(signature):
            return file_format

    raise UnsupportedMediaTypeError(
        "파일 내용이 허용된 이미지 형식(PNG, JPEG, WebP)과 일치하지 않습니다."
    )


def _ensure_image_extension_matches(suffix: str, detected_format: str) -> None:
    """이미지 확장자와 파일 내용을 교차 검증한다."""
    normalized_suffix = ".jpg" if suffix == ".jpeg" else suffix
    expected_suffix = f".{detected_format}"
    if normalized_suffix != expected_suffix:
        raise UnsupportedMediaTypeError(
            "파일 확장자와 실제 이미지 형식이 일치하지 않습니다."
        )


async def _read_and_validate_public_asset(
    file: UploadFile,
    category: AssetCategory,
) -> tuple[bytes, str]:
    """카테고리별 파일 검증 후 바이트와 포맷을 반환한다."""
    data = await _read_upload_file(file)
    suffix = Path(file.filename or "").suffix.lower()
    content_type = file.content_type or "application/octet-stream"

    if category == AssetCategory.GARMENT:
        if suffix != ".glb":
            raise UnsupportedMediaTypeError(
                f"GLB 파일만 업로드할 수 있습니다. 지원하지 않는 확장자: {suffix or '(없음)'}"
            )
        if content_type not in ALLOWED_GLB_CONTENT_TYPES:
            raise UnsupportedMediaTypeError(
                f"지원하지 않는 MIME 타입입니다: {content_type}"
            )
        try:
            garment_service.validate_glb_magic(data)
        except ValueError as exc:
            raise UnsupportedMediaTypeError(str(exc)) from exc
        return data, "glb"

    if category == AssetCategory.BODY_PRESET:
        if suffix != ".vrm":
            raise UnsupportedMediaTypeError(
                f"VRM 파일만 업로드할 수 있습니다. 지원하지 않는 확장자: {suffix or '(없음)'}"
            )
        if content_type not in ALLOWED_VRM_CONTENT_TYPES:
            raise UnsupportedMediaTypeError(
                f"지원하지 않는 MIME 타입입니다: {content_type}"
            )
        try:
            garment_service.validate_glb_magic(data)
        except ValueError as exc:
            raise UnsupportedMediaTypeError(str(exc)) from exc
        return data, "vrm"

    if suffix not in ALLOWED_IMAGE_EXTENSIONS:
        raise UnsupportedMediaTypeError(
            f"PNG, JPG, WEBP 파일만 업로드할 수 있습니다. 지원하지 않는 확장자: {suffix or '(없음)'}"
        )
    if content_type not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise UnsupportedMediaTypeError(
            f"지원하지 않는 MIME 타입입니다: {content_type}"
        )

    detected_format = _validate_image_signature(data)
    _ensure_image_extension_matches(suffix, detected_format)
    return data, detected_format


@router.post(
    "/upload",
    response_model=PublicAssetUploadResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_asset(
    _current_user: Annotated[User, Depends(require_vendor_access)],
    category: Annotated[AssetCategory, Form(...)],
    file: UploadFile = File(...),
) -> PublicAssetUploadResponse:
    """에셋 파일을 공용 저장소에 업로드한다.

    - `garment`: GLB
    - `body_preset`: VRM
    - `thumbnail`: PNG/JPG/WEBP
    - 업로드 결과 URL은 이후 garment/body preset 생성 시 참조한다.
    """
    try:
        data, file_format = await _read_and_validate_public_asset(file, category)
    finally:
        await file.close()

    file_path, asset_url = _build_public_asset_destination(category, file_format)
    file_path.write_bytes(data)

    return PublicAssetUploadResponse(
        asset_url=asset_url,
        file_size=len(data),
        format=file_format,
        uploaded_at=datetime.now(timezone.utc),
    )
