"""의류 메타데이터와 파이프라인 상태를 관리한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import GLB_DIR, RIGGED_DIR, UPLOAD_DIR
from app.models.garment import Garment
from app.models.schemas import PipelineStage

ALLOWED_IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp"}
PIPELINE_PROGRESS: dict[str, int] = {
    PipelineStage.UPLOADED: 10,
    PipelineStage.TRELLIS_PENDING: 20,
    PipelineStage.TRELLIS_COMPLETE: 25,
    PipelineStage.RIGGING_PENDING: 30,
    PipelineStage.RIGGING_IN_PROGRESS: 50,
    PipelineStage.RIGGING_COMPLETE: 80,
    PipelineStage.RIGGING_FAILED: 100,
    PipelineStage.RIGGING_FALLBACK: 100,
    PipelineStage.READY: 100,
}
PIPELINE_MESSAGES: dict[str, str] = {
    PipelineStage.UPLOADED: "이미지 업로드가 완료되었습니다.",
    PipelineStage.TRELLIS_PENDING: "3D 모델 생성을 대기 중입니다.",
    PipelineStage.TRELLIS_COMPLETE: "기본 GLB 모델 준비가 완료되었습니다.",
    PipelineStage.RIGGING_PENDING: "리깅 작업을 대기 중입니다.",
    PipelineStage.RIGGING_IN_PROGRESS: "리깅 작업을 진행 중입니다.",
    PipelineStage.RIGGING_COMPLETE: "리깅 결과 생성이 완료되었습니다.",
    PipelineStage.RIGGING_FAILED: "리깅 파이프라인 실행에 실패했습니다.",
    PipelineStage.RIGGING_FALLBACK: "Blender 없이 원본 GLB를 그대로 서빙합니다.",
    PipelineStage.READY: "프론트엔드에서 사용할 준비가 완료되었습니다.",
}


def _now() -> datetime:
    """현재 UTC 시각을 반환한다."""
    return datetime.now(timezone.utc)


def _build_image_destination(
    garment_id: str,
    original_filename: str | None,
) -> tuple[Path, str]:
    """업로드 이미지를 저장할 경로와 공개 URL을 반환한다."""
    suffix = Path(original_filename or "").suffix.lower()
    if suffix not in ALLOWED_IMAGE_SUFFIXES:
        suffix = ".png"

    filename = f"{garment_id}{suffix}"
    return UPLOAD_DIR / filename, f"/static/uploads/{filename}"


async def list_garments(
    db: AsyncSession,
    skip: int = 0,
    limit: int = 100,
) -> list[Garment]:
    """생성 시각 역순으로 의류 목록을 반환한다."""
    stmt = select(Garment).order_by(Garment.created_at.desc()).offset(skip).limit(limit)
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_garment(db: AsyncSession, garment_id: uuid.UUID) -> Garment | None:
    """의류 단건 정보를 반환한다."""
    return await db.get(Garment, garment_id)


async def create_garment(
    db: AsyncSession,
    name: str,
    description: str,
    image_data: bytes | None = None,
    original_filename: str | None = None,
) -> Garment:
    """새 의류를 생성하고 업로드 이미지를 저장한다."""
    garment_id = uuid.uuid4()
    garment = Garment(
        id=garment_id,
        name=name,
        description=description,
        stage=PipelineStage.UPLOADED,
    )

    # 이미지 저장
    if image_data is not None:
        image_path, image_url = _build_image_destination(
            garment_id.hex, original_filename
        )
        image_path.write_bytes(image_data)
        garment.original_image_url = image_url

    db.add(garment)
    await db.flush()
    return garment


async def update_garment_stage(
    db: AsyncSession,
    garment_id: uuid.UUID,
    stage: PipelineStage,
    **kwargs: Any,
) -> Garment | None:
    """의류 상태와 부가 정보를 갱신한다."""
    garment = await db.get(Garment, garment_id)
    if garment is None:
        return None

    garment.stage = stage
    garment.updated_at = _now()

    for key, value in kwargs.items():
        if hasattr(garment, key):
            setattr(garment, key, value)

    await db.flush()
    return garment


def build_pipeline_status(garment: Garment) -> dict[str, Any]:
    """응답용 파이프라인 상태 정보를 생성한다."""
    stage = garment.stage
    return {
        "garment_id": str(garment.id),
        "stage": stage,
        "progress": PIPELINE_PROGRESS.get(stage, 0.0),
        "message": PIPELINE_MESSAGES.get(stage, "파이프라인 상태를 확인 중입니다."),
    }


async def seed_sample_garment(db: AsyncSession) -> Garment | None:
    """샘플 의류 메타데이터를 시드한다. 이미 존재하면 기존 레코드를 반환한다."""
    sample_glb = GLB_DIR / "sample_garment.glb"
    rigged_glb = RIGGED_DIR / "sample_garment_rigged.glb"

    if not sample_glb.exists():
        return None

    # 이미 샘플 의류가 있는지 확인
    stmt = select(Garment).where(Garment.name == "Sample T-Shirt").limit(1)
    result = await db.execute(stmt)
    existing = result.scalar_one_or_none()
    if existing is not None:
        return existing

    stage = (
        PipelineStage.READY if rigged_glb.exists() else PipelineStage.TRELLIS_COMPLETE
    )
    garment = Garment(
        name="Sample T-Shirt",
        description="샘플 GLB로 준비된 기본 의류입니다.",
        stage=stage,
        glb_url="/static/glb/sample_garment.glb",
        rigged_glb_url="/static/rigged/sample_garment_rigged.glb"
        if rigged_glb.exists()
        else None,
    )
    db.add(garment)
    await db.flush()
    return garment
