"""의류 관리 API 엔드포인트를 제공한다."""

from __future__ import annotations

import shutil
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import GLB_DIR, RIGGED_DIR, settings
from app.core.deps import require_admin
from app.database import get_db
from app.models.schemas import (
    GarmentCreate,
    GarmentListResponse,
    GarmentResponse,
    GarmentUploadAcceptedResponse,
    PipelineStatus,
    PipelineStage,
    RigRequest,
    RigResponse,
)
from app.services import garment as garment_service
from app.services import pipeline as pipeline_service
from app.services.rigging import rig_garment

router = APIRouter(prefix="/api/v1/garment", tags=["garment"])
UPLOAD_CHUNK_SIZE = 1024 * 1024


async def _read_upload_image(image: UploadFile) -> bytes:
    """업로드 이미지를 제한 크기 내에서 청크 단위로 읽는다."""
    buffer = bytearray()

    while True:
        chunk = await image.read(UPLOAD_CHUNK_SIZE)
        if not chunk:
            break

        buffer.extend(chunk)
        if len(buffer) > settings.max_upload_size_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="업로드 가능한 최대 용량을 초과했습니다.",
            )

    return bytes(buffer)


@router.get("/", response_model=GarmentListResponse)
@router.get("/list", response_model=GarmentListResponse)
async def list_garments(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GarmentListResponse:
    """등록된 의류 목록을 반환한다."""
    items = await garment_service.list_garments(db)
    responses = [GarmentResponse.model_validate(item) for item in items]
    return GarmentListResponse(items=responses, total=len(responses))


@router.get("/{garment_id}", response_model=GarmentResponse)
async def get_garment(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GarmentResponse:
    """의류 상세 정보를 반환한다."""
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="의류를 찾을 수 없습니다."
        )

    return GarmentResponse.model_validate(garment)


@router.post(
    "/upload",
    response_model=GarmentUploadAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def upload_garment(
    db: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[object, Depends(require_admin)],
    name: Annotated[str, Form(...)],
    description: Annotated[str, Form()] = "",
    image: UploadFile | None = File(default=None),
) -> GarmentUploadAcceptedResponse:
    """의류 이미지와 메타데이터를 업로드한다."""
    try:
        garment_input = GarmentCreate.model_validate(
            {"name": name, "description": description}
        )
    except ValidationError as error:
        raise RequestValidationError(error.errors()) from error

    image_data: bytes | None = None

    if image is not None:
        try:
            if image.content_type is not None and not image.content_type.startswith(
                "image/"
            ):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="이미지 파일만 업로드할 수 있습니다.",
                )

            image_data = await _read_upload_image(image)
        finally:
            await image.close()

    sample_glb_path = GLB_DIR / "sample_garment.glb"
    if not sample_glb_path.exists():
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="TRELLIS stub 샘플 GLB를 찾을 수 없습니다.",
        )

    garment = await garment_service.create_garment(
        db,
        name=garment_input.name,
        description=garment_input.description,
        image_data=image_data,
        original_filename=image.filename if image is not None else None,
    )

    garment_id = str(garment.id)
    input_glb_path = pipeline_service.build_input_glb_path(garment_id)
    try:
        shutil.copy2(sample_glb_path, input_glb_path)

        garment.glb_url = f"/static/glb/{input_glb_path.name}"
        garment.model_url = garment.glb_url
        garment.rigged_glb_url = None
        garment.asset_error_message = None
        garment.stage = PipelineStage.RIGGING_PENDING
        await db.commit()
    except Exception:
        await db.rollback()
        if input_glb_path.exists():
            input_glb_path.unlink()
        raise

    pipeline_service.start_asset_pipeline(garment_id, input_glb_path)
    return GarmentUploadAcceptedResponse(
        id=garment.id,
        stage=PipelineStage.RIGGING_PENDING,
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
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="의류를 찾을 수 없습니다."
        )

    glb_url = garment.glb_url
    if not glb_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="리깅할 GLB 파일이 없습니다.",
        )

    request_body = req or RigRequest()
    previous_rigged_glb_url = garment.rigged_glb_url
    glb_filename = glb_url.split("/")[-1]
    input_path = str(GLB_DIR / glb_filename)
    rigged_filename = glb_filename.replace(".glb", "_rigged.glb")
    output_path = str(RIGGED_DIR / rigged_filename)

    await garment_service.update_garment_stage(
        db, garment_id, PipelineStage.RIGGING_IN_PROGRESS
    )
    result = await rig_garment(
        input_path=input_path,
        output_path=output_path,
        use_blender=request_body.use_blender,
    )

    if result["status"] == "success":
        rigged_url = f"/static/rigged/{rigged_filename}"
        await garment_service.update_garment_stage(
            db,
            garment_id,
            PipelineStage.READY,
            rigged_glb_url=rigged_url,
        )
        return RigResponse(
            status="success",
            message=result["message"],
            rigged_glb_url=rigged_url,
        )

    if result["status"] == "fallback":
        fallback_stage = (
            PipelineStage.READY
            if previous_rigged_glb_url
            else PipelineStage.RIGGING_FALLBACK
        )
        await garment_service.update_garment_stage(
            db,
            garment_id,
            fallback_stage,
            rigged_glb_url=previous_rigged_glb_url,
        )
        return RigResponse(
            status="fallback",
            message=result["message"],
            rigged_glb_url=previous_rigged_glb_url,
        )

    failure_stage = (
        PipelineStage.READY if previous_rigged_glb_url else PipelineStage.RIGGING_FAILED
    )
    await garment_service.update_garment_stage(
        db,
        garment_id,
        failure_stage,
        rigged_glb_url=previous_rigged_glb_url,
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
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="의류를 찾을 수 없습니다."
        )

    pipeline_status = garment_service.build_pipeline_status(garment)
    return PipelineStatus.model_validate(pipeline_status)
