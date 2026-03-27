"""개인화 파이프라인 산출물 저장/조회 서비스를 제공한다.

모든 파일은 PRIVATE_FITTING_SESSION_DIR/{session_id}/ 아래에 격리 저장된다.
garments, garment_images, /static/uploads 경로에는 절대 접근하지 않는다.
"""

from __future__ import annotations

import logging
import shutil
import uuid
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import PRIVATE_FITTING_SESSION_DIR
from app.models.fitting_session_artifact import FittingSessionArtifact

logger = logging.getLogger(__name__)


def _session_dir(session_id: uuid.UUID) -> Path:
    """세션 전용 private 디렉토리 경로를 반환한다."""
    return PRIVATE_FITTING_SESSION_DIR / str(session_id)


def _ensure_session_dir(session_id: uuid.UUID) -> Path:
    """세션 디렉토리가 없으면 생성하고 경로를 반환한다."""
    d = _session_dir(session_id)
    d.mkdir(parents=True, exist_ok=True)
    return d


async def store_file(
    db: AsyncSession,
    *,
    session_id: uuid.UUID,
    artifact_key: str,
    artifact_type: str,
    stage: str,
    source_path: Path,
    media_type: str,
    file_name: str | None = None,
    garment_size_id: uuid.UUID | None = None,
    is_primary: bool = False,
    metadata: dict | None = None,
) -> FittingSessionArtifact:
    """파일을 private dir에 저장하고 artifact 레코드를 생성한다."""
    session_dir = _ensure_session_dir(session_id)
    dest_name = file_name or f"{artifact_key}{source_path.suffix}"
    dest_path = session_dir / dest_name

    # 파일 복사
    shutil.copy2(str(source_path), str(dest_path))
    size_bytes = dest_path.stat().st_size

    relative_path = f"{session_id}/{dest_name}"

    # 기존 artifact_key가 있으면 교체
    existing = await get_by_key(db, session_id, artifact_key)
    if existing is not None:
        old_path = PRIVATE_FITTING_SESSION_DIR / existing.relative_path
        if old_path.exists():
            old_path.unlink(missing_ok=True)
        existing.relative_path = relative_path
        existing.media_type = media_type
        existing.file_name = dest_name
        existing.size_bytes = size_bytes
        existing.is_primary = is_primary
        existing.garment_size_id = garment_size_id
        existing.metadata_json = metadata
        await db.flush()
        return existing

    artifact = FittingSessionArtifact(
        fitting_session_id=session_id,
        garment_size_id=garment_size_id,
        artifact_key=artifact_key,
        artifact_type=artifact_type,
        stage=stage,
        relative_path=relative_path,
        media_type=media_type,
        file_name=dest_name,
        size_bytes=size_bytes,
        is_primary=is_primary,
        metadata_json=metadata,
    )
    db.add(artifact)
    await db.flush()
    return artifact


async def store_bytes(
    db: AsyncSession,
    *,
    session_id: uuid.UUID,
    artifact_key: str,
    artifact_type: str,
    stage: str,
    data: bytes,
    media_type: str,
    file_name: str,
    garment_size_id: uuid.UUID | None = None,
    is_primary: bool = False,
    metadata: dict | None = None,
) -> FittingSessionArtifact:
    """바이트 데이터를 private dir에 저장하고 artifact 레코드를 생성한다."""
    session_dir = _ensure_session_dir(session_id)
    dest_path = session_dir / file_name
    dest_path.write_bytes(data)

    relative_path = f"{session_id}/{file_name}"

    existing = await get_by_key(db, session_id, artifact_key)
    if existing is not None:
        old_path = PRIVATE_FITTING_SESSION_DIR / existing.relative_path
        if old_path.exists():
            old_path.unlink(missing_ok=True)
        existing.relative_path = relative_path
        existing.media_type = media_type
        existing.file_name = file_name
        existing.size_bytes = len(data)
        existing.is_primary = is_primary
        existing.garment_size_id = garment_size_id
        existing.metadata_json = metadata
        await db.flush()
        return existing

    artifact = FittingSessionArtifact(
        fitting_session_id=session_id,
        garment_size_id=garment_size_id,
        artifact_key=artifact_key,
        artifact_type=artifact_type,
        stage=stage,
        relative_path=relative_path,
        media_type=media_type,
        file_name=file_name,
        size_bytes=len(data),
        is_primary=is_primary,
        metadata_json=metadata,
    )
    db.add(artifact)
    await db.flush()
    return artifact


async def get_by_key(
    db: AsyncSession,
    session_id: uuid.UUID,
    artifact_key: str,
) -> FittingSessionArtifact | None:
    """artifact_key로 단건 조회한다."""
    stmt = select(FittingSessionArtifact).where(
        FittingSessionArtifact.fitting_session_id == session_id,
        FittingSessionArtifact.artifact_key == artifact_key,
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def get_by_id(
    db: AsyncSession,
    artifact_id: uuid.UUID,
) -> FittingSessionArtifact | None:
    """artifact ID로 단건 조회한다."""
    return await db.get(FittingSessionArtifact, artifact_id)


async def list_artifacts(
    db: AsyncSession,
    session_id: uuid.UUID,
) -> list[FittingSessionArtifact]:
    """세션의 전체 산출물을 조회한다."""
    stmt = (
        select(FittingSessionArtifact)
        .where(FittingSessionArtifact.fitting_session_id == session_id)
        .order_by(FittingSessionArtifact.created_at.asc())
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


def resolve_artifact_path(artifact: FittingSessionArtifact) -> Path | None:
    """artifact의 실제 파일 경로를 반환한다."""
    p = PRIVATE_FITTING_SESSION_DIR / artifact.relative_path
    return p if p.exists() else None


def delete_session_files(session_id: uuid.UUID) -> None:
    """세션의 전체 private 파일을 삭제한다."""
    d = _session_dir(session_id)
    if d.exists():
        shutil.rmtree(str(d), ignore_errors=True)
        logger.info("세션 파일 삭제 완료: session_id=%s", session_id)
