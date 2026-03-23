"""SDK 설정 관리 API 엔드포인트를 제공한다."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_vendor_access, verify_brand_access
from app.core.exceptions import ForbiddenError, NotFoundError, ValidationError
from app.core.sdk_auth import (
    ApiKeyUnauthorizedError,
    reset_rate_limit_counter,
)
from app.database import get_db
from app.models.sdk_config import SdkConfig
from app.models.user import User
from app.schemas.sdk import (
    SdkConfigCreate,
    SdkConfigCreatedResponse,
    SdkConfigResponse,
    SdkConfigUpdate,
    SdkKeyRegenerateResponse,
    SdkValidateResponse,
)
from app.services import sdk as sdk_service

router = APIRouter(prefix="/api/v1/sdk", tags=["sdk"])


def _build_response(config: SdkConfig) -> SdkConfigResponse:
    """SdkConfig ORM → 응답 모델 (JSON 필드 역직렬화 포함)."""
    return SdkConfigResponse(
        id=config.id,
        brand_id=config.brand_id,
        api_key_prefix=config.api_key_prefix,
        client_name=config.client_name,
        permissions=sdk_service.get_permissions(config),
        rate_limit=config.rate_limit,
        allowed_origins=sdk_service.get_allowed_origins(config),
        is_active=config.is_active,
        created_at=config.created_at,
        updated_at=config.updated_at,
    )


@router.post(
    "/configs",
    response_model=SdkConfigCreatedResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_sdk_config(
    body: SdkConfigCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> SdkConfigCreatedResponse:
    """SDK 설정을 생성하고 API 키를 1회 반환한다.

    - vendor: brand_id 생략 시 자기 브랜드 자동 적용
    - manager/admin: brand_id 필수
    """
    resolved_brand_id = body.brand_id
    if current_user.is_vendor:
        resolved_brand_id = current_user.brand_id
    elif resolved_brand_id is None:
        raise ValidationError("manager/admin은 brand_id를 지정해야 합니다.")

    try:
        config, api_key = await sdk_service.create_sdk_config(
            db,
            brand_id=resolved_brand_id,
            client_name=body.client_name,
            permissions=body.permissions,
            rate_limit=body.rate_limit,
            allowed_origins=body.allowed_origins,
        )
        await db.commit()
    except ValueError as error:
        raise NotFoundError(str(error)) from error

    return SdkConfigCreatedResponse(
        id=config.id,
        brand_id=config.brand_id,
        api_key=api_key,
        api_key_prefix=config.api_key_prefix,
        client_name=config.client_name,
        permissions=sdk_service.get_permissions(config),
        rate_limit=config.rate_limit,
        allowed_origins=sdk_service.get_allowed_origins(config),
        is_active=config.is_active,
        created_at=config.created_at,
    )


@router.get("/configs", response_model=list[SdkConfigResponse])
async def list_sdk_configs(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> list[SdkConfigResponse]:
    """SDK 설정 목록을 반환한다.

    - vendor: 자기 브랜드만 조회
    - manager/admin: 전체 조회
    """
    brand_filter = current_user.brand_id if current_user.is_vendor else None
    configs = await sdk_service.list_sdk_configs(db, brand_id=brand_filter)
    return [_build_response(c) for c in configs]


@router.get("/configs/{config_id}", response_model=SdkConfigResponse)
async def get_sdk_config(
    config_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> SdkConfigResponse:
    """SDK 설정 단건을 반환한다."""
    config = await sdk_service.get_sdk_config(db, config_id)
    if config is None:
        raise NotFoundError("SDK 설정을 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, config.brand_id)

    return _build_response(config)


@router.put("/configs/{config_id}", response_model=SdkConfigResponse)
async def update_sdk_config(
    config_id: uuid.UUID,
    body: SdkConfigUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> SdkConfigResponse:
    """SDK 설정을 수정한다."""
    config = await sdk_service.get_sdk_config(db, config_id)
    if config is None:
        raise NotFoundError("SDK 설정을 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, config.brand_id)

    was_active = config.is_active
    update_data = body.model_dump(exclude_unset=True)
    updated = await sdk_service.update_sdk_config(db, config_id, **update_data)
    await db.commit()
    if was_active and not updated.is_active:
        reset_rate_limit_counter(updated.id)
    return _build_response(updated)


@router.delete("/configs/{config_id}")
async def deactivate_sdk_config(
    config_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> Response:
    """SDK 설정을 비활성화한다 (소프트 삭제)."""
    config = await sdk_service.get_sdk_config(db, config_id)
    if config is None:
        raise NotFoundError("SDK 설정을 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, config.brand_id)

    await sdk_service.deactivate_sdk_config(db, config_id)
    await db.commit()
    reset_rate_limit_counter(config_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/configs/{config_id}/regenerate-key",
    response_model=SdkKeyRegenerateResponse,
)
async def regenerate_sdk_key(
    config_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> SdkKeyRegenerateResponse:
    """API 키를 재생성한다. 기존 키는 즉시 무효화."""
    config = await sdk_service.get_sdk_config(db, config_id)
    if config is None:
        raise NotFoundError("SDK 설정을 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, config.brand_id)

    result = await sdk_service.regenerate_api_key(db, config_id)
    if result is None:
        raise NotFoundError("SDK 설정을 찾을 수 없습니다.")

    _, new_key = result
    await db.commit()
    reset_rate_limit_counter(config_id)
    return SdkKeyRegenerateResponse(
        api_key=new_key,
        api_key_prefix=sdk_service.extract_prefix(new_key),
    )


@router.post("/validate", response_model=SdkValidateResponse)
async def validate_sdk_key(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SdkValidateResponse:
    """SDK API 키를 검증하고 설정 정보를 반환한다.

    JWT 인증 불필요. X-API-Key 헤더만으로 검증.
    """
    api_key = request.headers.get("X-API-Key")
    if not api_key:
        raise ApiKeyUnauthorizedError("X-API-Key 헤더가 필요합니다.")

    config = await sdk_service.validate_api_key(db, api_key)
    if config is None:
        raise ApiKeyUnauthorizedError("유효하지 않은 API 키입니다.")

    origin = request.headers.get("Origin")
    if not sdk_service.check_origin_allowed(config, origin):
        raise ForbiddenError(f"허용되지 않은 Origin입니다: {origin or '(없음)'}")

    return SdkValidateResponse(
        valid=True,
        brand_id=config.brand_id,
        client_name=config.client_name,
        permissions=sdk_service.get_permissions(config),
        rate_limit=config.rate_limit,
    )
