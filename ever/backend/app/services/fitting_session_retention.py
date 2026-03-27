"""개인화 파이프라인 데이터 보존/정리 서비스를 제공한다.

guest/미동의 세션의 retention_expires_at 이후 자동 정리:
- private 파일 삭제
- fitting_session_artifacts 삭제 (CASCADE)
- orphan pipeline_jobs(subject_type='fitting_session') 삭제
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone

from sqlalchemy import delete, select

from app import database
from app.core.config import get_settings
from app.models.fitting_session import FittingSession
from app.models.pipeline_job import PipelineJob
from app.services.fitting_session_artifact import delete_session_files

logger = logging.getLogger(__name__)

_cleanup_task: asyncio.Task | None = None


async def _purge_expired_sessions() -> int:
    """만료된 세션의 데이터를 정리한다. 정리된 건수를 반환한다."""
    now = datetime.now(timezone.utc)
    purged = 0

    try:
        async with database.async_session_factory() as db:
            stmt = (
                select(FittingSession)
                .where(
                    FittingSession.retention_expires_at.is_not(None),
                    FittingSession.retention_expires_at < now,
                )
            )
            result = await db.execute(stmt)
            expired_sessions = list(result.scalars().all())

            for session in expired_sessions:
                session_id = session.id

                # private 파일 삭제
                delete_session_files(session_id)

                # orphan pipeline_jobs 삭제
                await db.execute(
                    delete(PipelineJob).where(
                        PipelineJob.subject_type == "fitting_session",
                        PipelineJob.subject_id == session_id,
                    )
                )

                # artifacts는 CASCADE로 자동 삭제됨
                # session 자체는 유지하되 retention 필드만 정리
                session.retention_expires_at = None
                purged += 1

            if purged > 0:
                await db.commit()
                logger.info("만료 세션 %d건 정리 완료", purged)

    except Exception:
        logger.exception("세션 retention 정리 중 오류")

    return purged


async def _cleanup_loop() -> None:
    """주기적으로 만료 세션을 정리하는 백그라운드 루프."""
    settings = get_settings()
    interval = settings.fitting_session_cleanup_interval_seconds
    logger.info("Fitting session cleanup 시작 (주기: %d초)", interval)

    while True:
        await _purge_expired_sessions()
        await asyncio.sleep(interval)


def start_cleanup_worker() -> asyncio.Task | None:
    """cleanup 워커를 시작한다."""
    global _cleanup_task
    if _cleanup_task is not None and not _cleanup_task.done():
        return _cleanup_task
    _cleanup_task = asyncio.create_task(_cleanup_loop())
    return _cleanup_task


def stop_cleanup_worker() -> None:
    """cleanup 워커를 중지한다."""
    global _cleanup_task
    if _cleanup_task is not None and not _cleanup_task.done():
        _cleanup_task.cancel()
    _cleanup_task = None
