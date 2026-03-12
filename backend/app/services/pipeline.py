"""의류 에셋 파이프라인의 비동기 실행을 관리한다."""

from __future__ import annotations

import asyncio
import logging
import uuid
from pathlib import Path

from app import database
from app.core.config import BASE_DIR, GLB_DIR, RIGGED_DIR
from app.models.schemas import PipelineStage
from app.services import garment as garment_service
from app.services.rigging import find_blender

TARGET_FACE_COUNT = 12000
PIPELINE_TIMEOUT_SECONDS = 120
BLENDER_SCRIPT = BASE_DIR / "scripts" / "blender" / "optimize_and_rig_proximity.py"

logger = logging.getLogger(__name__)
_background_tasks: set[asyncio.Task[Path]] = set()


def _remove_file_if_exists(file_path: Path) -> None:
    """부분 생성된 파일이 있으면 제거한다."""
    if file_path.exists():
        file_path.unlink()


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
        str(TARGET_FACE_COUNT),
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


async def run_asset_pipeline(garment_id: str, input_glb_path: Path) -> Path:
    """원본 GLB를 최적화하고 리깅해 최종 서빙 경로를 반환한다."""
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

    blender_path = find_blender()
    if blender_path is None:
        message = "Blender를 찾지 못해 원본 GLB를 fallback으로 서빙합니다."
        logger.warning("Blender 미설치 fallback 사용: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FALLBACK,
            rigged_glb_url=fallback_url,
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

    output_path.parent.mkdir(parents=True, exist_ok=True)
    await _update_pipeline_state(garment_uuid, PipelineStage.RIGGING_IN_PROGRESS)

    try:
        return_code, log_output = await _run_blender_pipeline(
            blender_path,
            source_path,
            output_path,
        )
    except asyncio.TimeoutError as error:
        _remove_file_if_exists(output_path)

        message = "Blender 리깅 시간이 초과되었습니다."
        logger.exception("에셋 파이프라인 타임아웃: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FAILED,
            asset_error_message=message,
        )
        raise RuntimeError(message) from error
    except OSError as error:
        _remove_file_if_exists(output_path)

        message = f"Blender 실행 중 오류가 발생했습니다: {error}"
        logger.exception("에셋 파이프라인 실행 오류: garment_id=%s", garment_id)
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FAILED,
            asset_error_message=message,
        )
        raise RuntimeError(message) from error

    if return_code != 0 or not output_path.exists() or output_path.stat().st_size <= 0:
        _remove_file_if_exists(output_path)

        message = log_output or "Blender 리깅 파이프라인이 실패했습니다."
        logger.error(
            "에셋 파이프라인 실패: garment_id=%s, detail=%s",
            garment_id,
            message,
        )
        await _update_pipeline_state(
            garment_uuid,
            PipelineStage.RIGGING_FAILED,
            asset_error_message=message,
        )
        raise RuntimeError(message)

    logger.info("에셋 파이프라인 완료: garment_id=%s", garment_id)
    await _update_pipeline_state(
        garment_uuid,
        PipelineStage.READY,
        rigged_glb_url=ready_url,
        model_url=ready_url,
        asset_error_message=None,
    )
    return output_path


def start_asset_pipeline(garment_id: str, input_glb_path: Path) -> asyncio.Task[Path]:
    """의류 에셋 파이프라인을 백그라운드 태스크로 시작한다."""

    async def _runner() -> Path:
        try:
            return await run_asset_pipeline(garment_id, input_glb_path)
        except Exception:
            logger.exception(
                "백그라운드 에셋 파이프라인이 종료되었습니다: %s", garment_id
            )
            return input_glb_path

    task = asyncio.create_task(_runner())
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return task


def build_input_glb_path(garment_id: str) -> Path:
    """업로드 의류의 원본 GLB 저장 경로를 반환한다."""
    return GLB_DIR / f"{garment_id}.glb"
