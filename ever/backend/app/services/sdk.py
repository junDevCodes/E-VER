"""SDK 설정 관리 서비스를 제공한다."""

from __future__ import annotations

import hashlib
import json
import secrets
import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand import Brand
from app.models.sdk_config import SdkConfig

SDK_KEY_PREFIX = "ever_live_"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def generate_api_key() -> str:
    """암호학적으로 안전한 API 키를 생성한다."""
    return SDK_KEY_PREFIX + secrets.token_urlsafe(32)


def hash_api_key(api_key: str) -> str:
    """API 키를 SHA-256으로 해시한다."""
    return hashlib.sha256(api_key.encode("utf-8")).hexdigest()


def extract_prefix(api_key: str) -> str:
    """API 키의 표시용 프리픽스(16자)를 추출한다."""
    return api_key[:16]


def _serialize_json_field(value: list) -> str:
    """리스트를 JSON 문자열로 변환한다 (SQLite 호환)."""
    return json.dumps(value, ensure_ascii=False)


def _deserialize_json_field(value: str) -> list:
    """JSON 문자열을 리스트로 변환한다."""
    if isinstance(value, list):
        return value
    return json.loads(value)


async def create_sdk_config(
    db: AsyncSession,
    *,
    brand_id: uuid.UUID,
    client_name: str,
    permissions: list[str],
    rate_limit: int = 1000,
    allowed_origins: list[str] | None = None,
) -> tuple[SdkConfig, str]:
    """SDK 설정을 생성하고 (설정, 평문 키)를 반환한다."""
    # 브랜드 존재 확인
    brand = await db.get(Brand, brand_id)
    if brand is None:
        raise ValueError("브랜드를 찾을 수 없습니다.")

    api_key = generate_api_key()
    config = SdkConfig(
        brand_id=brand_id,
        api_key_hash=hash_api_key(api_key),
        api_key_prefix=extract_prefix(api_key),
        client_name=client_name,
        permissions=_serialize_json_field(permissions),
        rate_limit=rate_limit,
        allowed_origins=_serialize_json_field(allowed_origins or ["*"]),
    )
    db.add(config)
    await db.flush()
    return config, api_key


async def list_sdk_configs(
    db: AsyncSession,
    *,
    brand_id: uuid.UUID | None = None,
) -> list[SdkConfig]:
    """SDK 설정 목록을 반환한다. brand_id 지정 시 해당 브랜드만 필터링."""
    stmt = select(SdkConfig).order_by(SdkConfig.created_at.desc())
    if brand_id is not None:
        stmt = stmt.where(SdkConfig.brand_id == brand_id)
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_sdk_config(
    db: AsyncSession,
    config_id: uuid.UUID,
) -> SdkConfig | None:
    """SDK 설정 단건을 반환한다."""
    return await db.get(SdkConfig, config_id)


async def update_sdk_config(
    db: AsyncSession,
    config_id: uuid.UUID,
    **kwargs,
) -> SdkConfig | None:
    """SDK 설정을 갱신한다."""
    config = await db.get(SdkConfig, config_id)
    if config is None:
        return None

    updatable = {"client_name", "permissions", "rate_limit", "allowed_origins", "is_active"}
    updated = False
    for key, value in kwargs.items():
        if key not in updatable or value is None:
            continue
        if key in ("permissions", "allowed_origins"):
            value = _serialize_json_field(value)
        setattr(config, key, value)
        updated = True

    if updated:
        config.updated_at = _now()
        await db.flush()
    return config


async def deactivate_sdk_config(
    db: AsyncSession,
    config_id: uuid.UUID,
) -> bool:
    """SDK 설정을 비활성화한다 (소프트 삭제)."""
    config = await db.get(SdkConfig, config_id)
    if config is None:
        return False
    config.is_active = False
    config.updated_at = _now()
    await db.flush()
    return True


async def regenerate_api_key(
    db: AsyncSession,
    config_id: uuid.UUID,
) -> tuple[SdkConfig, str] | None:
    """API 키를 재생성한다. 기존 키는 즉시 무효화."""
    config = await db.get(SdkConfig, config_id)
    if config is None:
        return None

    new_key = generate_api_key()
    config.api_key_hash = hash_api_key(new_key)
    config.api_key_prefix = extract_prefix(new_key)
    config.updated_at = _now()
    await db.flush()
    return config, new_key


async def validate_api_key(
    db: AsyncSession,
    api_key: str,
) -> SdkConfig | None:
    """API 키를 검증하고 활성 설정을 반환한다."""
    key_hash = hash_api_key(api_key)
    stmt = select(SdkConfig).where(
        SdkConfig.api_key_hash == key_hash,
        SdkConfig.is_active.is_(True),
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


def check_origin_allowed(config: SdkConfig, origin: str | None) -> bool:
    """요청 Origin이 허용 목록에 포함되는지 확인한다."""
    origins = _deserialize_json_field(config.allowed_origins)
    if "*" in origins:
        return True
    if origin is None:
        return False
    return origin in origins


def get_permissions(config: SdkConfig) -> list[str]:
    """설정의 권한 목록을 반환한다."""
    return _deserialize_json_field(config.permissions)


def get_allowed_origins(config: SdkConfig) -> list[str]:
    """설정의 허용 Origin 목록을 반환한다."""
    return _deserialize_json_field(config.allowed_origins)
