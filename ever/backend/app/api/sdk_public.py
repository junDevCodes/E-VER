"""SDK 클라이언트용 공개 API 엔드포인트를 제공한다.

X-API-Key 인증을 사용한다. JWT 인증 불필요.
읽기 API (garment_catalog 권한) + 쓰기 API (garment_manage 권한).
"""

from __future__ import annotations

import time
import uuid
from typing import Annotated

from fastapi import APIRouter, Body, Depends, File, Form, Query, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.garment import (
    _build_garment_image_destination,
    _build_variant_response,
    _read_image_file,
    MAX_FILES_PER_REQUEST,
    MAX_IMAGES_PER_GARMENT,
)
from app.core.exceptions import NotFoundError, ValidationError as AppValidationError
from app.core.sdk_auth import require_sdk_permission
from app.database import get_db
from app.models.sdk_config import SdkConfig
from app.schemas.garment import (
    SOURCE_IMAGE_TYPES,
    FabricPhysicsResponse,
    GarmentCreate,
    GarmentDetailResponse,
    GarmentImageResponse,
    GarmentListResponse,
    GarmentResponse,
    GarmentSizeResponse,
    GarmentVariantResponse,
)
from app.schemas.pipeline import Generate3DAcceptedResponse, Generate3DRequest
from app.services import garment as garment_service
from app.services import generate_3d as generate_3d_service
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


# ── 쓰기 API (garment_manage 권한) ────────────────────────────────


@router.post(
    "/garments",
    response_model=GarmentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def sdk_create_garment(
    body: GarmentCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    config: Annotated[SdkConfig, Depends(require_sdk_permission("garment_manage"))],
) -> GarmentResponse:
    """SDK: 의류를 생성한다. brand_id는 SDK 키의 브랜드로 강제 고정된다."""
    garment = await garment_service.create_garment(
        db,
        name=body.name,
        description=body.description,
        brand_id=config.brand_id,
        category=body.category,
        occlusion_hint=body.occlusion_hint,
        material=body.material,
        price=body.price,
        external_url=body.external_url,
        thumbnail_url=body.thumbnail_url,
        model_url=body.model_url,
        brand_id_verified=True,
    )
    await db.commit()
    return GarmentResponse.model_validate(garment)


@router.post(
    "/garments/{garment_id}/images",
    response_model=list[GarmentImageResponse],
    status_code=status.HTTP_201_CREATED,
)
async def sdk_upload_garment_images(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    config: Annotated[SdkConfig, Depends(require_sdk_permission("garment_manage"))],
    image_type: Annotated[str, Form(...)],
    files: list[UploadFile] = File(...),
) -> list[GarmentImageResponse]:
    """SDK: 의류 이미지를 업로드한다."""
    if image_type not in SOURCE_IMAGE_TYPES:
        raise AppValidationError(
            f"image_type은 {', '.join(sorted(SOURCE_IMAGE_TYPES))} 중 하나여야 합니다."
        )

    if len(files) > MAX_FILES_PER_REQUEST:
        raise AppValidationError(
            f"한 번에 최대 {MAX_FILES_PER_REQUEST}개의 파일만 업로드할 수 있습니다."
        )

    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")
    _ensure_sdk_brand_scope(config, garment.brand_id)

    existing_count = await garment_service.count_public_garment_images(db, garment_id)
    if existing_count + len(files) > MAX_IMAGES_PER_GARMENT:
        remaining = MAX_IMAGES_PER_GARMENT - existing_count
        raise AppValidationError(
            f"의류당 최대 {MAX_IMAGES_PER_GARMENT}장까지 등록할 수 있습니다. "
            f"현재 {existing_count}장이 등록되어 있어 {remaining}장만 추가할 수 있습니다."
        )

    base_index = int(time.time() * 1000) % 1_000_000
    image_entries: list[tuple[str, str]] = []
    try:
        for idx, file in enumerate(files):
            data = await _read_image_file(file)
            dest_path, public_url = _build_garment_image_destination(
                garment_id.hex,
                base_index + idx,
                file.filename,
            )
            dest_path.write_bytes(data)
            image_entries.append((public_url, file.filename or ""))
    finally:
        for file in files:
            await file.close()

    images = await garment_service.create_garment_images(
        db, garment_id, image_type, image_entries,
    )
    await db.commit()
    return [GarmentImageResponse.model_validate(img) for img in images]


@router.post(
    "/garments/{garment_id}/generate-3d",
    response_model=Generate3DAcceptedResponse,
)
async def sdk_request_generate_3d(
    garment_id: uuid.UUID,
    body: Annotated[Generate3DRequest, Body(default_factory=Generate3DRequest)],
    db: Annotated[AsyncSession, Depends(get_db)],
    config: Annotated[SdkConfig, Depends(require_sdk_permission("garment_manage"))],
) -> Generate3DAcceptedResponse:
    """SDK: 3D 모델 생성을 요청한다."""
    if not generate_3d_service.is_generate_3d_enabled():
        raise NotFoundError(
            "현재 환경에서는 내부 generate-3d 기능이 비활성화되어 있습니다."
        )

    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")
    _ensure_sdk_brand_scope(config, garment.brand_id)

    command, status_response = await generate_3d_service.prepare_generate_3d_request(
        db, garment, body,
    )
    await db.commit()

    generate_3d_service.start_generate_3d_pipeline(
        command.garment_id,
        image_path=command.image_path,
        front_path=command.front_path,
        back_path=command.back_path,
        category=command.category,
        include_measurements=command.include_measurements,
        target_fit_types=command.target_fit_types,
    )

    return Generate3DAcceptedResponse(
        garment_id=garment_id,
        asset_status=status_response.internal_status,
        status_url=f"/api/v1/pipeline/{garment_id}",
        message="내부 generate-3d 요청이 접수되었습니다.",
        include_measurements=body.include_measurements,
        target_fit_types=body.target_fit_types,
    )
