"""의류 관리 API 엔드포인트를 제공한다."""

from __future__ import annotations

import asyncio
import shutil
import uuid
from pathlib import Path
from typing import Annotated

import anyio
from fastapi import (
    APIRouter,
    Body,
    Depends,
    File,
    Form,
    Query,
    Response,
    UploadFile,
    status,
)
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import GLB_DIR, RIGGED_DIR, UPLOAD_DIR as _UPLOAD_DIR_CFG, settings
from app.core.deps import get_optional_user, require_admin, require_vendor_access, verify_brand_access
from app.core.utils import supports_parameter
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    InternalError,
    NotFoundError,
    PayloadTooLargeError,
    ValidationError as AppValidationError,
)
from app.models.user import User
from app.core.paths import resolve_mesh_path
from app.database import get_db
from app.schemas.garment import (
    SOURCE_IMAGE_TYPES,
    AssetUploadResponse,
    FabricPhysicsResponse,
    GarmentCreate,
    GarmentDetailResponse,
    GarmentImageResponse,
    GarmentImageUpdate,
    GarmentListResponse,
    GarmentResponse,
    GarmentSizeBulkCreate,
    GarmentSizeResponse,
    GarmentSizeUpdate,
    GarmentUpdate,
    GarmentUploadAcceptedResponse,
    GarmentVariantCreate,
    GarmentVariantResponse,
    GarmentVariantUpdate,
    PipelineStage,
)
from app.schemas.pipeline import (
    Generate3DAcceptedResponse,
    Generate3DRequest,
    PipelineStatus,
    RigRequest,
    RigResponse,
)
from app.models.garment_variant import GarmentVariant
from app.services import garment as garment_service
from app.services import generate_3d as generate_3d_service
from app.services import pipeline as pipeline_service
from app.services.fabric_physics import resolve_fabric_physics, to_dict
from app.services.rigging import rig_garment

from app.core.image_validation import (
    ALLOWED_EXTENSIONS as ALLOWED_IMAGE_EXTENSIONS,
    UPLOAD_CHUNK_SIZE,
    read_and_validate_image as _read_image_file_validated,
)

router = APIRouter(prefix="/api/v1/garment", tags=["garment"])
MAX_FILES_PER_REQUEST = 10  # 요청당 최대 파일 수
MAX_IMAGES_PER_GARMENT = 20  # 의류당 최대 이미지 수


def is_generate_3d_enabled() -> bool:
    """내부 generate-3d 기능 활성화 여부를 반환한다."""
    return generate_3d_service.is_generate_3d_enabled()


def _start_asset_pipeline(
    garment_id: str,
    input_glb_path: Path,
    category: str,
) -> None:
    """테스트 monkeypatch와 실제 구현 모두 호환되게 파이프라인을 시작한다."""
    if supports_parameter(pipeline_service.start_asset_pipeline, "category"):
        pipeline_service.start_asset_pipeline(
            garment_id,
            input_glb_path,
            category=category,
        )
        return

    pipeline_service.start_asset_pipeline(garment_id, input_glb_path)


async def _rig_garment_compat(
    *,
    input_path: str,
    output_path: str | None,
    use_blender: bool,
    category: str,
) -> dict[str, str]:
    """테스트 monkeypatch와 실제 구현 모두 호환되게 리깅 함수를 호출한다."""
    kwargs: dict[str, object] = {
        "input_path": input_path,
        "output_path": output_path,
        "use_blender": use_blender,
    }
    if supports_parameter(rig_garment, "category"):
        kwargs["category"] = category

    return await rig_garment(**kwargs)


async def _read_upload_image(image: UploadFile) -> bytes:
    """업로드 이미지를 제한 크기 내에서 청크 단위로 읽는다."""
    buffer = bytearray()

    while True:
        chunk = await image.read(UPLOAD_CHUNK_SIZE)
        if not chunk:
            break

        buffer.extend(chunk)
        if len(buffer) > settings.max_upload_size_bytes:
            raise PayloadTooLargeError()

    return bytes(buffer)


@router.get("/", response_model=GarmentListResponse)
@router.get("/list", response_model=GarmentListResponse)
async def list_garments(
    db: Annotated[AsyncSession, Depends(get_db)],
    category: Annotated[str | None, Query(description="카테고리 필터")] = None,
    search: Annotated[str | None, Query(description="이름 검색어")] = None,
    page: Annotated[int, Query(ge=1, description="페이지 번호")] = 1,
    size: Annotated[int, Query(ge=1, le=100, description="페이지 크기")] = 20,
) -> GarmentListResponse:
    """카테고리, 검색어, 페이지네이션을 적용한 의류 목록을 반환한다."""
    items, total = await garment_service.list_garments(
        db,
        category=category,
        search=search,
        page=page,
        size=size,
    )
    responses = [GarmentResponse.model_validate(item) for item in items]
    return GarmentListResponse(items=responses, total=total, page=page, size=size)


@router.post(
    "/",
    response_model=GarmentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_garment(
    body: GarmentCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User | None, Depends(get_optional_user)] = None,
) -> GarmentResponse:
    """JSON 기반으로 의류를 생성한다.

    - 비로그인: brand_id 필수.
    - vendor: brand_id를 생략하면 자기 브랜드가 자동 적용된다. 다른 브랜드 지정 시 403.
    - manager/admin: brand_id 필수. 존재하지 않으면 404.
    """
    # vendor 브랜드 스코핑
    resolved_brand_id = body.brand_id
    if current_user is None:
        # 비로그인: 기본 브랜드 자동 사용
        try:
            resolved_brand_id = await garment_service.resolve_brand_id(
                db, None, allow_default_brand=True,
            )
        except ValueError as error:
            raise NotFoundError(str(error)) from error
    else:
        if not current_user.role_enum.has_vendor_access():
            raise ForbiddenError("운영자 권한이 필요합니다.")
        if current_user.is_vendor:
            # vendor는 자기 브랜드만 허용, brand_id 생략 시 자동 적용
            if resolved_brand_id is None:
                resolved_brand_id = current_user.brand_id
            else:
                verify_brand_access(current_user, resolved_brand_id)
        else:
            # manager/admin은 brand_id 필수
            if resolved_brand_id is None:
                raise AppValidationError("manager/admin은 brand_id를 지정해야 합니다.")

        # brand_id 존재 검증
        try:
            resolved_brand_id = await garment_service.resolve_brand_id(
                db,
                resolved_brand_id,
            )
        except ValueError as error:
            raise NotFoundError(str(error)) from error

    garment = await garment_service.create_garment(
        db,
        name=body.name,
        description=body.description,
        brand_id=resolved_brand_id,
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

    # model_url이 직접 지정된 경우 리깅 파이프라인 자동 시작
    if body.model_url:
        input_path = await pipeline_service._resolve_pipeline_input_path(
            str(garment.id), body.model_url
        )
        if input_path is not None:
            _start_asset_pipeline(
                str(garment.id),
                input_path,
                body.category or "dress",
            )

    return GarmentResponse.model_validate(garment)


@router.get("/{garment_id}", response_model=GarmentDetailResponse)
async def get_garment(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GarmentDetailResponse:
    """의류 상세 정보를 brand, images, sizes, variants와 함께 반환한다."""
    garment = await garment_service.get_garment_detail(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    variants = [_build_variant_response(v) for v in garment.variants]
    sizes = [GarmentSizeResponse.model_validate(s) for s in garment.sizes]
    physics = resolve_fabric_physics(garment.material, garment.category)
    response = GarmentDetailResponse.model_validate(garment)
    response.variants = variants
    response.sizes = sizes
    response.fabric_physics = FabricPhysicsResponse(**to_dict(physics))

    # internal 이미지(tpose_*) 숨김 — source-only 목록으로 명시적 덮어쓰기
    public_images = await garment_service.list_public_garment_images(db, garment_id)
    response.images = [
        GarmentImageResponse.model_validate(img) for img in public_images
    ]
    return response


@router.post(
    "/{garment_id}/generate-3d",
    response_model=Generate3DAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def request_generate_3d(
    garment_id: uuid.UUID,
    body: Annotated[Generate3DRequest, Body(default_factory=Generate3DRequest)],
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> Generate3DAcceptedResponse:
    """내부 generate-3d 파이프라인을 feature flag 뒤에서 요청한다."""
    if not is_generate_3d_enabled():
        raise NotFoundError(
            "현재 환경에서는 내부 generate-3d 기능이 비활성화되어 있습니다."
        )

    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    command, status_response = await generate_3d_service.prepare_generate_3d_request(
        db,
        garment,
        body,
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


# ── 상품 이미지 API ──────────────────────────────────────────────


def _build_garment_image_destination(
    garment_id: str,
    index: int,
    original_filename: str | None,
) -> tuple[Path, str]:
    """이미지를 저장할 파일 경로와 공개 URL을 반환한다."""
    from app.core.config import UPLOAD_DIR as _UPLOAD_DIR

    suffix = Path(original_filename or "").suffix.lower()
    if suffix not in ALLOWED_IMAGE_EXTENSIONS:
        suffix = ".png"

    filename = f"{garment_id}_{index:03d}{suffix}"
    return _UPLOAD_DIR / filename, f"/static/uploads/{filename}"


async def _read_image_file(file: UploadFile) -> bytes:
    """이미지 파일을 읽고 크기, 타입, 매직 바이트를 검증한다.

    공통 helper(image_validation.py)를 사용하되, 기존 호출 시그니처(bytes 반환)를 유지한다.
    """
    data, _suffix = await _read_image_file_validated(file)
    return data


@router.post(
    "/{garment_id}/images",
    response_model=list[GarmentImageResponse],
    status_code=status.HTTP_201_CREATED,
)
async def upload_garment_images(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User | None, Depends(get_optional_user)] = None,
    image_type: Annotated[str, Form(...)] = "front",
    files: list[UploadFile] = File(...),
) -> list[GarmentImageResponse]:
    """상품 이미지를 업로드한다.

    - 다중 파일 업로드를 지원한다 (요청당 최대 10개).
    - 의류당 최대 20장까지 등록할 수 있다.
    - vendor: 자기 브랜드 상품만 업로드 가능하다.
    - 파일당 최대 10MB, PNG/JPG/WEBP만 허용한다.
    - 매직 바이트 검증으로 실제 이미지 파일 여부를 확인한다.
    """
    # image_type 검증 — 공개 API는 source 타입만 허용
    if image_type not in SOURCE_IMAGE_TYPES:
        raise AppValidationError(
            f"image_type은 {', '.join(sorted(SOURCE_IMAGE_TYPES))} 중 하나여야 합니다."
        )

    # 요청당 파일 수 검증
    if len(files) > MAX_FILES_PER_REQUEST:
        raise AppValidationError(
            f"한 번에 최대 {MAX_FILES_PER_REQUEST}개의 파일만 업로드할 수 있습니다."
        )

    # 의류 존재 확인
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    # RBAC: 로그인 사용자는 vendor 이상 권한 필요
    if current_user is not None and not current_user.role_enum.has_vendor_access():
        raise ForbiddenError("운영자 권한이 필요합니다.")

    # vendor 브랜드 스코핑
    if current_user is not None and current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    # 의류당 이미지 수 검증 (source 이미지만 카운트)
    existing_count = await garment_service.count_public_garment_images(db, garment_id)
    if existing_count + len(files) > MAX_IMAGES_PER_GARMENT:
        remaining = MAX_IMAGES_PER_GARMENT - existing_count
        raise AppValidationError(
            f"의류당 최대 {MAX_IMAGES_PER_GARMENT}장까지 등록할 수 있습니다. "
            f"현재 {existing_count}장이 등록되어 있어 {remaining}장만 추가할 수 있습니다."
        )

    # 파일 읽기 및 저장
    import time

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

    # DB에 이미지 레코드 생성
    images = await garment_service.create_garment_images(
        db,
        garment_id,
        image_type,
        image_entries,
    )
    await db.commit()

    # front 이미지 업로드 시에만 파이프라인 자동 트리거
    if image_type == "front" and garment.asset_status in {
        PipelineStage.UPLOADED,
        PipelineStage.RIGGING_FAILED,
    }:
        asyncio.ensure_future(pipeline_service.maybe_trigger_pipeline(garment_id))

    return [GarmentImageResponse.model_validate(img) for img in images]


@router.get(
    "/{garment_id}/images",
    response_model=list[GarmentImageResponse],
)
async def list_garment_images(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[GarmentImageResponse]:
    """특정 의류의 공개(source) 이미지 목록을 조회한다.

    internal 타입(tpose_*)은 제외된다.
    is_primary=true인 이미지가 우선 정렬된다.
    """
    # 의류 존재 확인
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    images = await garment_service.list_public_garment_images(db, garment_id)
    return [GarmentImageResponse.model_validate(img) for img in images]


@router.put(
    "/{garment_id}/images/{image_id}",
    response_model=GarmentImageResponse,
)
async def update_garment_image(
    garment_id: uuid.UUID,
    image_id: uuid.UUID,
    body: GarmentImageUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> GarmentImageResponse:
    """이미지 메타데이터(sort_order, is_primary)를 수정한다.

    - vendor: 자기 브랜드 상품만 수정 가능하다.
    - is_primary=true 설정 시 기존 대표 이미지는 자동 해제된다.
    """
    # 의류 존재 및 권한 확인
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    update_data = body.model_dump(exclude_unset=True)
    if not update_data:
        # 변경 사항 없으면 현재 상태 그대로 반환 (source-only lookup)
        image = await garment_service.get_public_garment_image(db, garment_id, image_id)
        if image is None:
            raise NotFoundError("이미지를 찾을 수 없습니다.")
        return GarmentImageResponse.model_validate(image)

    # source-only lookup — internal row이면 404
    source_check = await garment_service.get_public_garment_image(
        db, garment_id, image_id
    )
    if source_check is None:
        raise NotFoundError("이미지를 찾을 수 없습니다.")

    image = await garment_service.update_garment_image(
        db,
        garment_id,
        image_id,
        **update_data,
    )
    if image is None:
        raise NotFoundError("이미지를 찾을 수 없습니다.")

    await db.commit()
    return GarmentImageResponse.model_validate(image)


@router.delete("/{garment_id}/images/{image_id}")
async def delete_garment_image(
    garment_id: uuid.UUID,
    image_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> Response:
    """이미지를 삭제한다.

    - vendor: 자기 브랜드 상품만 삭제 가능하다.
    """
    # 의류 존재 및 권한 확인
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    # source-only lookup — internal row이면 404
    source_check = await garment_service.get_public_garment_image(
        db, garment_id, image_id
    )
    if source_check is None:
        raise NotFoundError("이미지를 찾을 수 없습니다.")

    deleted = await garment_service.delete_garment_image(db, garment_id, image_id)
    if not deleted:
        raise NotFoundError("이미지를 찾을 수 없습니다.")

    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{garment_id}", response_model=GarmentResponse)
async def update_garment(
    garment_id: uuid.UUID,
    body: GarmentUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> GarmentResponse:
    """의류 메타데이터를 수정한다.

    - vendor: 자기 브랜드 상품만 수정 가능하다.
    - manager/admin: 모든 브랜드 상품을 수정할 수 있다.
    - brand_id와 asset_status는 변경할 수 없다.
    """
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    # vendor 브랜드 스코핑
    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    # None이 아닌 필드만 추출하여 갱신
    update_data = body.model_dump(exclude_unset=True)
    if not update_data:
        return GarmentResponse.model_validate(garment)

    updated = await garment_service.update_garment(
        db,
        garment_id,
        **update_data,
    )
    await db.commit()
    return GarmentResponse.model_validate(updated)


@router.delete("/{garment_id}")
async def delete_garment(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> Response:
    """의류를 삭제한다.

    - vendor: 자기 브랜드 상품만 삭제 가능하다.
    - manager/admin: 모든 브랜드 상품을 삭제할 수 있다.
    - cascade로 images, sizes, variants도 함께 삭제된다.
    """
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    # vendor 브랜드 스코핑
    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    await garment_service.delete_garment(db, garment_id)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _build_variant_response(variant: GarmentVariant) -> GarmentVariantResponse:
    """variant와 연결된 garment_size 정보를 평탄화하여 응답 모델로 변환한다."""
    size_data: dict = {}
    if variant.garment_size is not None:
        gs = variant.garment_size
        size_data = {
            "size": gs.size,
            "fit_type": gs.fit_type,
            "shoulder_width_cm": float(gs.shoulder_width_cm)
            if gs.shoulder_width_cm
            else None,
            "chest_cm": float(gs.chest_cm) if gs.chest_cm else None,
            "total_length_cm": float(gs.total_length_cm)
            if gs.total_length_cm
            else None,
            "waist_cm": float(gs.waist_cm) if gs.waist_cm else None,
            "hip_cm": float(gs.hip_cm) if gs.hip_cm else None,
            "sleeve_length_cm": float(gs.sleeve_length_cm)
            if gs.sleeve_length_cm
            else None,
            "inseam_cm": float(gs.inseam_cm) if gs.inseam_cm else None,
            "rise_cm": float(gs.rise_cm) if gs.rise_cm else None,
            "thigh_cm": float(gs.thigh_cm) if gs.thigh_cm else None,
            "hem_cm": float(gs.hem_cm) if gs.hem_cm else None,
        }

    return GarmentVariantResponse(
        id=variant.id,
        color=variant.color,
        pattern=variant.pattern,
        is_default=variant.is_default,
        model_url=variant.model_url,
        **size_data,
    )


# ── 사이즈(sizes) API ──────────────────────────────────────────────


@router.get(
    "/{garment_id}/sizes",
    response_model=list[GarmentSizeResponse],
)
async def list_garment_sizes(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[GarmentSizeResponse]:
    """특정 의류의 사이즈 차트(실측 정보)를 조회한다.

    인증 없이 공개적으로 조회할 수 있다.
    """
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    sizes = await garment_service.list_garment_sizes(db, garment_id)
    return [GarmentSizeResponse.model_validate(s) for s in sizes]


@router.post(
    "/{garment_id}/sizes",
    response_model=list[GarmentSizeResponse],
    status_code=status.HTTP_201_CREATED,
)
async def create_garment_sizes(
    garment_id: uuid.UUID,
    body: GarmentSizeBulkCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User | None, Depends(get_optional_user)] = None,
) -> list[GarmentSizeResponse]:
    """의류 사이즈 차트를 일괄 등록/갱신한다.

    - (garment_id, size, fit_type) 기준으로 upsert한다.
    - vendor: 자기 브랜드 상품에만 사이즈를 등록할 수 있다.
    """
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    # RBAC: 로그인 사용자는 vendor 이상 권한 필요
    if current_user is not None and not current_user.role_enum.has_vendor_access():
        raise ForbiddenError("운영자 권한이 필요합니다.")

    if current_user is not None and current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    size_entries = [entry.model_dump() for entry in body.sizes]
    sizes = await garment_service.bulk_upsert_garment_sizes(
        db, garment_id, size_entries,
    )
    await db.commit()

    return [GarmentSizeResponse.model_validate(s) for s in sizes]


@router.put(
    "/{garment_id}/sizes/{size_id}",
    response_model=GarmentSizeResponse,
)
async def update_garment_size(
    garment_id: uuid.UUID,
    size_id: uuid.UUID,
    body: GarmentSizeUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> GarmentSizeResponse:
    """사이즈 실측 치수를 수정한다.

    - vendor: 자기 브랜드 상품만 수정 가능하다.
    """
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    update_data = body.model_dump(exclude_unset=True)
    if not update_data:
        existing = await garment_service.get_garment_size(db, garment_id, size_id)
        if existing is None:
            raise NotFoundError("사이즈를 찾을 수 없습니다.")
        return GarmentSizeResponse.model_validate(existing)

    size_label = update_data.pop("size", None)
    fit_type = update_data.pop("fit_type", None)

    try:
        updated = await garment_service.update_garment_size(
            db, garment_id, size_id,
            size=size_label, fit_type=fit_type,
            measurements=update_data,
        )
        if updated is None:
            raise NotFoundError("사이즈를 찾을 수 없습니다.")

        await db.commit()
    except NotFoundError:
        raise
    except Exception as exc:
        await db.rollback()
        if "uq_garment_size" in str(exc).lower() or "unique" in str(exc).lower():
            raise ConflictError(
                "동일한 사이즈/핏 타입 조합이 이미 존재합니다."
            ) from exc
        raise

    return GarmentSizeResponse.model_validate(updated)


@router.delete("/{garment_id}/sizes/{size_id}")
async def delete_garment_size(
    garment_id: uuid.UUID,
    size_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> Response:
    """사이즈를 삭제한다.

    - vendor: 자기 브랜드 상품만 삭제 가능하다.
    - cascade로 연결된 variants도 함께 삭제된다.
    """
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    deleted = await garment_service.delete_garment_size(db, garment_id, size_id)
    if not deleted:
        raise NotFoundError("사이즈를 찾을 수 없습니다.")

    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── 변형(variant) API ──────────────────────────────────────────────


@router.get(
    "/{garment_id}/variants",
    response_model=list[GarmentVariantResponse],
)
async def list_garment_variants(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[GarmentVariantResponse]:
    """특정 의류의 변형 목록을 조회한다.

    인증 없이 공개적으로 조회할 수 있다.
    variant + garment_size 정보를 평탄화하여 반환한다.
    """
    # 의류 존재 확인
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    variants = await garment_service.list_garment_variants(db, garment_id)
    return [_build_variant_response(v) for v in variants]


@router.post(
    "/{garment_id}/variants",
    response_model=GarmentVariantResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_garment_variant(
    garment_id: uuid.UUID,
    body: GarmentVariantCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> GarmentVariantResponse:
    """의류 변형을 생성한다.

    - garment_sizes를 (garment_id, size, fit_type) 기준으로 자동 upsert한다.
    - vendor: 자기 브랜드 상품에만 변형을 생성할 수 있다.
    - 동일한 (garment_size_id, color, pattern) 조합이 이미 존재하면 409를 반환한다.
    """
    # 의류 존재 확인
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    # vendor 브랜드 스코핑
    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    # 실측 치수 딕셔너리 구성
    measurements = {
        "shoulder_width_cm": body.shoulder_width_cm,
        "chest_cm": body.chest_cm,
        "total_length_cm": body.total_length_cm,
        "waist_cm": body.waist_cm,
        "hip_cm": body.hip_cm,
        "sleeve_length_cm": body.sleeve_length_cm,
        "inseam_cm": body.inseam_cm,
        "rise_cm": body.rise_cm,
        "thigh_cm": body.thigh_cm,
        "hem_cm": body.hem_cm,
    }

    try:
        variant = await garment_service.create_garment_variant(
            db,
            garment_id,
            color=body.color,
            pattern=body.pattern,
            is_default=body.is_default,
            model_url=body.model_url,
            size=body.size,
            fit_type=body.fit_type,
            measurements=measurements,
        )
        await db.commit()
    except Exception as exc:
        await db.rollback()
        # IntegrityError → 중복 변형 (uq_variant 위반)
        if "uq_variant" in str(exc).lower() or "unique" in str(exc).lower():
            raise ConflictError(
                "동일한 사이즈/색상/패턴 조합의 변형이 이미 존재합니다."
            ) from exc
        raise

    return _build_variant_response(variant)


@router.put(
    "/{garment_id}/variants/{variant_id}",
    response_model=GarmentVariantResponse,
)
async def update_garment_variant(
    garment_id: uuid.UUID,
    variant_id: uuid.UUID,
    body: GarmentVariantUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> GarmentVariantResponse:
    """의류 변형을 수정한다.

    - 전송된 필드만 갱신한다 (exclude_unset).
    - size/fit_type 변경 시 garment_sizes를 upsert한다.
    - vendor: 자기 브랜드 상품만 수정 가능하다.
    - 동일한 (garment_size_id, color, pattern) 조합이 이미 존재하면 409를 반환한다.
    """
    # 의류 존재 확인
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    # vendor 브랜드 스코핑
    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    update_data = body.model_dump(exclude_unset=True)
    if not update_data:
        # 변경 사항 없으면 현재 상태 그대로 반환
        variant = await garment_service.get_garment_variant(
            db,
            garment_id,
            variant_id,
        )
        if variant is None:
            raise NotFoundError("변형을 찾을 수 없습니다.")
        return _build_variant_response(variant)

    # size/fit_type/실측 치수를 별도로 추출
    size = update_data.pop("size", None)
    fit_type = update_data.pop("fit_type", None)
    measurements = {
        field: update_data.pop(field, None)
        for field in (
            "shoulder_width_cm",
            "chest_cm",
            "total_length_cm",
            "waist_cm",
            "hip_cm",
            "sleeve_length_cm",
            "inseam_cm",
            "rise_cm",
            "thigh_cm",
            "hem_cm",
        )
    }

    try:
        variant = await garment_service.update_garment_variant(
            db,
            garment_id,
            variant_id,
            size=size,
            fit_type=fit_type,
            measurements=measurements,
            **update_data,
        )
        if variant is None:
            raise NotFoundError("변형을 찾을 수 없습니다.")

        await db.commit()
    except NotFoundError:
        raise
    except Exception as exc:
        await db.rollback()
        if "uq_variant" in str(exc).lower() or "unique" in str(exc).lower():
            raise ConflictError(
                "동일한 사이즈/색상/패턴 조합의 변형이 이미 존재합니다."
            ) from exc
        raise

    return _build_variant_response(variant)


@router.delete("/{garment_id}/variants/{variant_id}")
async def delete_garment_variant(
    garment_id: uuid.UUID,
    variant_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> Response:
    """의류 변형을 삭제한다.

    - vendor: 자기 브랜드 상품만 삭제 가능하다.
    - manager/admin: 모든 브랜드 상품의 변형을 삭제할 수 있다.
    """
    # 의류 존재 확인
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    # vendor 브랜드 스코핑
    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    deleted = await garment_service.delete_garment_variant(
        db,
        garment_id,
        variant_id,
    )
    if not deleted:
        raise NotFoundError("변형을 찾을 수 없습니다.")

    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── 의류 에셋 연결 API ──────────────────────────────────────────────


GLB_MAX_SIZE = 50 * 1024 * 1024  # GLB 파일 최대 50MB
ALLOWED_GLB_CONTENT_TYPES = {"model/gltf-binary", "application/octet-stream"}


async def _read_and_validate_glb(file: UploadFile) -> bytes:
    """GLB 파일을 읽고 확장자, MIME, 용량, 매직 바이트를 검증한다."""
    from app.core.exceptions import (
        PayloadTooLargeError as _PTE,
        UnsupportedMediaTypeError as _UME,
        ValidationError as _VE,
    )

    suffix = Path(file.filename or "").suffix.lower()
    if suffix != ".glb":
        raise _UME(
            f"GLB 파일만 업로드할 수 있습니다. 지원하지 않는 확장자: {suffix or '(없음)'}"
        )

    content_type = file.content_type or "application/octet-stream"
    if content_type not in ALLOWED_GLB_CONTENT_TYPES:
        raise _UME(f"지원하지 않는 MIME 타입입니다: {content_type}")

    buffer = bytearray()
    while True:
        chunk = await file.read(UPLOAD_CHUNK_SIZE)
        if not chunk:
            break
        buffer.extend(chunk)
        if len(buffer) > GLB_MAX_SIZE:
            raise _PTE("GLB 파일은 최대 50MB까지 업로드할 수 있습니다.")

    data = bytes(buffer)
    if not data:
        raise _VE("빈 파일은 업로드할 수 없습니다.")

    try:
        garment_service.validate_glb_magic(data)
    except ValueError as exc:
        raise _UME(str(exc)) from exc

    return data


@router.put(
    "/{garment_id}/asset",
    response_model=AssetUploadResponse,
    status_code=status.HTTP_200_OK,
)
async def attach_garment_asset(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
    file: UploadFile = File(...),
) -> AssetUploadResponse:
    """의류에 원본 GLB를 업로드하고 자동 파이프라인을 시작한다.

    - 업로드된 GLB는 파이프라인 입력 경로(`assets/glb/{garment_id}.glb`)에 저장한다.
    - garment.model_url을 원본 GLB URL로 갱신하고 asset_status를 rigging_pending으로 전환한다.
    - 저장 후 lowpoly/리깅 백그라운드 파이프라인을 즉시 시작한다.
    - vendor: 자기 브랜드 상품만 연결 가능하다.
    """
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    try:
        data = await _read_and_validate_glb(file)
    finally:
        await file.close()

    from datetime import datetime, timezone

    try:
        asset_url, input_glb_path = await garment_service.replace_garment_source_asset(
            db,
            garment_id,
            data,
        )
        await db.commit()
    except ValueError as exc:
        raise NotFoundError(str(exc)) from exc

    _start_asset_pipeline(
        str(garment.id),
        input_glb_path,
        garment.category or "dress",
    )

    return AssetUploadResponse(
        asset_url=asset_url,
        asset_id=garment_id,
        uploaded_at=datetime.now(timezone.utc),
    )


@router.delete("/{garment_id}/asset")
async def detach_garment_asset(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> Response:
    """의류에서 에셋 연결을 해제한다.

    - model_url을 null로 설정하고 asset_status를 uploaded로 되돌린다.
    - 이전 에셋은 다른 참조가 없을 때만 디스크에서 삭제한다.
    - vendor: 자기 브랜드 상품만 해제 가능하다.
    """
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    await garment_service.detach_garment_asset(db, garment_id)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── 변형 에셋 연결 API ──────────────────────────────────────────────


@router.put(
    "/{garment_id}/variants/{variant_id}/asset",
    response_model=AssetUploadResponse,
    status_code=status.HTTP_200_OK,
)
async def attach_variant_asset(
    garment_id: uuid.UUID,
    variant_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
    file: UploadFile = File(...),
) -> AssetUploadResponse:
    """변형에 GLB 에셋을 업로드하여 연결한다.

    - 이전 에셋은 다른 참조가 없을 때만 디스크에서 삭제한다.
    - variant.model_url을 갱신한다.
    - vendor: 자기 브랜드 상품만 연결 가능하다.
    """
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    try:
        data = await _read_and_validate_glb(file)
    finally:
        await file.close()

    from datetime import datetime, timezone

    try:
        asset_id, asset_url = await garment_service.upload_garment_asset(
            db,
            garment_id,
            data,
            variant_id=variant_id,
        )
        await db.commit()
    except ValueError as exc:
        raise NotFoundError(str(exc)) from exc

    return AssetUploadResponse(
        asset_url=asset_url,
        asset_id=asset_id,
        uploaded_at=datetime.now(timezone.utc),
    )


@router.delete("/{garment_id}/variants/{variant_id}/asset")
async def detach_variant_asset(
    garment_id: uuid.UUID,
    variant_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> Response:
    """변형에서 에셋 연결을 해제한다.

    - variant.model_url을 null로 설정한다.
    - 이전 에셋은 다른 참조가 없을 때만 디스크에서 삭제한다.
    - vendor: 자기 브랜드 상품만 해제 가능하다.
    """
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    detached = await garment_service.detach_variant_asset(
        db,
        garment_id,
        variant_id,
    )
    if not detached:
        raise NotFoundError("변형을 찾을 수 없습니다.")

    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/upload",
    response_model=GarmentUploadAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def upload_garment(
    db: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[object, Depends(require_admin)],
    name: Annotated[str, Form(...)],
    category: Annotated[str, Form()] = "top",
    occlusion_hint: Annotated[str | None, Form()] = None,
    description: Annotated[str, Form()] = "",
    brand_id: Annotated[uuid.UUID | None, Form()] = None,
    material: Annotated[str | None, Form()] = None,
    price: Annotated[str | None, Form()] = None,
    external_url: Annotated[str | None, Form()] = None,
    image: UploadFile | None = File(default=None),
) -> GarmentUploadAcceptedResponse:
    """의류 이미지와 메타데이터를 업로드한다."""
    if brand_id is None:
        raise AppValidationError("의류 업로드 시 brand_id를 지정해야 합니다.")

    try:
        resolved_brand_id = await garment_service.resolve_brand_id(db, brand_id)
    except ValueError as error:
        raise NotFoundError(str(error)) from error

    # 가격 문자열을 Decimal로 변환
    parsed_price = None
    if price is not None and price.strip():
        try:
            from decimal import Decimal, InvalidOperation

            parsed_price = Decimal(price.strip())
        except (InvalidOperation, ValueError):
            raise AppValidationError("가격은 유효한 숫자여야 합니다.")

    try:
        garment_input = GarmentCreate.model_validate(
            {
                "name": name,
                "category": category,
                "occlusion_hint": occlusion_hint,
                "description": description,
                "brand_id": resolved_brand_id,
                "material": material if material and material.strip() else None,
                "price": parsed_price,
                "external_url": external_url
                if external_url and external_url.strip()
                else None,
            }
        )
    except ValidationError as error:
        raise RequestValidationError(error.errors()) from error

    image_data: bytes | None = None

    if image is not None:
        try:
            if image.content_type is not None and not image.content_type.startswith(
                "image/"
            ):
                raise AppValidationError("이미지 파일만 업로드할 수 있습니다.")

            image_data = await _read_upload_image(image)
        finally:
            await image.close()

    garment = await garment_service.create_garment(
        db,
        name=garment_input.name,
        description=garment_input.description,
        brand_id=garment_input.brand_id,
        category=garment_input.category,
        occlusion_hint=garment_input.occlusion_hint,
        material=garment_input.material,
        price=garment_input.price,
        external_url=garment_input.external_url,
        image_data=image_data,
        original_filename=image.filename if image is not None else None,
        brand_id_verified=True,
    )

    garment_id = str(garment.id)
    garment_category = garment_input.category or "top"
    input_glb_path = pipeline_service.build_input_glb_path(garment_id)

    # 이미지가 있으면 GarmentImage(front) row를 생성한다 (복구 가능하게)
    image_file_path = None
    if image_data is not None:
        image_suffix = Path(image.filename or "").suffix.lower() if image else ".png"
        if image_suffix not in {".png", ".jpg", ".jpeg", ".webp"}:
            image_suffix = ".png"
        image_file_path = _UPLOAD_DIR_CFG / f"{garment_id}_src{image_suffix}"
        image_file_path.parent.mkdir(parents=True, exist_ok=True)
        image_file_path.write_bytes(image_data)

        # front image row 생성
        front_url = f"/static/uploads/{garment_id}_src{image_suffix}"
        await garment_service.create_garment_images(
            db,
            garment.id,
            "front",
            [(front_url, image.filename or "")],
        )

    from app.services.trellis import is_trellis_available

    if is_trellis_available() and image_file_path is not None:
        # TRELLIS 경로: 전체 파이프라인 (이미지 → 3D → 리깅)
        garment.asset_error_message = None
        garment.asset_status = PipelineStage.TRELLIS_PENDING
        await db.commit()

        pipeline_service.start_full_pipeline(
            garment_id,
            input_glb_path,
            category=garment_category,
            image_path=image_file_path,
            front_path=image_file_path,
        )
        return GarmentUploadAcceptedResponse(
            id=garment.id,
            asset_status=PipelineStage.TRELLIS_PENDING,
        )

    if image_file_path is not None:
        # 이미지가 있는데 runtime disabled/misconfigured → sample fallback 금지
        # uploaded 상태 유지, 202 반환
        await db.commit()
        return GarmentUploadAcceptedResponse(
            id=garment.id,
            asset_status=PipelineStage.UPLOADED,
        )

    # 이미지 없는 legacy stub 흐름 — sample GLB 복사 후 리깅
    sample_glb_path = GLB_DIR / "sample_garment.glb"
    if not await anyio.Path(sample_glb_path).exists():
        raise InternalError("TRELLIS stub 샘플 GLB를 찾을 수 없습니다.")

    try:
        await anyio.to_thread.run_sync(
            lambda: shutil.copy2(sample_glb_path, input_glb_path)
        )

        garment.model_url = f"/static/glb/{input_glb_path.name}"
        garment.asset_error_message = None
        garment.asset_status = PipelineStage.RIGGING_PENDING
        await db.commit()
    except Exception:
        await db.rollback()
        if await anyio.Path(input_glb_path).exists():
            await anyio.Path(input_glb_path).unlink()
        raise

    _start_asset_pipeline(garment_id, input_glb_path, garment_category)
    return GarmentUploadAcceptedResponse(
        id=garment.id,
        asset_status=PipelineStage.RIGGING_PENDING,
    )


@router.post("/{garment_id}/rig", response_model=RigResponse)
async def rig_garment_endpoint(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[object, Depends(require_admin)],
    req: RigRequest | None = None,
) -> RigResponse:
    """의류 GLB에 대한 리깅을 수행한다."""
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    model_url = garment.model_url
    if not model_url:
        raise AppValidationError("리깅할 GLB 파일이 없습니다.")

    request_body = req or RigRequest()
    previous_stage = garment.asset_status
    previous_model_url = garment.model_url
    can_keep_previous_asset = previous_model_url is not None and previous_stage in {
        PipelineStage.READY,
        PipelineStage.RIGGING_FALLBACK,
    }
    input_path = resolve_mesh_path(model_url)
    if input_path is None:
        raise AppValidationError("지원하지 않는 GLB 경로입니다.")

    input_path = str(input_path)
    glb_filename = Path(input_path).name
    rigged_filename = (
        glb_filename
        if model_url.startswith("/static/rigged/")
        else glb_filename.replace(".glb", "_rigged.glb")
    )
    output_path = str(RIGGED_DIR / rigged_filename)

    await garment_service.update_garment_stage(
        db, garment_id, PipelineStage.RIGGING_IN_PROGRESS
    )
    garment_category = getattr(garment, "category", "dress") or "dress"
    result = await _rig_garment_compat(
        input_path=input_path,
        output_path=output_path,
        use_blender=request_body.use_blender,
        category=garment_category,
    )

    if result["status"] == "success":
        rigged_url = f"/static/rigged/{rigged_filename}"
        await garment_service.update_garment_stage(
            db,
            garment_id,
            PipelineStage.READY,
            model_url=rigged_url,
            asset_error_message=None,
        )
        return RigResponse(
            status="success",
            message=result["message"],
            rigged_glb_url=rigged_url,
        )

    if result["status"] == "fallback":
        fallback_stage = (
            previous_stage
            if can_keep_previous_asset
            else PipelineStage.RIGGING_FALLBACK
        )
        await garment_service.update_garment_stage(
            db,
            garment_id,
            fallback_stage,
            model_url=previous_model_url,
            asset_error_message=result["message"],
        )
        return RigResponse(
            status="fallback",
            message=result["message"],
            rigged_glb_url=previous_model_url,
        )

    failure_stage = (
        previous_stage if can_keep_previous_asset else PipelineStage.RIGGING_FAILED
    )
    await garment_service.update_garment_stage(
        db,
        garment_id,
        failure_stage,
        model_url=previous_model_url,
        asset_error_message=result["message"],
    )
    return RigResponse(status="error", message=result["message"])


@router.get("/{garment_id}/status", response_model=PipelineStatus)
async def get_pipeline_status(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PipelineStatus:
    """의류 파이프라인 상태를 반환한다."""
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    pipeline_status = garment_service.build_pipeline_status(garment)
    return PipelineStatus.model_validate(pipeline_status)
