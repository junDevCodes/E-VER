"""의류 에셋 파이프라인의 비동기 실행을 관리한다.

TRELLIS API 연동, 재시도 로직, 동시성 제어, 백그라운드 스캐너를 포함한다.
"""

from __future__ import annotations

import asyncio
import logging
import shutil
import uuid
from pathlib import Path

from app import database
from app.core.config import BASE_DIR, GLB_DIR, RIGGED_DIR, get_settings
from app.core.utils import supports_parameter
from app.core.paths import resolve_mesh_path
from app.schemas.garment import PipelineStage
from app.services import garment as garment_service
from app.services.rigging import find_blender

TARGET_FACE_COUNT = 5000  # 기본값 — config.rigging_target_face_count로 덮어쓴다
PIPELINE_TIMEOUT_SECONDS = 120
BLENDER_SCRIPT = BASE_DIR / "scripts" / "blender" / "optimize_and_rig_proximity.py"

logger = logging.getLogger(__name__)
_background_tasks: set[asyncio.Task[object]] = set()

# 동시성 제어 — 동일 garment에 대한 중복 파이프라인 실행을 방지한다.
_garment_locks: dict[uuid.UUID, asyncio.Lock] = {}
_locks_lock = asyncio.Lock()

# 백그라운드 스캐너 태스크
_scanner_task: asyncio.Task[None] | None = None


def _get_garment_lock(garment_id: uuid.UUID) -> asyncio.Lock:
    """garment별 비동기 락을 반환한다 (동기 호출 전용 — 이벤트 루프 내 단일 스레드)."""
    if garment_id not in _garment_locks:
        _garment_locks[garment_id] = asyncio.Lock()
    return _garment_locks[garment_id]


async def get_garment_lock(garment_id: uuid.UUID) -> asyncio.Lock:
    """garment별 비동기 락을 스레드 안전하게 반환한다."""
    async with _locks_lock:
        return _get_garment_lock(garment_id)


def _remove_file_if_exists(file_path: Path) -> None:
    """부분 생성된 파일이 있으면 제거한다."""
    if file_path.exists():
        file_path.unlink()


async def _resolve_pipeline_mode(garment_id: str) -> str:
    """garment의 pipeline_mode를 DB에서 읽는다. 없으면 env 기반 fallback."""
    try:
        async with database.async_session_factory() as db:
            from app.services import garment as garment_service
            garment = await garment_service.get_garment(db, uuid.UUID(garment_id))
            if garment and hasattr(garment, 'pipeline_mode') and garment.pipeline_mode:
                return garment.pipeline_mode
    except Exception:
        logger.debug("pipeline_mode DB 조회 실패, env fallback: garment_id=%s", garment_id)

    settings = get_settings()
    return "fullbody_uppermask" if settings.rigging_provider == "unirig" else "legacy_split"


def _ensure_fullbody_runtime_ready() -> None:
    """full-body 파이프라인 런타임이 준비되지 않으면 즉시 실패시킨다.

    expensive pipeline이므로 후반 실패를 초반 fail-fast로 당긴다.
    """
    from app.services.unirig import is_unirig_available
    from app.services.masking import is_masking_available

    settings = get_settings()

    if settings.rigging_provider != "unirig":
        raise RuntimeError(
            "full-body 모드에는 RIGGING_PROVIDER=unirig가 필요합니다. "
            f"현재: '{settings.rigging_provider}'"
        )
    if not is_unirig_available():
        raise RuntimeError("UniRig Gradio가 설정되지 않았거나 사용 불가합니다.")
    if not is_masking_available():
        raise RuntimeError("Masking Gradio가 설정되지 않았거나 사용 불가합니다.")

    logger.debug("full-body runtime ready 확인 완료")


def _decode_process_output(stdout: bytes, stderr: bytes) -> str:
    """서브프로세스 표준 출력과 오류 출력을 합친다."""
    stdout_text = stdout.decode("utf-8", errors="replace").strip()
    stderr_text = stderr.decode("utf-8", errors="replace").strip()

    if stdout_text and stderr_text:
        return "\n".join((stdout_text, stderr_text))
    if stdout_text:
        return stdout_text
    return stderr_text


def _build_glb_url(filename: str) -> str:
    """원본 GLB 공개 URL을 생성한다."""
    return f"/static/glb/{filename}"


def _build_rigged_url(filename: str) -> str:
    """리깅 완료 GLB 공개 URL을 생성한다."""
    return f"/static/rigged/{filename}"


def _is_legacy_raw_asset_url(model_url: str | None) -> bool:
    """파이프라인을 거치지 않은 레거시 원본 GLB URL인지 확인한다."""
    if model_url is None:
        return False
    return model_url.startswith("/static/garments/") or model_url.startswith(
        "/assets/garments/"
    )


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


async def _run_blender_pipeline(
    blender_path: str,
    input_glb_path: Path,
    output_glb_path: Path,
    category: str = "dress",
    target_faces: int = TARGET_FACE_COUNT,
) -> tuple[int, str]:
    """Blender headless 파이프라인을 실행한다."""
    command = [
        blender_path,
        "--background",
        "--python",
        str(BLENDER_SCRIPT),
        "--",
        "--input",
        str(input_glb_path),
        "--output",
        str(output_glb_path),
        "--target-faces",
        str(target_faces),
        "--category",
        category,
    ]

    process = await asyncio.create_subprocess_exec(
        *command,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    try:
        stdout, stderr = await asyncio.wait_for(
            process.communicate(),
            timeout=PIPELINE_TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError:
        if process.returncode is None:
            process.kill()
            await process.wait()
        raise

    return_code = process.returncode if process.returncode is not None else 1
    return return_code, _decode_process_output(stdout, stderr)


async def _run_blender_pipeline_compat(
    blender_path: str,
    input_glb_path: Path,
    output_glb_path: Path,
    *,
    category: str,
    target_faces: int,
) -> tuple[int, str]:
    """테스트 monkeypatch와 실제 구현 모두 호환되게 Blender 파이프라인을 호출한다."""
    kwargs: dict[str, object] = {
        "category": category,
        "target_faces": target_faces,
    }
    if not supports_parameter(_run_blender_pipeline, "category"):
        kwargs.pop("category")

    if not supports_parameter(_run_blender_pipeline, "target_faces"):
        kwargs.pop("target_faces")

    return await _run_blender_pipeline(
        blender_path,
        input_glb_path,
        output_glb_path,
        **kwargs,
    )


async def run_asset_pipeline(
    garment_id: str,
    input_glb_path: Path,
    category: str = "dress",
) -> Path:
    """원본 GLB를 최적화하고 리깅해 최종 서빙 경로를 반환한다.

    RIGGING_PROVIDER에 따라 Blender 또는 UniRig를 사용한다.
    """
    settings = get_settings()
    garment_uuid = uuid.UUID(garment_id)
    source_path = input_glb_path.expanduser().resolve()
    output_path = (RIGGED_DIR / f"{garment_id}.glb").resolve()
    fallback_url = _build_glb_url(source_path.name)
    ready_url = _build_rigged_url(output_path.name)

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
        raise FileNotFoundError(message)

    output_path.parent.mkdir(parents=True, exist_ok=True)

    # ── Pipeline mode resolution (DB 우선, env fallback) ──
    pipeline_mode = await _resolve_pipeline_mode(garment_id)

    if pipeline_mode == "fullbody_uppermask":
        _ensure_fullbody_runtime_ready()
        return await _run_unirig_asset_pipeline(
            garment_id, garment_uuid, source_path, output_path, ready_url,
        )

    # Default: legacy_split (Blender)
    return await _run_blender_asset_pipeline(
        garment_id, garment_uuid, source_path, output_path,
        fallback_url, ready_url, category,
    )


async def _run_unirig_asset_pipeline(
    garment_id: str,
    garment_uuid: "uuid.UUID",
    source_path: Path,
    output_path: Path,
    ready_url: str,
) -> Path:
    """UniRig Colab Gradio를 사용한 리깅 파이프라인."""
    from app.services.unirig import is_unirig_available, run_unirig_pipeline

    if not is_unirig_available():
        message = "UniRig이 설정되지 않았거나 사용 불가합니다."
        logger.error("UniRig 미설정: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FAILED,
            asset_error_message=message,
        )
        raise RuntimeError(message)

    await _update_pipeline_state(garment_uuid, PipelineStage.RIGGING_IN_PROGRESS)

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
        raise RuntimeError(message) from exc

    if success and output_path.exists() and output_path.stat().st_size > 0:
        logger.info("UniRig 리깅 완료: garment_id=%s", garment_id)

        # ── RIGGING_COMPLETE checkpoint (masking 재개 가능) ──
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_COMPLETE,
            asset_error_message=None,
        )

        # ── Masking 단계: full-body에서는 필수 (fail-closed) ──
        from app.services.masking import run_masking_pipeline

        # Intermediate artifact 보존: rigged GLB는 별도 파일로 유지
        rigged_path = output_path.parent / f"{garment_id}.rigged.glb"
        import shutil
        shutil.copy2(output_path, rigged_path)

        masked_path = output_path.parent / f"{garment_id}_masked.glb"
        logger.info("Masking 시작 (fail-closed): garment_id=%s", garment_id)

        mask_ok = await run_masking_pipeline(output_path, masked_path)

        if mask_ok and masked_path.exists():
            # masked GLB를 최종 output으로 교체
            masked_path.replace(output_path)
            logger.info("Masking 완료: garment_id=%s", garment_id)
            await _update_pipeline_state(
                garment_uuid,
                PipelineStage.READY,
                model_url=ready_url,
                asset_error_message=None,
            )
            return output_path

        # Masking 실패 = full-body에서는 RIGGING_FAILED (fail-closed)
        _remove_file_if_exists(masked_path)
        message = "Masking이 실패해 최종 GLB를 생성하지 못했습니다."
        logger.error("Masking fail-closed: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FAILED,
            asset_error_message=message,
        )
        await _increment_pipeline_retry_count(garment_uuid)
        raise RuntimeError(message)

    # 실패 — fallback 없음 (UniRig은 unrigged GLB를 성공처럼 서빙하지 않음)
    _remove_file_if_exists(output_path)
    message = "UniRig 리깅이 실패했습니다."
    logger.error("UniRig 리깅 실패: garment_id=%s", garment_id)
    await _update_pipeline_state(
        garment_uuid,
        PipelineStage.RIGGING_FAILED,
        asset_error_message=message,
    )
    await _increment_pipeline_retry_count(garment_uuid)
    raise RuntimeError(message)


async def _run_blender_asset_pipeline(
    garment_id: str,
    garment_uuid: "uuid.UUID",
    source_path: Path,
    output_path: Path,
    fallback_url: str,
    ready_url: str,
    category: str = "dress",
) -> Path:
    """기존 Blender 기반 리깅 파이프라인 (변경 없음)."""
    settings = get_settings()

    blender_path = find_blender()
    if blender_path is None:
        message = "Blender를 찾지 못해 원본 GLB를 fallback으로 서빙합니다."
        logger.warning("Blender 미설치 fallback 사용: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FALLBACK,
            model_url=fallback_url,
            asset_error_message=message,
        )
        return source_path

    if not BLENDER_SCRIPT.exists():
        message = f"Blender 스크립트를 찾을 수 없습니다: {BLENDER_SCRIPT}"
        logger.error("에셋 파이프라인 스크립트 누락: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FAILED,
            asset_error_message=message,
        )
        raise FileNotFoundError(message)

    await _update_pipeline_state(garment_uuid, PipelineStage.RIGGING_IN_PROGRESS)

    # 재시도 루프: 실패 시 target-faces를 줄여가며 최대 max_retries회 시도
    max_retries = settings.rigging_max_retries
    face_reduction = settings.rigging_retry_face_reduction
    current_faces = settings.rigging_target_face_count
    last_error_message = ""

    for attempt in range(max_retries):
        try:
            return_code, log_output = await _run_blender_pipeline_compat(
                blender_path,
                source_path,
                output_path,
                category=category,
                target_faces=current_faces,
            )
        except asyncio.TimeoutError:
            _remove_file_if_exists(output_path)
            last_error_message = "Blender 리깅 시간이 초과되었습니다."
            logger.warning(
                "에셋 파이프라인 타임아웃 (시도 %d/%d): garment_id=%s",
                attempt + 1,
                max_retries,
                garment_id,
            )
            current_faces = int(current_faces * face_reduction)
            continue
        except OSError as error:
            _remove_file_if_exists(output_path)
            last_error_message = f"Blender 실행 중 오류가 발생했습니다: {error}"
            logger.warning(
                "에셋 파이프라인 실행 오류 (시도 %d/%d): garment_id=%s",
                attempt + 1,
                max_retries,
                garment_id,
            )
            current_faces = int(current_faces * face_reduction)
            continue

        if return_code == 0 and output_path.exists() and output_path.stat().st_size > 0:
            logger.info("에셋 파이프라인 완료: garment_id=%s", garment_id)
            await _update_pipeline_state(
                garment_uuid,
                PipelineStage.READY,
                model_url=ready_url,
                asset_error_message=None,
            )
            return output_path

        _remove_file_if_exists(output_path)
        last_error_message = log_output or "Blender 리깅 파이프라인이 실패했습니다."
        logger.warning(
            "에셋 파이프라인 실패 (시도 %d/%d): garment_id=%s, detail=%s",
            attempt + 1,
            max_retries,
            garment_id,
            last_error_message,
        )
        current_faces = int(current_faces * face_reduction)

    # 모든 재시도 소진
    logger.error(
        "에셋 파이프라인 최종 실패 (%d회 재시도 후): garment_id=%s",
        max_retries,
        garment_id,
    )
    await _update_pipeline_state(
        garment_uuid,
        PipelineStage.RIGGING_FAILED,
        asset_error_message=last_error_message,
    )
    await _increment_pipeline_retry_count(garment_uuid)
    raise RuntimeError(last_error_message)


async def run_full_pipeline(
    garment_id: str,
    input_glb_path: Path,
    category: str = "dress",
    image_path: Path | None = None,
    *,
    front_path: Path | None = None,
    back_path: Path | None = None,
) -> Path:
    """TRELLIS + 리깅 통합 파이프라인을 실행한다.

    front_path/back_path가 있으면 image-based path로 진입한다.
    이때 runtime_state가 ready가 아니면 image-based start를 거부한다.
    flux가 설정되어 있으면 T-pose 변환 후 TRELLIS에 입력한다.
    """
    from app.services import trellis as trellis_service

    settings = get_settings()
    garment_uuid = uuid.UUID(garment_id)
    lock = await get_garment_lock(garment_uuid)
    resolved_front = front_path or image_path

    async with lock:
        if resolved_front is not None:
            # ── image-based path ──
            # runtime check — not ready이면 실패 (sample fallback 금지)
            if not trellis_service.is_trellis_available():
                message = "TRELLIS 런타임이 준비되지 않아 image-based 파이프라인을 시작할 수 없습니다."
                await _update_pipeline_state(
                    garment_uuid,
                    PipelineStage.RIGGING_FAILED,
                    asset_error_message=message,
                )
                raise RuntimeError(message)

            await _update_pipeline_state(
                garment_uuid,
                PipelineStage.TRELLIS_PENDING,
                asset_error_message=None,
            )

            # ── pipeline mode 확인 ──
            pipeline_mode = await _resolve_pipeline_mode(garment_id)

            # ── flux2-tpose 단계 (legacy_split에서만 — full-body에서는 skip) ──
            trellis_input_image = resolved_front
            if pipeline_mode == "fullbody_uppermask":
                logger.info(
                    "full-body mode: flux2-tpose 건너뜀: garment_id=%s", garment_id
                )
            else:
                try:
                    from app.services.flux_tpose import (
                        convert_to_tpose,
                        is_flux_tpose_configured,
                    )

                    if is_flux_tpose_configured():
                        logger.info(
                            "flux2-tpose 변환 시작: garment_id=%s", garment_id
                        )
                        tpose_front, tpose_back, info = await convert_to_tpose(
                            resolved_front, back_path
                        )
                        trellis_input_image = tpose_front
                        logger.info("flux2-tpose 완료: %s", info)

                        async with database.async_session_factory() as tpose_db:
                            await garment_service.upsert_internal_tpose_images(
                                tpose_db,
                                garment_uuid,
                                tpose_front,
                                tpose_back,
                            )
                            await tpose_db.commit()
                except Exception as exc:
                    from app.services.flux_tpose import is_flux_tpose_configured

                    if is_flux_tpose_configured():
                        message = f"flux2-tpose 변환 실패: {exc}"
                        logger.error(message)
                        await _update_pipeline_state(
                            garment_uuid,
                            PipelineStage.RIGGING_FAILED,
                            asset_error_message=message,
                        )
                        await _increment_pipeline_retry_count(garment_uuid)
                        raise RuntimeError(message) from exc

            # ── TRELLIS 단계 ──
            trellis_max = settings.trellis_max_retries
            backoff_base = settings.trellis_retry_backoff_base_seconds
            trellis_success = False

            trellis_profile = (
                "fullbody_person" if pipeline_mode == "fullbody_uppermask"
                else "legacy_split_garment"
            )

            for attempt in range(trellis_max):
                success = await trellis_service.run_trellis_pipeline(
                    garment_uuid,
                    trellis_input_image,
                    input_glb_path,
                    profile=trellis_profile,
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
                    backoff = backoff_base * (3**attempt)
                    await asyncio.sleep(backoff)

            if not trellis_success:
                message = f"TRELLIS 3D 변환이 {trellis_max}회 재시도 후 실패했습니다."
                await _update_pipeline_state(
                    garment_uuid,
                    PipelineStage.RIGGING_FAILED,
                    asset_error_message=message,
                )
                await _increment_pipeline_retry_count(garment_uuid)
                raise RuntimeError(message)

            await _update_pipeline_state(
                garment_uuid,
                PipelineStage.TRELLIS_COMPLETE,
            )

        elif not input_glb_path.exists():
            # non-image stub 경로에서만 sample fallback 허용
            success = await trellis_service.copy_sample_glb(input_glb_path)
            if not success:
                message = "샘플 GLB 복사에 실패했습니다."
                await _update_pipeline_state(
                    garment_uuid,
                    PipelineStage.RIGGING_FAILED,
                    asset_error_message=message,
                )
                raise RuntimeError(message)

            await _update_pipeline_state(
                garment_uuid,
                PipelineStage.TRELLIS_COMPLETE,
            )

        # 리깅 단계
        return await run_asset_pipeline(garment_id, input_glb_path, category=category)


async def _increment_pipeline_retry_count(garment_id: uuid.UUID) -> None:
    """파이프라인 재시도 횟수를 1 증가시킨다."""
    async with database.async_session_factory() as db:
        garment = await garment_service.get_garment(db, garment_id)
        if garment is not None:
            garment.pipeline_retry_count = (garment.pipeline_retry_count or 0) + 1
            await db.commit()


# 스캐너가 복구 대상으로 간주하는 상태 집합
_SCANNABLE_STATUSES = {
    PipelineStage.UPLOADED,
    PipelineStage.TRELLIS_PENDING,  # 서버 재시작 시 stuck
    PipelineStage.TRELLIS_COMPLETE,
    PipelineStage.RIGGING_PENDING,
    PipelineStage.RIGGING_IN_PROGRESS,  # 서버 재시작 시 stuck
    PipelineStage.RIGGING_FAILED,  # 재시도 예산이 남은 경우
}

# 서버 재시작 시 중단된 것으로 간주하는 상태 (재시도 카운트 증가 없이 복구)
_STUCK_STATUSES = {
    PipelineStage.TRELLIS_PENDING,
    PipelineStage.RIGGING_IN_PROGRESS,
}


async def _scan_and_rig_pending_garments() -> None:
    """DB에서 파이프라인 대기/stuck/실패 상태인 의류를 스캔하여 자동 복구/실행한다."""
    settings = get_settings()
    max_pipeline_retries = settings.pipeline_max_retries

    try:
        # 세션 범위 안에서 필요한 값만 추출하여 detached ORM 접근을 방지한다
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

            # 이미 실행 중인 태스크가 있으면 건너뛴다
            lock = await get_garment_lock(garment_uuid)
            if lock.locked():
                logger.debug("파이프라인 이미 실행 중: garment_id=%s", garment_id)
                continue

            # RIGGING_FAILED: 재시도 예산이 남아 있는 경우에만 복구
            if asset_status == PipelineStage.RIGGING_FAILED:
                if retry_count >= max_pipeline_retries:
                    logger.debug(
                        "재시도 예산 소진, 건너뜁니다: garment_id=%s (시도=%d/%d)",
                        garment_id,
                        retry_count,
                        max_pipeline_retries,
                    )
                    continue
                # 실패 상태를 UPLOADED로 리셋하여 전체 파이프라인 재시작
                logger.info(
                    "실패 상태 복구, 파이프라인 재시작: garment_id=%s (시도=%d/%d)",
                    garment_id,
                    retry_count + 1,
                    max_pipeline_retries,
                )
                await _update_pipeline_state(
                    garment_uuid,
                    PipelineStage.UPLOADED,
                    asset_error_message=None,
                )
                await maybe_trigger_pipeline(garment_uuid)
                continue

            # stuck 상태 (서버 재시작 시 중단): 가능하면 rigging만 재시작
            if asset_status in _STUCK_STATUSES:
                # canonical input GLB가 있으면 Trellis 재실행 없이 리깅만 복구
                input_path_for_recovery = await _resolve_pipeline_input_path(
                    garment_id, model_url
                )
                if (
                    asset_status == PipelineStage.RIGGING_IN_PROGRESS
                    and input_path_for_recovery
                    and input_path_for_recovery.exists()
                ):
                    # input GLB가 있으면 rigging만 재시작 (Trellis 비용 절약)
                    logger.info(
                        "리깅 단계만 복구 (Trellis 스킵): garment_id=%s",
                        garment_id,
                    )
                    await _update_pipeline_state(
                        garment_uuid,
                        PipelineStage.RIGGING_PENDING,
                        asset_error_message=None,
                    )
                    # 직접 start_asset_pipeline 호출 (maybe_trigger_pipeline은
                    # RIGGING_PENDING을 non_triggerable로 막으므로 no-op이 됨)
                    start_asset_pipeline(
                        garment_id, input_path_for_recovery, category=category,
                    )
                else:
                    logger.info(
                        "전체 파이프라인 복구: garment_id=%s, 이전 상태=%s",
                        garment_id,
                        asset_status,
                    )
                    await _update_pipeline_state(
                        garment_uuid,
                        PipelineStage.UPLOADED,
                        asset_error_message=None,
                    )
                    await maybe_trigger_pipeline(garment_uuid)
                continue

            # UPLOADED: 이미지가 있으면 전체 파이프라인, GLB가 있으면 리깅만
            if asset_status == PipelineStage.UPLOADED:
                await maybe_trigger_pipeline(garment_uuid)
                continue

            # 레거시 원본 GLB URL은 리깅 파이프라인만 실행
            if asset_status not in _SCANNABLE_STATUSES and not _is_legacy_raw_asset_url(
                model_url
            ):
                continue

            # TRELLIS_COMPLETE / RIGGING_PENDING: GLB가 있으면 리깅 시작
            input_path = await _resolve_pipeline_input_path(garment_id, model_url)
            if input_path is None:
                logger.debug(
                    "파이프라인 입력 GLB가 없어 스캔 대상을 건너뜁니다: garment_id=%s",
                    garment_id,
                )
                continue

            logger.info(
                "미처리 의류 발견, 리깅 파이프라인 시작: garment_id=%s", garment_id
            )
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
                "백그라운드 에셋 파이프라인이 종료되었습니다: %s", garment_id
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
    back_path: Path | None = None,
) -> asyncio.Task[Path]:
    """TRELLIS + 리깅 통합 파이프라인을 백그라운드 태스크로 시작한다."""

    async def _runner() -> Path:
        try:
            return await run_full_pipeline(
                garment_id,
                input_glb_path,
                category=category,
                image_path=image_path,
                front_path=front_path,
                back_path=back_path,
            )
        except Exception:
            logger.exception(
                "백그라운드 전체 파이프라인이 종료되었습니다: %s", garment_id
            )
            return input_glb_path

    task = asyncio.create_task(_runner())
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return task


async def maybe_trigger_pipeline(garment_id: uuid.UUID) -> bool:
    """의류의 파이프라인 자동 시작을 시도한다.

    대표 이미지가 존재하고 GLB가 아직 없으면 전체 파이프라인(TRELLIS → 리깅)을 시작한다.
    이미지 없이 GLB만 있으면 리깅 파이프라인만 시작한다.
    이미 진행 중이거나 완료된 경우 False를 반환한다.
    """
    # 이미 실행 중인 태스크가 있으면 건너뛴다
    lock = await get_garment_lock(garment_id)
    if lock.locked():
        return False

    async with database.async_session_factory() as db:
        garment = await garment_service.get_garment(db, garment_id)
        if garment is None:
            return False

        # 이미 파이프라인이 진행 중이거나 완료된 경우 건너뛴다
        non_triggerable = {
            PipelineStage.TRELLIS_PENDING,
            PipelineStage.RIGGING_PENDING,
            PipelineStage.RIGGING_IN_PROGRESS,
            PipelineStage.READY,
            PipelineStage.RIGGING_FALLBACK,
        }
        if garment.asset_status in non_triggerable:
            return False

        garment_id_str = str(garment_id)
        input_glb_path = build_input_glb_path(garment_id_str)
        category = garment.category or "dress"

        # front 이미지 찾기 (auto-trigger는 front 기준으로만)
        from app.services.trellis import is_trellis_available as _trellis_avail

        front_image_path = await garment_service.get_front_image_path(db, garment_id)

        if front_image_path is not None and front_image_path.exists():
            # runtime not ready이면 no-op
            if not _trellis_avail():
                logger.debug(
                    "TRELLIS runtime not ready, auto-trigger 건너뜀: garment_id=%s",
                    garment_id_str,
                )
                return False

            logger.info(
                "이미지 기반 전체 파이프라인 자동 시작: garment_id=%s",
                garment_id_str,
            )
            start_full_pipeline(
                garment_id_str,
                input_glb_path,
                category=category,
                image_path=front_image_path,
                front_path=front_image_path,
            )
            return True

        # 이미지 없지만 GLB가 있으면 리깅만
        resolved = await _resolve_pipeline_input_path(
            garment_id_str,
            garment.model_url,
        )
        if resolved is not None:
            logger.info(
                "GLB 기반 리깅 파이프라인 자동 시작: garment_id=%s",
                garment_id_str,
            )
            start_asset_pipeline(garment_id_str, resolved, category=category)
            return True

        logger.debug(
            "파이프라인 트리거 조건 미충족 (이미지/GLB 없음): garment_id=%s",
            garment_id_str,
        )
        return False


def build_input_glb_path(garment_id: str) -> Path:
    """업로드 의류의 원본 GLB 저장 경로를 반환한다."""
    return GLB_DIR / f"{garment_id}.glb"
