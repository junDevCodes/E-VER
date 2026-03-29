"""내부 에셋 랩 서비스 오케스트레이터.

job 생성, background 실행, heartbeat, stale 처리, artifact 관리를 담당한다.
DB를 사용하지 않는다.
"""

from __future__ import annotations

import asyncio
import logging
import os
import uuid
from collections.abc import Callable, Coroutine
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi.responses import FileResponse

from app.core.config import get_settings
from app.core.exceptions import NotFoundError, ServiceUnavailableError
from app.internal_asset_lab import store
from app.internal_asset_lab.schemas import (
    InternalAssetLabRuntimeResponse,
    InternalGarmentJobCreate,
    InternalLabArtifactRecord,
    InternalLabArtifactView,
    InternalLabJobAcceptedResponse,
    InternalLabJobRecord,
    InternalLabJobStatusResponse,
    InternalLabJobStatusValue,
    InternalLabJobType,
    InternalLabStageRecord,
    InternalLabStageStatus,
    InternalRuntimeServiceStatus,
)

logger = logging.getLogger(__name__)

# ── 전역 상태 ────────────────────────────────────────────────

_background_tasks: set[asyncio.Task[object]] = set()
_job_status_locks: dict[uuid.UUID, asyncio.Lock] = {}
_job_status_locks_guard = asyncio.Lock()


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def _get_job_status_lock(job_id: uuid.UUID) -> asyncio.Lock:
    async with _job_status_locks_guard:
        if job_id not in _job_status_locks:
            _job_status_locks[job_id] = asyncio.Lock()
        return _job_status_locks[job_id]


# ── status.json 직렬 갱신 ────────────────────────────────────


async def _mutate_job_status(
    job_id: uuid.UUID,
    mutator: Callable[[InternalLabJobRecord], None],
) -> InternalLabJobRecord:
    """status.json을 lock하고 mutator를 적용 후 atomic write한다."""
    lock = await _get_job_status_lock(job_id)
    async with lock:
        status = store.read_status(job_id)
        mutator(status)
        status.updated_at = _now()
        store.write_status_atomic(job_id, status)
        return status


# ── 상태 변경 helper ─────────────────────────────────────────


async def _set_job_running(job_id: uuid.UUID, *, active_stage: str, message: str) -> None:
    def _mutate(s: InternalLabJobRecord) -> None:
        s.status = InternalLabJobStatusValue.RUNNING
        s.active_stage = active_stage
        s.message = message
        s.started_at = s.started_at or _now()
        s.runner_pid = os.getpid()
        s.heartbeat_at = _now()
    await _mutate_job_status(job_id, _mutate)


async def _set_job_succeeded(job_id: uuid.UUID, *, message: str) -> None:
    def _mutate(s: InternalLabJobRecord) -> None:
        s.status = InternalLabJobStatusValue.SUCCEEDED
        s.message = message
        s.finished_at = _now()
        s.active_stage = None
        s.progress_percent = 100
    await _mutate_job_status(job_id, _mutate)


async def _set_job_partial(job_id: uuid.UUID, *, error_code: str, error_detail: str, message: str) -> None:
    def _mutate(s: InternalLabJobRecord) -> None:
        s.status = InternalLabJobStatusValue.PARTIAL
        s.error_code = error_code
        s.error_detail = error_detail
        s.message = message
        s.finished_at = _now()
        s.active_stage = None
        s.progress_percent = 100
    await _mutate_job_status(job_id, _mutate)


async def _set_job_failed(job_id: uuid.UUID, *, error_code: str, error_detail: str, message: str) -> None:
    def _mutate(s: InternalLabJobRecord) -> None:
        s.status = InternalLabJobStatusValue.FAILED
        s.error_code = error_code
        s.error_detail = error_detail
        s.message = message
        s.finished_at = _now()
        s.active_stage = None
    await _mutate_job_status(job_id, _mutate)


async def _mark_stage(
    job_id: uuid.UUID,
    stage_key: str,
    status: InternalLabStageStatus,
    message: str,
    progress: int | None = None,
) -> None:
    def _mutate(s: InternalLabJobRecord) -> None:
        for stage in s.stages:
            if stage.key == stage_key:
                stage.status = status
                stage.message = message
                if status == InternalLabStageStatus.RUNNING:
                    stage.started_at = _now()
                    s.active_stage = stage_key
                    s.active_stage_started_at = _now()
                elif status in {InternalLabStageStatus.COMPLETED, InternalLabStageStatus.FAILED, InternalLabStageStatus.SKIPPED}:
                    stage.completed_at = _now()
                break
        if progress is not None:
            s.progress_percent = progress
    await _mutate_job_status(job_id, _mutate)


async def _attach_artifact(job_id: uuid.UUID, artifact: InternalLabArtifactRecord) -> None:
    def _mutate(s: InternalLabJobRecord) -> None:
        s.artifacts[artifact.key] = artifact
    await _mutate_job_status(job_id, _mutate)


async def _merge_result_metadata(job_id: uuid.UUID, payload: dict[str, Any]) -> None:
    def _mutate(s: InternalLabJobRecord) -> None:
        s.result_metadata.update(payload)
    await _mutate_job_status(job_id, _mutate)


# ── heartbeat ────────────────────────────────────────────────


async def _heartbeat_loop(job_id: uuid.UUID, interval_seconds: int) -> None:
    try:
        while True:
            await asyncio.sleep(interval_seconds)
            try:
                status = store.read_status(job_id)
                if status.status in {
                    InternalLabJobStatusValue.SUCCEEDED,
                    InternalLabJobStatusValue.PARTIAL,
                    InternalLabJobStatusValue.FAILED,
                }:
                    return
            except FileNotFoundError:
                return

            def _mutate(s: InternalLabJobRecord) -> None:
                s.heartbeat_at = _now()
                s.runner_pid = os.getpid()
            await _mutate_job_status(job_id, _mutate)
    except asyncio.CancelledError:
        pass


# ── stale 처리 ───────────────────────────────────────────────


def _is_stale(status: InternalLabJobRecord, stale_seconds: int) -> bool:
    if status.status not in {InternalLabJobStatusValue.QUEUED, InternalLabJobStatusValue.RUNNING}:
        return False
    if status.heartbeat_at is None:
        return False
    age = (_now() - status.heartbeat_at).total_seconds()
    return age > stale_seconds


def reconcile_stale_jobs_on_startup() -> int:
    """startup 시 stale job을 failed로 전환한다."""
    settings = get_settings()
    stale_seconds = settings.internal_asset_lab_stale_seconds
    fixed = 0
    for job_dir in store.list_job_directories():
        try:
            status = store.read_status(uuid.UUID(job_dir.name))
            if _is_stale(status, stale_seconds):
                status.status = InternalLabJobStatusValue.FAILED
                status.error_code = "stale_job"
                status.error_detail = "worker heartbeat expired"
                status.message = "작업 worker가 중단되어 job을 실패 처리했습니다."
                status.finished_at = _now()
                status.updated_at = _now()
                store.write_status_atomic(uuid.UUID(job_dir.name), status)
                fixed += 1
                logger.info("stale job 처리: %s", job_dir.name)
        except Exception:
            logger.warning("stale 검사 중 오류: %s", job_dir.name, exc_info=True)
    return fixed


def reconcile_single_job_if_stale(job_id: uuid.UUID) -> InternalLabJobRecord:
    """단일 job의 stale 상태를 확인하고 필요시 failed로 전환한다."""
    status = store.read_status(job_id)
    settings = get_settings()
    if _is_stale(status, settings.internal_asset_lab_stale_seconds):
        status.status = InternalLabJobStatusValue.FAILED
        status.error_code = "stale_job"
        status.error_detail = "worker heartbeat expired"
        status.message = "작업 worker가 중단되어 job을 실패 처리했습니다."
        status.finished_at = _now()
        status.updated_at = _now()
        store.write_status_atomic(job_id, status)
    return status


# ── background task lifecycle ────────────────────────────────


def _start_background_job(coro: Coroutine[Any, Any, None]) -> None:
    task = asyncio.create_task(coro)
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)


def cancel_background_tasks() -> None:
    for task in _background_tasks:
        task.cancel()


# ── runtime 상태 ─────────────────────────────────────────────


def get_runtime_status() -> InternalAssetLabRuntimeResponse:
    settings = get_settings()
    trellis_ok = bool(settings.trellis_gradio_url)

    return InternalAssetLabRuntimeResponse(
        enabled=settings.internal_asset_lab_enabled,
        garment_quick_generate_available=trellis_ok,
        garment_auto_rigging_available=trellis_ok,
        trellis=InternalRuntimeServiceStatus(
            configured=trellis_ok,
            label="설정됨" if trellis_ok else "미설정",
            timeout_seconds=settings.trellis_gradio_timeout_seconds if trellis_ok else None,
        ),
    )


# ── artifact helper ──────────────────────────────────────────


def _make_artifact(
    key: str,
    label: str,
    path: Path,
    media_type: str,
) -> InternalLabArtifactRecord:
    return InternalLabArtifactRecord(
        key=key,
        label=label,
        relative_path=str(path.relative_to(store.get_job_dir(uuid.UUID("00000000-0000-0000-0000-000000000000")))).replace("\\", "/") if False else path.name,
        media_type=media_type,
        file_name=path.name,
        size_bytes=path.stat().st_size if path.exists() else 0,
    )


def _make_artifact_from_job(
    job_id: uuid.UUID,
    key: str,
    label: str,
    path: Path,
    media_type: str,
) -> InternalLabArtifactRecord:
    job_dir = store.get_job_dir(job_id)
    rel = str(path.relative_to(job_dir)).replace("\\", "/")
    return InternalLabArtifactRecord(
        key=key,
        label=label,
        relative_path=rel,
        media_type=media_type,
        file_name=path.name,
        size_bytes=path.stat().st_size if path.exists() else 0,
    )


def _suffix_to_media_type(suffix: str) -> str:
    mapping = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".glb": "model/gltf-binary",
    }
    return mapping.get(suffix.lower(), "application/octet-stream")


# ── job 생성 ─────────────────────────────────────────────────


def _garment_initial_stages(rigging_enabled: bool) -> list[InternalLabStageRecord]:
    stages = [
        InternalLabStageRecord(key="save_inputs", label="입력 저장"),
        InternalLabStageRecord(key="trellis_generate", label="3D GLB 생성"),
    ]
    return stages


def _avatar_initial_stages() -> list[InternalLabStageRecord]:
    return [
        InternalLabStageRecord(key="save_inputs", label="입력 저장"),
        InternalLabStageRecord(key="finalize_output", label="결과 저장"),
    ]


async def create_garment_job(
    *,
    front_data: bytes,
    front_suffix: str,
    front_content_type: str,
    front_original_name: str | None,
    back_data: bytes | None,
    back_suffix: str | None,
    back_content_type: str | None,
    back_original_name: str | None,
    payload: InternalGarmentJobCreate,
    request_context: dict[str, Any],
) -> InternalLabJobAcceptedResponse:
    settings = get_settings()

    if not settings.trellis_gradio_url:
        raise ServiceUnavailableError("TRELLIS Gradio가 설정되지 않았습니다.")

    # purge
    store.purge_expired_jobs(settings.internal_asset_lab_retention_hours)

    job_id = uuid.uuid4()
    store.create_job_workspace(job_id)

    # 입력 파일 저장
    store.save_binary_file(
        store.get_job_input_dir(job_id) / f"garment_front{front_suffix}",
        front_data,
    )
    if back_data and back_suffix:
        store.save_binary_file(
            store.get_job_input_dir(job_id) / f"garment_back{back_suffix}",
            back_data,
        )

    # request.json
    store.write_request_payload(job_id, {
        "schema_version": 1,
        "job_id": str(job_id),
        "job_type": "garment",
        "submitted_at": _now().isoformat(),
        "request_context": request_context,
        "inputs": {
            "front_original_name": front_original_name,
            "front_content_type": front_content_type,
            "back_original_name": back_original_name,
            "back_content_type": back_content_type,
        },
        "payload": payload.model_dump(),
        "workspace_path": str(store.get_job_dir(job_id)),
    })

    # initial status
    now = _now()
    initial_status = InternalLabJobRecord(
        job_id=job_id,
        job_type=InternalLabJobType.GARMENT,
        status=InternalLabJobStatusValue.QUEUED,
        message="작업을 대기열에 등록했습니다.",
        created_at=now,
        updated_at=now,
        heartbeat_at=now,
        workspace_path=str(store.get_job_dir(job_id)),
        request_context=request_context,
        stages=_garment_initial_stages(payload.rigging.enabled),
    )
    store.write_status_atomic(job_id, initial_status)

    _start_background_job(_run_garment_job(job_id, payload))

    return InternalLabJobAcceptedResponse(
        job_id=job_id,
        status=InternalLabJobStatusValue.QUEUED,
        status_endpoint=f"/api/v1/internal/asset-lab/jobs/{job_id}",
    )


async def create_avatar_job(
    *,
    photo_data: bytes,
    photo_suffix: str,
    photo_content_type: str,
    photo_original_name: str | None,
    request_context: dict[str, Any],
) -> InternalLabJobAcceptedResponse:
    settings = get_settings()

    store.purge_expired_jobs(settings.internal_asset_lab_retention_hours)

    job_id = uuid.uuid4()
    store.create_job_workspace(job_id)

    store.save_binary_file(
        store.get_job_input_dir(job_id) / f"avatar_photo{photo_suffix}",
        photo_data,
    )

    store.write_request_payload(job_id, {
        "schema_version": 1,
        "job_id": str(job_id),
        "job_type": "avatar",
        "submitted_at": _now().isoformat(),
        "request_context": request_context,
        "inputs": {
            "photo_original_name": photo_original_name,
            "photo_content_type": photo_content_type,
        },
        "payload": {},
        "workspace_path": str(store.get_job_dir(job_id)),
    })

    now = _now()
    initial_status = InternalLabJobRecord(
        job_id=job_id,
        job_type=InternalLabJobType.AVATAR,
        status=InternalLabJobStatusValue.QUEUED,
        message="작업을 대기열에 등록했습니다.",
        created_at=now,
        updated_at=now,
        heartbeat_at=now,
        workspace_path=str(store.get_job_dir(job_id)),
        request_context=request_context,
        stages=_avatar_initial_stages(),
    )
    store.write_status_atomic(job_id, initial_status)

    _start_background_job(_run_avatar_job(job_id))

    return InternalLabJobAcceptedResponse(
        job_id=job_id,
        status=InternalLabJobStatusValue.QUEUED,
        status_endpoint=f"/api/v1/internal/asset-lab/jobs/{job_id}",
    )


# ── garment runner ───────────────────────────────────────────


async def _run_garment_job(job_id: uuid.UUID, payload: InternalGarmentJobCreate) -> None:
    settings = get_settings()
    heartbeat_task: asyncio.Task | None = None

    try:
        await _set_job_running(job_id, active_stage="save_inputs", message="입력 파일을 처리 중입니다.")
        heartbeat_task = asyncio.create_task(
            _heartbeat_loop(job_id, settings.internal_asset_lab_heartbeat_seconds)
        )

        # save_inputs
        input_dir = store.get_job_input_dir(job_id)
        front_files = list(input_dir.glob("garment_front.*"))
        front_path = front_files[0] if front_files else None
        back_files = list(input_dir.glob("garment_back.*"))
        back_path = back_files[0] if back_files else None

        if front_path is None:
            raise RuntimeError("정면 이미지를 찾을 수 없습니다.")

        # front artifact
        await _attach_artifact(job_id, _make_artifact_from_job(
            job_id, "front_input", "정면 입력 이미지", front_path,
            _suffix_to_media_type(front_path.suffix),
        ))
        if back_path:
            await _attach_artifact(job_id, _make_artifact_from_job(
                job_id, "back_input", "후면 입력 이미지", back_path,
                _suffix_to_media_type(back_path.suffix),
            ))

        await _mark_stage(job_id, "save_inputs", InternalLabStageStatus.COMPLETED,
                          "입력 이미지를 저장했습니다.", progress=10)

        # trellis_generate
        await _mark_stage(job_id, "trellis_generate", InternalLabStageStatus.RUNNING,
                          "TRELLIS.2로 3D GLB를 생성 중입니다.", progress=40)

        from app.services.trellis import generate_glb_with_params as generate_glb_with_gradio_params

        output_dir = store.get_job_output_dir(job_id)
        raw_glb_path = output_dir / "garment_raw.glb"

        trellis_meta = await generate_glb_with_gradio_params(
            front_path,
            raw_glb_path,
            seed=payload.trellis.seed,
            randomize_seed=payload.trellis.randomize_seed,
            steps=payload.trellis.steps,
            ss_guidance=payload.trellis.ss_guidance,
            slat_guidance=payload.trellis.slat_guidance,
            tex_guidance=payload.trellis.tex_guidance,
            decimation_target=payload.trellis.decimation_target,
            texture_size=payload.trellis.texture_size,
        )

        await _attach_artifact(job_id, _make_artifact_from_job(
            job_id, "raw_glb", "원본 3D GLB", raw_glb_path, "model/gltf-binary",
        ))

        store.write_json_log(store.get_job_logs_dir(job_id) / "trellis_metadata.json", trellis_meta)
        await _merge_result_metadata(job_id, {"trellis": trellis_meta})

        await _mark_stage(job_id, "trellis_generate", InternalLabStageStatus.COMPLETED,
                          "3D GLB 생성이 완료되었습니다.", progress=100)

        await _set_job_succeeded(job_id, message="의류 에셋 생성이 완료되었습니다.")

    except asyncio.CancelledError:
        await _set_job_failed(job_id, error_code="cancelled", error_detail="작업이 취소되었습니다.",
                              message="작업이 취소되었습니다.")
    except Exception as exc:
        logger.exception("garment job 실패: %s", job_id)
        # 현재 stage 실패 표시
        try:
            status = store.read_status(job_id)
            if status.active_stage:
                await _mark_stage(job_id, status.active_stage, InternalLabStageStatus.FAILED, str(exc))
        except Exception:
            pass
        await _set_job_failed(job_id, error_code="unexpected", error_detail=str(exc),
                              message=f"예기치 않은 오류: {str(exc)[:200]}")
    finally:
        if heartbeat_task:
            heartbeat_task.cancel()


# ── avatar runner ────────────────────────────────────────────


async def _run_avatar_job(job_id: uuid.UUID) -> None:
    settings = get_settings()
    heartbeat_task: asyncio.Task | None = None

    try:
        await _set_job_running(job_id, active_stage="save_inputs", message="입력 파일을 처리 중입니다.")
        heartbeat_task = asyncio.create_task(
            _heartbeat_loop(job_id, settings.internal_asset_lab_heartbeat_seconds)
        )

        input_dir = store.get_job_input_dir(job_id)
        photo_files = list(input_dir.glob("avatar_photo.*"))
        photo_path = photo_files[0] if photo_files else None
        if photo_path is None:
            raise RuntimeError("전신 사진을 찾을 수 없습니다.")

        await _attach_artifact(job_id, _make_artifact_from_job(
            job_id, "avatar_photo", "전신 입력 사진", photo_path,
            _suffix_to_media_type(photo_path.suffix),
        ))
        await _mark_stage(job_id, "save_inputs", InternalLabStageStatus.COMPLETED,
                          "입력 사진을 저장했습니다.", progress=50)

        await _mark_stage(job_id, "finalize_output", InternalLabStageStatus.COMPLETED,
                          "결과를 저장했습니다.", progress=100)

        await _set_job_succeeded(job_id, message="Avatar 저장이 완료되었습니다.")

    except asyncio.CancelledError:
        await _set_job_failed(job_id, error_code="cancelled", error_detail="작업이 취소되었습니다.",
                              message="작업이 취소되었습니다.")
    except Exception as exc:
        logger.exception("avatar job 실패: %s", job_id)
        try:
            status = store.read_status(job_id)
            if status.active_stage:
                await _mark_stage(job_id, status.active_stage, InternalLabStageStatus.FAILED, str(exc))
        except Exception:
            pass
        await _set_job_failed(job_id, error_code="unexpected", error_detail=str(exc),
                              message=f"예기치 않은 오류: {str(exc)[:200]}")
    finally:
        if heartbeat_task:
            heartbeat_task.cancel()


# ── 조회/응답 helper ─────────────────────────────────────────


def _build_artifact_view(job_id: uuid.UUID, record: InternalLabArtifactRecord) -> InternalLabArtifactView:
    return InternalLabArtifactView(
        key=record.key,
        label=record.label,
        media_type=record.media_type,
        file_name=record.file_name,
        size_bytes=record.size_bytes,
        endpoint_path=f"/api/v1/internal/asset-lab/jobs/{job_id}/artifacts/{record.key}",
    )


async def get_job_status_response(job_id: uuid.UUID) -> InternalLabJobStatusResponse:
    status = reconcile_single_job_if_stale(job_id)
    artifact_views = {
        key: _build_artifact_view(job_id, rec) for key, rec in status.artifacts.items()
    }
    return InternalLabJobStatusResponse(
        **status.model_dump(exclude={"artifacts"}),
        artifacts=artifact_views,
    )


async def build_artifact_file_response(
    job_id: uuid.UUID,
    artifact_key: str,
    *,
    download: bool = False,
) -> FileResponse:
    status = store.read_status(job_id)
    record = status.artifacts.get(artifact_key)
    if record is None:
        raise NotFoundError(f"artifact를 찾을 수 없습니다: {artifact_key}")

    file_path = store.get_job_dir(job_id) / record.relative_path
    if not file_path.exists():
        raise NotFoundError(f"artifact 파일이 존재하지 않습니다: {artifact_key}")

    headers = {"Cache-Control": "no-store"}
    return FileResponse(
        path=str(file_path),
        media_type=record.media_type,
        filename=record.file_name if download else None,
        headers=headers,
    )


async def build_workspace_bundle_response(job_id: uuid.UUID) -> FileResponse:
    status = store.read_status(job_id)
    if status.status not in {
        InternalLabJobStatusValue.SUCCEEDED,
        InternalLabJobStatusValue.PARTIAL,
        InternalLabJobStatusValue.FAILED,
    }:
        raise NotFoundError("terminal 상태의 job만 bundle을 다운로드할 수 있습니다.")

    zip_path = await asyncio.to_thread(store.build_workspace_bundle, job_id)
    return FileResponse(
        path=str(zip_path),
        media_type="application/zip",
        filename=f"workspace_{job_id}.zip",
        headers={"Cache-Control": "no-store"},
    )
