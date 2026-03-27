"""SDK 클라이언트용 공개 API 엔드포인트를 제공한다.

X-API-Key 인증을 사용한다. JWT 인증 불필요.
기존 garment/fitting-session/body-preset 등의 읽기 전용 + 핏 평가 API.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.garment import _build_variant_response
from app.core.exceptions import NotFoundError
from app.core.sdk_auth import require_sdk_permission
from app.database import get_db
from app.models.sdk_config import SdkConfig
from app.schemas.garment import (
    FabricPhysicsResponse,
    GarmentDetailResponse,
    GarmentImageResponse,
    GarmentListResponse,
    GarmentResponse,
    GarmentSizeResponse,
    GarmentVariantResponse,
)
from app.services import garment as garment_service
from app.services.fabric_physics import resolve_fabric_physics, to_dict

router = APIRouter(prefix="/api/v1/sdk/public", tags=["sdk-public"])


def _ensure_sdk_brand_scope(config: SdkConfig, garment_brand_id: uuid.UUID) -> None:
    """SDK 키가 자기 브랜드 범위의 의류만 조회하도록 강제한다."""
    if garment_brand_id != config.brand_id:
        raise NotFoundError("의류를 찾을 수 없습니다.")


@router.get("/garments", response_model=GarmentListResponse)
async def sdk_list_garments(
    db: Annotated[AsyncSession, Depends(get_db)],
    config: Annotated[SdkConfig, Depends(require_sdk_permission("garment_catalog"))],
    category: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
) -> GarmentListResponse:
    """SDK: 의류 카탈로그를 조회한다."""
    items, total = await garment_service.list_garments(
        db,
        brand_id=config.brand_id,
        category=category,
        search=search,
        page=page,
        size=size,
    )
    responses = [GarmentResponse.model_validate(item) for item in items]
    return GarmentListResponse(items=responses, total=total, page=page, size=size)


@router.get("/garments/{garment_id}", response_model=GarmentDetailResponse)
async def sdk_get_garment(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    config: Annotated[SdkConfig, Depends(require_sdk_permission("garment_catalog"))],
) -> GarmentDetailResponse:
    """SDK: 의류 상세 정보를 반환한다."""
    garment = await garment_service.get_garment_detail(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")
    _ensure_sdk_brand_scope(config, garment.brand_id)

    variants = [_build_variant_response(v) for v in garment.variants]
    sizes = [GarmentSizeResponse.model_validate(s) for s in garment.sizes]
    response = GarmentDetailResponse.model_validate(garment)
    response.variants = variants
    response.sizes = sizes

    # 직물 물리 파라미터 산출
    physics = resolve_fabric_physics(garment.material, garment.category or "top")
    response.fabric_physics = FabricPhysicsResponse(**to_dict(physics))

    # 내부 이미지(vton_fullbody 등) 숨김
    public_images = await garment_service.list_public_garment_images(db, garment_id)
    response.images = [
        GarmentImageResponse.model_validate(img) for img in public_images
    ]
    return response


@router.get(
    "/garments/{garment_id}/sizes",
    response_model=list[GarmentSizeResponse],
)
async def sdk_list_garment_sizes(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    config: Annotated[SdkConfig, Depends(require_sdk_permission("garment_catalog"))],
) -> list[GarmentSizeResponse]:
    """SDK: 의류 사이즈 차트를 조회한다."""
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")
    _ensure_sdk_brand_scope(config, garment.brand_id)
    sizes = await garment_service.list_garment_sizes(db, garment_id)
    return [GarmentSizeResponse.model_validate(s) for s in sizes]


@router.get(
    "/garments/{garment_id}/variants",
    response_model=list[GarmentVariantResponse],
)
async def sdk_list_garment_variants(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    config: Annotated[SdkConfig, Depends(require_sdk_permission("garment_catalog"))],
) -> list[GarmentVariantResponse]:
    """SDK: 의류 변형 목록을 조회한다."""
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")
    _ensure_sdk_brand_scope(config, garment.brand_id)
    variants = await garment_service.list_garment_variants(db, garment_id)
    return [_build_variant_response(v) for v in variants]
