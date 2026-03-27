"""의류 에셋 파이프라인의 비동기 실행을 관리한다.

선형 파이프라인: Trellis → UniRig → Masking
동시성 제어, 재시도 로직, 백그라운드 스캐너를 포함한다.
pipeline_jobs 테이블로 세밀한 단계별 상태를 추적한다.
"""

from __future__ import annotations

import asyncio
import logging
import shutil
import uuid
from pathlib import Path

from app import database
from app.core.config import GLB_DIR, RIGGED_DIR, get_settings
from app.core.paths import resolve_mesh_path
from app.schemas.garment import PipelineStage
from app.services import garment as garment_service
from app.services import pipeline_job as job_service

logger = logging.getLogger(__name__)
_background_tasks: set[asyncio.Task[object]] = set()

# 동시성 제어 — 동일 garment에 대한 중복 파이프라인 실행을 방지한다.
_garment_locks: dict[uuid.UUID, asyncio.Lock] = {}
_locks_lock = asyncio.Lock()

# 백그라운드 스캐너 태스크
_scanner_task: asyncio.Task[None] | None = None


async def get_garment_lock(garment_id: uuid.UUID) -> asyncio.Lock:
    """garment별 비동기 락을 스레드 안전하게 반환한다."""
    async with _locks_lock:
        if garment_id not in _garment_locks:
            _garment_locks[garment_id] = asyncio.Lock()
        return _garment_locks[garment_id]


def _remove_file_if_exists(file_path: Path) -> None:
    """부분 생성된 파일이 있으면 제거한다."""
    if file_path.exists():
        file_path.unlink()


def _build_rigged_url(filename: str) -> str:
    """리깅 완료 GLB 공개 URL을 생성한다."""
    return f"/static/rigged/{filename}"


async def _materialize_pipeline_input(
    garment_id: str,
    source_path: Path,
) -> Path:
    """임의 경로의 원본 GLB를 파이프라인 표준 입력 경로로 복사한다."""
    canonical_input_path = build_input_glb_path(garment_id)
    source_path = source_path.expanduser().resolve()
    canonical_input_path.parent.mkdir(parents=True, exist_ok=True)

    if source_path != canonical_input_path:
        await asyncio.to_thread(shutil.copy2, source_path, canonical_input_path)

    return canonical_input_path


async def _resolve_pipeline_input_path(
    garment_id: str,
    model_url: str | None,
) -> Path | None:
    """스캔 대상 의류의 실제 파이프라인 입력 GLB 경로를 결정한다."""
    canonical_input_path = build_input_glb_path(garment_id)
    if canonical_input_path.exists():
        return canonical_input_path

    if not model_url:
        return None

    resolved_path = resolve_mesh_path(model_url)
    if resolved_path is None:
        return None

    resolved_path = resolved_path.expanduser().resolve()
    if not resolved_path.exists() or resolved_path.suffix.lower() != ".glb":
        return None

    return await _materialize_pipeline_input(garment_id, resolved_path)


async def _update_pipeline_state(
    garment_id: uuid.UUID,
    stage: PipelineStage,
    **kwargs: str | None,
) -> None:
    """별도 세션으로 의류 파이프라인 상태를 갱신한다."""
    async with database.async_session_factory() as db:
        await garment_service.update_garment_stage(db, garment_id, stage, **kwargs)
        await db.commit()


async def _increment_pipeline_retry_count(garment_id: uuid.UUID) -> None:
    """파이프라인 재시도 횟수를 1 증가시킨다."""
    async with database.async_session_factory() as db:
        garment = await garment_service.get_garment(db, garment_id)
        if garment is not None:
            garment.pipeline_retry_count = (garment.pipeline_retry_count or 0) + 1
            await db.commit()


# ── 리깅 파이프라인 (UniRig → Masking) ──────────────────────────


def _ensure_runtime_ready() -> None:
    """UniRig + Masking 런타임이 준비되지 않으면 즉시 실패시킨다."""
    from app.services.masking import is_masking_available
    from app.services.unirig import is_unirig_available

    if not is_unirig_available():
        raise RuntimeError("UniRig Gradio가 설정되지 않았거나 사용 불가합니다.")
    if not is_masking_available():
        raise RuntimeError("Masking Gradio가 설정되지 않았거나 사용 불가합니다.")

    logger.debug("UniRig + Masking runtime ready 확인 완료")


async def run_asset_pipeline(
    garment_id: str,
    input_glb_path: Path,
    category: str = "dress",
    *,
    job_id: uuid.UUID | None = None,
) -> Path:
    """원본 GLB를 UniRig으로 리깅하고 Masking을 적용하여 최종 경로를 반환한다."""
    from app.services.masking import run_masking_pipeline
    from app.services.unirig import is_unirig_available, run_unirig_pipeline

    garment_uuid = uuid.UUID(garment_id)
    source_path = input_glb_path.expanduser().resolve()
    output_path = (RIGGED_DIR / f"{garment_id}.glb").resolve()
    ready_url = _build_rigged_url(output_path.name)

    # pipeline_job 생성 (호출자가 제공하지 않은 경우)
    if job_id is None:
        async with database.async_session_factory() as db:
            job = await job_service.create_job(
                db,
                subject_type="garment",
                subject_id=garment_uuid,
                pipeline_kind="catalog_3d",
                current_stage="unirig",
                input_manifest={"glb_path": str(input_glb_path)},
            )
            job_id = job.id
            await db.commit()

    await _update_pipeline_state(
        garment_uuid,
        PipelineStage.RIGGING_PENDING,
        asset_error_message=None,
    )

    if not source_path.exists():
        message = f"입력 GLB를 찾을 수 없습니다: {source_path}"
        logger.error("에셋 파이프라인 입력 파일 누락: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FAILED,
            asset_error_message=message,
        )
        await _fail_job(job_id, message)
        raise FileNotFoundError(message)

    output_path.parent.mkdir(parents=True, exist_ok=True)

    # ── UniRig 단계 ──
    if not is_unirig_available():
        message = "UniRig이 설정되지 않았거나 사용 불가합니다."
        logger.error("UniRig 미설정: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FAILED,
            asset_error_message=message,
        )
        await _fail_job(job_id, message)
        raise RuntimeError(message)

    await _update_pipeline_state(garment_uuid, PipelineStage.RIGGING_IN_PROGRESS)
    await _advance_job(job_id, "unirig", "running")

    try:
        success = await run_unirig_pipeline(source_path, output_path)
    except Exception as exc:
        _remove_file_if_exists(output_path)
        message = f"UniRig 리깅 중 예외 발생: {exc}"
        logger.exception("UniRig 예외: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FAILED,
            asset_error_message=message,
        )
        await _increment_pipeline_retry_count(garment_uuid)
        await _fail_job(job_id, message)
        raise RuntimeError(message) from exc

    if not (success and output_path.exists() and output_path.stat().st_size > 0):
        _remove_file_if_exists(output_path)
        message = "UniRig 리깅이 실패했습니다."
        logger.error("UniRig 리깅 실패: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FAILED,
            asset_error_message=message,
        )
        await _increment_pipeline_retry_count(garment_uuid)
        await _fail_job(job_id, message)
        raise RuntimeError(message)

    logger.info("UniRig 리깅 완료: garment_id=%s", garment_id)
    await _update_pipeline_state(
        garment_uuid,
        PipelineStage.RIGGING_COMPLETE,
        asset_error_message=None,
    )
    await _advance_job(job_id, "unirig", "completed")

    # ── Masking 단계 (fail-closed) ──
    rigged_backup = output_path.parent / f"{garment_id}.rigged.glb"
    shutil.copy2(output_path, rigged_backup)

    masked_path = output_path.parent / f"{garment_id}_masked.glb"
    logger.info("Masking 시작 (fail-closed): garment_id=%s", garment_id)
    await _advance_job(job_id, "masking", "running")

    try:
        mask_ok = await run_masking_pipeline(output_path, masked_path)
    except Exception as exc:
        _remove_file_if_exists(masked_path)
        message = f"Masking 중 예외 발생: {exc}"
        logger.exception("Masking 예외: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FAILED,
            asset_error_message=message,
        )
        await _increment_pipeline_retry_count(garment_uuid)
        await _fail_job(job_id, message)
        raise RuntimeError(message) from exc

    if mask_ok and masked_path.exists():
        masked_path.replace(output_path)
        logger.info("Masking 완료: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.READY,
            model_url=ready_url,
            asset_error_message=None,
        )
        await _complete_job(job_id, {"model_url": ready_url})
        return output_path

    # Masking 실패 = fail-closed
    _remove_file_if_exists(masked_path)
    message = "Masking이 실패해 최종 GLB를 생성하지 못했습니다."
    logger.error("Masking fail-closed: garment_id=%s", garment_id)
    await _update_pipeline_state(
        garment_uuid,
        PipelineStage.RIGGING_FAILED,
        asset_error_message=message,
    )
    await _increment_pipeline_retry_count(garment_uuid)
    await _fail_job(job_id, message)
    raise RuntimeError(message)


# ── 전체 파이프라인 (Trellis → UniRig → Masking) ─────────────────


async def run_full_pipeline(
    garment_id: str,
    input_glb_path: Path,
    category: str = "dress",
    image_path: Path | None = None,
    *,
    front_path: Path | None = None,
) -> Path:
    """Trellis → UniRig → Masking 선형 파이프라인을 실행한다.

    VTON 전신 이미지가 있으면 Trellis로 3D GLB를 생성한 뒤 리깅한다.
    이미지 없이 GLB만 있으면 리깅만 실행한다.
    pipeline_jobs 테이블에 세밀한 단계별 상태를 기록한다.
    """
    from app.services import trellis as trellis_service

    settings = get_settings()
    garment_uuid = uuid.UUID(garment_id)
    lock = await get_garment_lock(garment_uuid)
    resolved_front = front_path or image_path

    # pipeline_job 생성
    async with database.async_session_factory() as db:
        first_stage = "trellis" if resolved_front else "unirig"
        job = await job_service.create_job(
            db,
            subject_type="garment",
            subject_id=garment_uuid,
            pipeline_kind="catalog_3d",
            current_stage=first_stage,
            input_manifest={
                "image_path": str(resolved_front) if resolved_front else None,
                "glb_path": str(input_glb_path),
            },
        )
        job_id = job.id
        await db.commit()

    async with lock:
        if resolved_front is not None:
            # ── image-based path: Trellis로 3D 생성 ──
            if not trellis_service.is_trellis_available():
                message = "TRELLIS 런타임이 준비되지 않아 파이프라인을 시작할 수 없습니다."
                await _update_pipeline_state(
                    garment_uuid,
                    PipelineStage.RIGGING_FAILED,
                    asset_error_message=message,
                )
                await _fail_job(job_id, message)
                raise RuntimeError(message)

            await _update_pipeline_state(
                garment_uuid,
                PipelineStage.TRELLIS_PENDING,
                asset_error_message=None,
            )
            await _advance_job(job_id, "trellis", "running")

            # ── Trellis 단계 (재시도) ──
            trellis_max = settings.trellis_max_retries
            backoff_base = settings.trellis_retry_backoff_base_seconds
            trellis_success = False

            for attempt in range(trellis_max):
                success = await trellis_service.run_trellis_pipeline(
                    garment_uuid,
                    resolved_front,
                    input_glb_path,
                )

                if success:
                    trellis_success = True
                    break

                logger.warning(
                    "TRELLIS 재시도 대기 (시도 %d/%d): garment_id=%s",
                    attempt + 1,
                    trellis_max,
                    garment_id,
                )

                if attempt < trellis_max - 1:
                    backoff = backoff_base * (3 ** attempt)
                    await asyncio.sleep(backoff)

            if not trellis_success:
                message = f"TRELLIS 3D 변환이 {trellis_max}회 재시도 후 실패했습니다."
                await _update_pipeline_state(
                    garment_uuid,
                    PipelineStage.RIGGING_FAILED,
                    asset_error_message=message,
                )
                await _increment_pipeline_retry_count(garment_uuid)
                await _fail_job(job_id, message)
                raise RuntimeError(message)

            await _update_pipeline_state(
                garment_uuid,
                PipelineStage.TRELLIS_COMPLETE,
            )
            await _advance_job(job_id, "trellis", "completed")

        elif not input_glb_path.exists():
            message = "파이프라인 입력이 없습니다 (이미지도 GLB도 없음)."
            await _update_pipeline_state(
                garment_uuid,
                PipelineStage.RIGGING_FAILED,
                asset_error_message=message,
            )
            await _fail_job(job_id, message)
            raise RuntimeError(message)

        # ── 리깅 단계 ──
        return await run_asset_pipeline(
            garment_id, input_glb_path, category=category, job_id=job_id,
        )


# ── pipeline_job 헬퍼 ─────────────────────────────────────────────


async def _advance_job(
    job_id: uuid.UUID,
    stage: str,
    stage_status: str,
) -> None:
    """별도 세션으로 pipeline_job 단계를 전진시킨다."""
    try:
        async with database.async_session_factory() as db:
            await job_service.advance_stage(
                db, job_id, stage=stage, stage_status=stage_status,
            )
            await db.commit()
    except Exception:
        logger.debug("pipeline_job advance 실패 (무시): job_id=%s", job_id, exc_info=True)


async def _fail_job(job_id: uuid.UUID, error_detail: str) -> None:
    """별도 세션으로 pipeline_job을 실패 처리한다."""
    try:
        async with database.async_session_factory() as db:
            await job_service.fail_job(db, job_id, error_detail=error_detail)
            await db.commit()
    except Exception:
        logger.debug("pipeline_job fail 실패 (무시): job_id=%s", job_id, exc_info=True)


async def _complete_job(
    job_id: uuid.UUID,
    output_manifest: dict | None = None,
) -> None:
    """별도 세션으로 pipeline_job을 완료 처리한다."""
    try:
        async with database.async_session_factory() as db:
            await job_service.complete_job(
                db, job_id, output_manifest=output_manifest,
            )
            await db.commit()
    except Exception:
        logger.debug("pipeline_job complete 실패 (무시): job_id=%s", job_id, exc_info=True)


# ── 백그라운드 스캐너 ────────────────────────────────────────────

# 스캐너가 복구 대상으로 간주하는 상태 집합
_SCANNABLE_STATUSES = {
    PipelineStage.UPLOADED,
    PipelineStage.TRELLIS_PENDING,
    PipelineStage.TRELLIS_COMPLETE,
    PipelineStage.RIGGING_PENDING,
    PipelineStage.RIGGING_IN_PROGRESS,
    PipelineStage.RIGGING_FAILED,
}

_STUCK_STATUSES = {
    PipelineStage.TRELLIS_PENDING,
    PipelineStage.RIGGING_IN_PROGRESS,
}


async def _scan_and_rig_pending_garments() -> None:
    """DB에서 파이프라인 대기/stuck/실패 상태인 의류를 스캔하여 자동 복구/실행한다."""
    settings = get_settings()
    max_pipeline_retries = settings.pipeline_max_retries

    try:
        pending_items: list[tuple[str, str, str, str | None, int]] = []
        async with database.async_session_factory() as db:
            garments = await garment_service.list_garments_for_pipeline_scan(
                db,
                pending_statuses=[s.value for s in _SCANNABLE_STATUSES],
            )
            for garment in garments:
                pending_items.append(
                    (
                        str(garment.id),
                        getattr(garment, "category", "dress") or "dress",
                        getattr(garment, "asset_status", PipelineStage.UPLOADED),
                        getattr(garment, "model_url", None),
                        getattr(garment, "pipeline_retry_count", 0) or 0,
                    )
                )

        for garment_id, category, asset_status, model_url, retry_count in pending_items:
            garment_uuid = uuid.UUID(garment_id)

            lock = await get_garment_lock(garment_uuid)
            if lock.locked():
                logger.debug("파이프라인 이미 실행 중: garment_id=%s", garment_id)
                continue

            # RIGGING_FAILED: 재시도 예산 확인
            if asset_status == PipelineStage.RIGGING_FAILED:
                if retry_count >= max_pipeline_retries:
                    logger.debug(
                        "재시도 예산 소진: garment_id=%s (%d/%d)",
                        garment_id, retry_count, max_pipeline_retries,
                    )
                    continue
                logger.info(
                    "실패 상태 복구: garment_id=%s (%d/%d)",
                    garment_id, retry_count + 1, max_pipeline_retries,
                )
                await _update_pipeline_state(
                    garment_uuid,
                    PipelineStage.UPLOADED,
                    asset_error_message=None,
                )
                await maybe_trigger_pipeline(garment_uuid)
                continue

            # stuck 상태: 가능하면 rigging만 재시작
            if asset_status in _STUCK_STATUSES:
                input_path = await _resolve_pipeline_input_path(garment_id, model_url)
                if (
                    asset_status == PipelineStage.RIGGING_IN_PROGRESS
                    and input_path
                    and input_path.exists()
                ):
                    logger.info("리깅 단계만 복구: garment_id=%s", garment_id)
                    await _update_pipeline_state(
                        garment_uuid,
                        PipelineStage.RIGGING_PENDING,
                        asset_error_message=None,
                    )
                    start_asset_pipeline(garment_id, input_path, category=category)
                else:
                    logger.info("전체 파이프라인 복구: garment_id=%s", garment_id)
                    await _update_pipeline_state(
                        garment_uuid,
                        PipelineStage.UPLOADED,
                        asset_error_message=None,
                    )
                    await maybe_trigger_pipeline(garment_uuid)
                continue

            # UPLOADED: 자동 트리거
            if asset_status == PipelineStage.UPLOADED:
                await maybe_trigger_pipeline(garment_uuid)
                continue

            # TRELLIS_COMPLETE / RIGGING_PENDING: GLB가 있으면 리깅 시작
            input_path = await _resolve_pipeline_input_path(garment_id, model_url)
            if input_path is None:
                continue

            logger.info("미처리 의류, 리깅 시작: garment_id=%s", garment_id)
            start_asset_pipeline(garment_id, input_path, category=category)

    except Exception:
        logger.exception("백그라운드 스캔 중 오류가 발생했습니다.")


async def _scanner_loop() -> None:
    """주기적으로 미처리 의류를 스캔하는 백그라운드 루프이다."""
    settings = get_settings()
    interval = settings.rigging_scan_interval_seconds
    logger.info("백그라운드 스캐너 시작 (주기: %d초)", interval)

    while True:
        await _scan_and_rig_pending_garments()
        await asyncio.sleep(interval)


def start_background_scanner() -> asyncio.Task[None] | None:
    """백그라운드 스캐너를 시작한다."""
    global _scanner_task
    if _scanner_task is not None and not _scanner_task.done():
        logger.warning("백그라운드 스캐너가 이미 실행 중입니다.")
        return _scanner_task

    _scanner_task = asyncio.create_task(_scanner_loop())
    logger.info("백그라운드 스캐너 태스크를 생성했습니다.")
    return _scanner_task


def stop_background_scanner() -> None:
    """백그라운드 스캐너를 중지한다."""
    global _scanner_task
    if _scanner_task is not None and not _scanner_task.done():
        _scanner_task.cancel()
        logger.info("백그라운드 스캐너를 중지했습니다.")
    _scanner_task = None


# ── 백그라운드 태스크 런처 ───────────────────────────────────────


def start_asset_pipeline(
    garment_id: str,
    input_glb_path: Path,
    category: str = "dress",
) -> asyncio.Task[Path]:
    """의류 에셋 파이프라인을 백그라운드 태스크로 시작한다."""

    async def _runner() -> Path:
        try:
            return await run_asset_pipeline(
                garment_id, input_glb_path, category=category
            )
        except Exception:
            logger.exception(
                "백그라운드 에셋 파이프라인 종료: %s", garment_id
            )
            return input_glb_path

    task = asyncio.create_task(_runner())
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return task


def start_full_pipeline(
    garment_id: str,
    input_glb_path: Path,
    category: str = "dress",
    image_path: Path | None = None,
    *,
    front_path: Path | None = None,
) -> asyncio.Task[Path]:
    """Trellis + 리깅 통합 파이프라인을 백그라운드 태스크로 시작한다."""

    async def _runner() -> Path:
        try:
            return await run_full_pipeline(
                garment_id,
                input_glb_path,
                category=category,
                image_path=image_path,
                front_path=front_path,
            )
        except Exception:
            logger.exception(
                "백그라운드 전체 파이프라인 종료: %s", garment_id
            )
            return input_glb_path

    task = asyncio.create_task(_runner())
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return task


async def maybe_trigger_pipeline(garment_id: uuid.UUID) -> bool:
    """의류의 파이프라인 자동 시작을 시도한다."""
    lock = await get_garment_lock(garment_id)
    if lock.locked():
        return False

    async with database.async_session_factory() as db:
        garment = await garment_service.get_garment(db, garment_id)
        if garment is None:
            return False

        non_triggerable = {
            PipelineStage.TRELLIS_PENDING,
            PipelineStage.RIGGING_PENDING,
            PipelineStage.RIGGING_IN_PROGRESS,
            PipelineStage.READY,
        }
        if garment.asset_status in non_triggerable:
            return False

        garment_id_str = str(garment_id)
        input_glb_path = build_input_glb_path(garment_id_str)
        category = garment.category or "dress"

        from app.services.trellis import is_trellis_available

        front_image_path = await garment_service.get_front_image_path(db, garment_id)

        if front_image_path is not None and front_image_path.exists():
            if not is_trellis_available():
                logger.debug(
                    "TRELLIS not ready, auto-trigger 건너뜀: garment_id=%s",
                    garment_id_str,
                )
                return False

            logger.info("전체 파이프라인 자동 시작: garment_id=%s", garment_id_str)
            start_full_pipeline(
                garment_id_str,
                input_glb_path,
                category=category,
                image_path=front_image_path,
                front_path=front_image_path,
            )
            return True

        resolved = await _resolve_pipeline_input_path(
            garment_id_str, garment.model_url,
        )
        if resolved is not None:
            logger.info("GLB 기반 리깅 자동 시작: garment_id=%s", garment_id_str)
            start_asset_pipeline(garment_id_str, resolved, category=category)
            return True

        return False


def build_input_glb_path(garment_id: str) -> Path:
    """업로드 의류의 원본 GLB 저장 경로를 반환한다."""
    return GLB_DIR / f"{garment_id}.glb"
