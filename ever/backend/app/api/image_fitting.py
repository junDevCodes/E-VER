"""2D 이미지 피팅 API 엔드포인트를 제공한다."""

from __future__ import annotations

import logging
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.database import get_db
from app.models.image_fit_analysis import ImageFitAnalysis
from app.models.image_fitting_session import ImageFittingSession
from app.models.garment_size import GarmentSize
from app.schemas.image_fitting import (
    GenerateTaskResponse,
    ImageFitSessionResponse,
    RecognizeResponse,
)
from app.services.image_fitting import (
    ColabGPUError,
    build_garment_data,
    call_analyze,
    call_generate,
    call_recognize,
    check_colab_health,
    create_session,
    download_task_image,
    get_garment_with_sizes,
    poll_task,
    save_analysis_results,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/image-fitting", tags=["image-fitting"])


@router.get("/gpu-health")
async def gpu_health():
    """Colab GPU 서버 상태를 확인한다."""
    try:
        return await check_colab_health()
    except ColabGPUError as e:
        raise HTTPException(503, str(e)) from e


@router.post("/sessions", response_model=ImageFitSessionResponse)
async def create_fitting_session(
    person_image: UploadFile = File(...),
    garment_id: uuid.UUID = Form(...),
    height_cm: float = Form(...),
    weight_kg: float = Form(...),
    gender: str = Form(...),
    operation: str = Form("replace"),
    db: Annotated[AsyncSession, Depends(get_db)] = None,
):
    """2D 이미지 피팅 세션을 생성하고 핏 분석을 실행한다."""
    # ── 의류 조회 ──
    garment, sizes, attr = await get_garment_with_sizes(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")
    if not sizes:
        raise HTTPException(422, "의류에 등록된 사이즈 정보가 없습니다.")

    # ── 세션 생성 ──
    session = await create_session(
        db,
        user_id=None,
        garment_id=garment_id,
        height_cm=height_cm,
        weight_kg=weight_kg,
        gender=gender,
        operation=operation,
    )

    # ── Colab 호출 ──
    garment_data = build_garment_data(garment, sizes, attr)
    image_bytes = await person_image.read()

    try:
        colab_result = await call_analyze(
            person_image=image_bytes,
            height_cm=height_cm,
            weight_kg=weight_kg,
            gender=gender,
            garment_data=garment_data,
            operation=operation,
        )
    except ColabGPUError as e:
        session.status = "failed"
        session.error_message = str(e)
        await db.commit()
        raise HTTPException(503, f"GPU 서버 오류: {e}") from e

    # ── 에러 체크 ──
    if colab_result.get("error"):
        session.status = "failed"
        session.error_message = colab_result["error"]
        await db.commit()
        raise HTTPException(422, colab_result["error"])

    # ── 결과 저장 ──
    await save_analysis_results(db, session, garment_id, sizes, colab_result)
    session.status = "completed"
    await db.commit()
    await db.refresh(session)

    return session


@router.post(
    "/sessions/{session_id}/generate",
    response_model=GenerateTaskResponse,
)
async def generate_image(
    session_id: uuid.UUID,
    person_image: UploadFile = File(...),
    garment_image: UploadFile | None = File(None),
    size: str | None = Form(None),
    db: Annotated[AsyncSession, Depends(get_db)] = None,
):
    """세션의 특정 사이즈(또는 추천 사이즈)로 착장 이미지를 생성한다."""
    session = await db.get(ImageFittingSession, session_id)
    if session is None:
        raise NotFoundError("세션을 찾을 수 없습니다.")

    # size 지정 시 해당 사이즈의 analysis에서 prompt 조회
    if size:
        result = await db.execute(
            select(ImageFitAnalysis)
            .join(GarmentSize, ImageFitAnalysis.garment_size_id == GarmentSize.id)
            .where(
                ImageFitAnalysis.session_id == session_id,
                ImageFitAnalysis.is_wearable.is_(True),
                GarmentSize.size == size,
            )
        )
        analysis = result.scalar_one_or_none()
        if analysis is None:
            raise HTTPException(422, f"사이즈 '{size}'는 착용 불가능하거나 존재하지 않습니다.")
        prompt = analysis.prompt
        if not prompt:
            raise HTTPException(422, f"사이즈 '{size}'에 대한 프롬프트가 없습니다.")
    else:
        prompt = session.prompt
        if not prompt:
            raise HTTPException(422, "분석이 완료되지 않았거나 착용 가능한 사이즈가 없습니다.")

    image_bytes = await person_image.read()
    garment_bytes = (await garment_image.read()) if garment_image else None

    try:
        task_id = await call_generate(
            person_image=image_bytes,
            prompt=prompt,
            garment_image=garment_bytes,
        )
    except ColabGPUError as e:
        session.status = "failed"
        session.error_message = str(e)
        await db.commit()
        raise HTTPException(503, f"GPU 서버 오류: {e}") from e

    session.status = "generating"
    session.colab_task_id = task_id
    await db.commit()

    return GenerateTaskResponse(
        task_id=task_id,
        status="queued",
    )


@router.get(
    "/sessions/{session_id}/task",
    response_model=GenerateTaskResponse,
)
async def get_generate_status(
    session_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
):
    """이미지 생성 태스크 상태를 조회한다."""
    session = await db.get(ImageFittingSession, session_id)
    if session is None:
        raise NotFoundError("세션을 찾을 수 없습니다.")
    if not session.colab_task_id:
        raise HTTPException(422, "이미지 생성이 요청되지 않았습니다.")

    try:
        result = await poll_task(session.colab_task_id)
    except ColabGPUError as e:
        raise HTTPException(503, str(e)) from e

    return GenerateTaskResponse(**result)


@router.get("/sessions/{session_id}/analyses")
async def get_session_analyses(
    session_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
):
    """세션의 사이즈별 핏 분석 결과를 조회한다."""
    session = await db.get(ImageFittingSession, session_id)
    if session is None:
        raise NotFoundError("세션을 찾을 수 없습니다.")

    result = await db.execute(
        select(ImageFitAnalysis, GarmentSize.size)
        .join(GarmentSize, ImageFitAnalysis.garment_size_id == GarmentSize.id)
        .where(ImageFitAnalysis.session_id == session_id)
    )
    rows = result.all()
    return [
        {
            "id": str(a.id),
            "session_id": str(a.session_id),
            "garment_size_id": str(a.garment_size_id),
            "is_wearable": a.is_wearable,
            "overall_fit_label": a.overall_fit_label,
            "shoulder_ease_cm": a.shoulder_ease_cm,
            "chest_ease_cm": a.chest_ease_cm,
            "waist_ease_cm": a.waist_ease_cm,
            "hip_ease_cm": a.hip_ease_cm,
            "thigh_ease_cm": a.thigh_ease_cm,
            "shoulder_fit_label": a.shoulder_fit_label,
            "chest_fit_label": a.chest_fit_label,
            "waist_fit_label": a.waist_fit_label,
            "hip_fit_label": a.hip_fit_label,
            "sleeve_length_label": a.sleeve_length_label,
            "garment_length_label": a.garment_length_label,
            "unwearable_reason": a.unwearable_reason,
            "prompt": a.prompt,
            "size": size,
        }
        for a, size in rows
    ]


@router.get("/sessions/{session_id}/image")
async def get_generated_image(
    session_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
):
    """생성된 착장 이미지를 프록시하여 반환한다."""
    session = await db.get(ImageFittingSession, session_id)
    if session is None:
        raise NotFoundError("세션을 찾을 수 없습니다.")
    if not session.colab_task_id:
        raise HTTPException(422, "이미지 생성이 요청되지 않았습니다.")

    try:
        image_bytes = await download_task_image(session.colab_task_id)
    except ColabGPUError as e:
        raise HTTPException(503, str(e)) from e

    return Response(content=image_bytes, media_type="image/jpeg")


@router.post("/recognize", response_model=RecognizeResponse)
async def recognize_garment(
    garment_image: UploadFile = File(...),
):
    """의류 이미지를 분석하여 카테고리/닉네임/속성을 자동 인식한다."""
    image_bytes = await garment_image.read()
    try:
        result = await call_recognize(garment_image=image_bytes)
    except ColabGPUError as e:
        raise HTTPException(503, f"GPU 서버 오류: {e}") from e
    return result
