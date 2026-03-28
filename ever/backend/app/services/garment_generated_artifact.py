"""카탈로그 고정모델 파이프라인 산출물 저장/조회 서비스."""

from __future__ import annotations

import logging
import shutil
import uuid
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import CATALOG_GENERATED_DIR
from app.models.garment_generated_artifact import GarmentGeneratedArtifact

logger = logging.getLogger(__name__)


def _artifact_dir(garment_id: uuid.UUID, size_id: uuid.UUID) -> Path:
    return CATALOG_GENERATED_DIR / str(garment_id) / str(size_id)


async def upsert_artifact(
    db: AsyncSession,
    *,
    garment_id: uuid.UUID,
    garment_size_id: uuid.UUID,
    artifact_type: str,
    model_gender: str,
    source_path: Path,
    media_type: str,
    file_name: str,
    pipeline_job_id: uuid.UUID | None = None,
    metadata: dict | None = None,
) -> GarmentGeneratedArtifact:
    """산출물을 저장하고 DB를 upsert한다."""
    dest_dir = _artifact_dir(garment_id, garment_size_id)
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_path = dest_dir / file_name
    shutil.copy2(str(source_path), str(dest_path))
    size_bytes = dest_path.stat().st_size
    relative_path = f"{garment_id}/{garment_size_id}/{file_name}"

    # 기존 레코드 조회
    stmt = select(GarmentGeneratedArtifact).where(
        GarmentGeneratedArtifact.garment_id == garment_id,
        GarmentGeneratedArtifact.garment_size_id == garment_size_id,
        GarmentGeneratedArtifact.artifact_type == artifact_type,
    )
    result = await db.execute(stmt)
    existing = result.scalar_one_or_none()

    if existing is not None:
        existing.relative_path = relative_path
        existing.media_type = media_type
        existing.file_name = file_name
        existing.size_bytes = size_bytes
        existing.model_gender = model_gender
        existing.pipeline_job_id = pipeline_job_id
        existing.metadata_json = metadata
        await db.flush()
        return existing

    artifact = GarmentGeneratedArtifact(
        garment_id=garment_id,
        garment_size_id=garment_size_id,
        artifact_type=artifact_type,
        model_gender=model_gender,
        relative_path=relative_path,
        media_type=media_type,
        file_name=file_name,
        size_bytes=size_bytes,
        pipeline_job_id=pipeline_job_id,
        metadata_json=metadata,
    )
    db.add(artifact)
    await db.flush()
    return artifact


async def list_artifacts(
    db: AsyncSession,
    garment_id: uuid.UUID,
    artifact_type: str | None = None,
) -> list[GarmentGeneratedArtifact]:
    """garment의 산출물 목록을 조회한다."""
    stmt = select(GarmentGeneratedArtifact).where(
        GarmentGeneratedArtifact.garment_id == garment_id,
    )
    if artifact_type:
        stmt = stmt.where(GarmentGeneratedArtifact.artifact_type == artifact_type)
    stmt = stmt.order_by(GarmentGeneratedArtifact.created_at.asc())
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_artifact(
    db: AsyncSession,
    artifact_id: uuid.UUID,
) -> GarmentGeneratedArtifact | None:
    return await db.get(GarmentGeneratedArtifact, artifact_id)


def resolve_artifact_path(artifact: GarmentGeneratedArtifact) -> Path | None:
    p = CATALOG_GENERATED_DIR / artifact.relative_path
    return p if p.exists() else None
