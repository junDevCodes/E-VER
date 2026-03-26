"""이미지 업로드 공통 검증 유틸리티를 제공한다.

garment image와 body-avatar photo가 동일한 정책을 사용한다.
"""

from __future__ import annotations

from pathlib import Path

from fastapi import UploadFile

from app.core.exceptions import (
    PayloadTooLargeError,
    UnsupportedMediaTypeError,
    ValidationError,
)

IMAGE_MAX_SIZE = 10 * 1024 * 1024  # 10MB
UPLOAD_CHUNK_SIZE = 1024 * 1024
ALLOWED_CONTENT_TYPES = frozenset({"image/png", "image/jpeg", "image/webp"})
ALLOWED_EXTENSIONS = frozenset({".png", ".jpg", ".jpeg", ".webp"})

_IMAGE_MAGIC_BYTES: dict[bytes, str] = {
    b"\x89PNG\r\n\x1a\n": "image/png",
    b"\xff\xd8\xff": "image/jpeg",
    b"RIFF": "image/webp",
}


def verify_magic_bytes(data: bytes) -> None:
    """파일의 매직 바이트를 검증하여 실제 이미지인지 확인한다."""
    if not data:
        raise ValidationError("빈 파일은 업로드할 수 없습니다.")

    for magic, _mime in _IMAGE_MAGIC_BYTES.items():
        if magic == b"RIFF":
            if data[:4] == b"RIFF" and len(data) >= 12 and data[8:12] == b"WEBP":
                return
        elif data.startswith(magic):
            return

    raise UnsupportedMediaTypeError(
        "파일 내용이 허용된 이미지 형식(PNG, JPEG, WebP)과 일치하지 않습니다."
    )


async def read_and_validate_image(file: UploadFile) -> tuple[bytes, str]:
    """이미지 파일을 읽고 MIME, 확장자, 크기, magic byte를 검증한다.

    Returns:
        (data, suffix) 튜플.
    """
    if not file.content_type:
        raise UnsupportedMediaTypeError(
            "MIME 타입 헤더가 누락되었습니다. Content-Type을 지정해 주세요."
        )

    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise UnsupportedMediaTypeError(
            f"지원하지 않는 이미지 형식입니다: {file.content_type}"
        )

    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise UnsupportedMediaTypeError(
            f"지원하지 않는 파일 확장자입니다: {suffix or '(없음)'}"
        )

    buffer = bytearray()
    while True:
        chunk = await file.read(UPLOAD_CHUNK_SIZE)
        if not chunk:
            break
        buffer.extend(chunk)
        if len(buffer) > IMAGE_MAX_SIZE:
            raise PayloadTooLargeError(
                "이미지 파일당 최대 10MB까지 업로드할 수 있습니다."
            )

    data = bytes(buffer)
    if not data:
        raise ValidationError("빈 파일은 업로드할 수 없습니다.")

    verify_magic_bytes(data)
    return data, suffix
