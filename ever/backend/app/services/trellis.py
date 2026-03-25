"""TRELLIS Image-to-3D API 클라이언트를 제공한다.

Bearer job API와 Gradio provider를 동시에 지원한다.
"""

from __future__ import annotations

import asyncio
import logging
import shutil
import uuid
from pathlib import Path

import httpx

from app.core.config import GLB_DIR, get_settings
from app.schemas.pipeline import TrellisJobResult

logger = logging.getLogger(__name__)

# 샘플 GLB 폴백 경로
_SAMPLE_GLB = GLB_DIR / "sample_garment.glb"

# ── Runtime State ────────────────────────────────────────────────

RUNTIME_READY = "ready"
RUNTIME_DISABLED = "disabled"
RUNTIME_MISCONFIGURED = "misconfigured"


def get_trellis_runtime_state() -> str:
    """TRELLIS provider 설정 상태를 반환한다.

    Returns:
        "ready" | "disabled" | "misconfigured"
    """
    settings = get_settings()
    provider = settings.trellis_provider

    if provider == "":
        return RUNTIME_DISABLED

    if provider == "bearer":
        if settings.trellis_api_url and settings.trellis_api_key:
            return RUNTIME_READY
        return RUNTIME_MISCONFIGURED

    if provider == "gradio":
        if settings.trellis_gradio_url:
            return RUNTIME_READY
        return RUNTIME_MISCONFIGURED

    return RUNTIME_MISCONFIGURED


def is_trellis_available() -> bool:
    """TRELLIS가 사용 가능한지 확인한다."""
    return get_trellis_runtime_state() == RUNTIME_READY


# ── Bearer provider (기존) ─────────────────────────────────────────


async def _check_trellis_health() -> bool:
    """TRELLIS 서버 응답을 확인한다."""
    settings = get_settings()
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(
                f"{settings.trellis_api_url}/health",
                headers={"Authorization": f"Bearer {settings.trellis_api_key}"},
            )
            return response.status_code == 200
    except httpx.HTTPError:
        logger.warning("TRELLIS 서버 헬스체크 실패")
        return False


async def submit_trellis_job(image_path: Path) -> str:
    """TRELLIS에 이미지를 제출하고 job_id를 반환한다."""
    settings = get_settings()
    if not image_path.exists():
        raise FileNotFoundError(f"이미지 파일을 찾을 수 없습니다: {image_path}")

    async with httpx.AsyncClient(timeout=settings.trellis_timeout_seconds) as client:
        with open(image_path, "rb") as f:
            response = await client.post(
                f"{settings.trellis_api_url}/api/v1/generate",
                headers={"Authorization": f"Bearer {settings.trellis_api_key}"},
                files={"image": (image_path.name, f, "image/png")},
            )
        response.raise_for_status()
        data = response.json()
        job_id = data.get("job_id", "")
        if not job_id:
            raise RuntimeError("TRELLIS가 유효한 job_id를 반환하지 않았습니다.")
        logger.info("TRELLIS 작업 제출 완료: job_id=%s", job_id)
        return job_id


async def poll_trellis_job(job_id: str) -> TrellisJobResult:
    """TRELLIS 작업 상태를 폴링하여 완료될 때까지 대기한다."""
    settings = get_settings()
    poll_interval = settings.trellis_poll_interval_seconds
    timeout = settings.trellis_timeout_seconds
    elapsed = 0

    async with httpx.AsyncClient(timeout=30) as client:
        while elapsed < timeout:
            response = await client.get(
                f"{settings.trellis_api_url}/api/v1/jobs/{job_id}",
                headers={"Authorization": f"Bearer {settings.trellis_api_key}"},
            )
            response.raise_for_status()
            data = response.json()
            status = data.get("status", "")

            if status == "completed":
                return TrellisJobResult(
                    job_id=job_id,
                    status="completed",
                    download_url=data.get("download_url", ""),
                    error_message=None,
                )
            if status == "failed":
                return TrellisJobResult(
                    job_id=job_id,
                    status="failed",
                    download_url=None,
                    error_message=data.get("error", "TRELLIS 작업이 실패했습니다."),
                )

            await asyncio.sleep(poll_interval)
            elapsed += poll_interval

    return TrellisJobResult(
        job_id=job_id,
        status="timeout",
        download_url=None,
        error_message=f"TRELLIS 작업이 {timeout}초 내에 완료되지 않았습니다.",
    )


async def download_trellis_result(download_url: str, output_path: Path) -> None:
    """TRELLIS 결과 GLB를 다운로드한다."""
    settings = get_settings()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    async with httpx.AsyncClient(timeout=settings.trellis_timeout_seconds) as client:
        response = await client.get(
            download_url,
            headers={"Authorization": f"Bearer {settings.trellis_api_key}"},
        )
        response.raise_for_status()
        output_path.write_bytes(response.content)
        logger.info("TRELLIS 결과 다운로드 완료: %s", output_path)


async def _run_bearer_pipeline(
    image_path: Path,
    output_glb_path: Path,
) -> bool:
    """Bearer job API로 TRELLIS 전체 흐름을 실행한다."""
    job_id = await submit_trellis_job(image_path)
    result = await poll_trellis_job(job_id)

    if result.status != "completed" or not result.download_url:
        logger.error("TRELLIS Bearer 실패: %s", result.error_message)
        return False

    await download_trellis_result(result.download_url, output_glb_path)
    return True


# ── Gradio provider (신규) ──────────────────────────────────────────


async def _run_gradio_pipeline(
    image_path: Path,
    output_glb_path: Path,
) -> bool:
    """Gradio Colab으로 TRELLIS 전체 흐름을 실행한다."""
    from gradio_client import handle_file

    from app.services.colab_gradio import materialize_gradio_file_result, predict_in_thread

    settings = get_settings()

    # trellis2.ipynb 계약: 9개 positional 인자
    result = await predict_in_thread(
        settings.trellis_gradio_url,
        handle_file(str(image_path)),  # 0: input_image
        0,                              # 1: seed
        True,                           # 2: randomize_seed
        12,                             # 3: steps
        7.5,                            # 4: ss_guidance
        7.5,                            # 5: slat_guidance
        1.0,                            # 6: tex_guidance
        300000,                         # 7: decimation_target
        2048,                           # 8: texture_size
        api_name="/generate",
        timeout_seconds=settings.trellis_gradio_timeout_seconds,
    )

    # result = (glb_path, metadata_dict)
    glb_path_str = result[0] if isinstance(result, (tuple, list)) else result
    materialized = materialize_gradio_file_result(glb_path_str, output_glb_path)
    if materialized is None:
        logger.error("TRELLIS Gradio: GLB 결과 파일을 가져올 수 없습니다.")
        return False

    logger.info("TRELLIS Gradio 완료: %s", output_glb_path)
    return True


# ── 통합 런타임 함수 ───────────────────────────────────────────────


async def run_trellis_pipeline(
    garment_id: uuid.UUID,
    image_path: Path,
    output_glb_path: Path,
) -> bool:
    """TRELLIS 전체 흐름: provider에 따라 Bearer 또는 Gradio를 사용한다."""
    settings = get_settings()
    provider = settings.trellis_provider

    try:
        if provider == "bearer":
            return await _run_bearer_pipeline(image_path, output_glb_path)
        if provider == "gradio":
            return await _run_gradio_pipeline(image_path, output_glb_path)

        logger.error("TRELLIS provider '%s' 미지원", provider)
        return False
    except Exception:
        logger.exception("TRELLIS 파이프라인 오류: garment_id=%s", garment_id)
        return False


async def copy_sample_glb(output_path: Path) -> bool:
    """TRELLIS 미설정 시 샘플 GLB를 복사한다. 성공 시 True를 반환한다."""
    if not _SAMPLE_GLB.exists():
        logger.error("샘플 GLB를 찾을 수 없습니다: %s", _SAMPLE_GLB)
        return False

    output_path.parent.mkdir(parents=True, exist_ok=True)
    await asyncio.to_thread(shutil.copy2, _SAMPLE_GLB, output_path)
    logger.info("샘플 GLB를 복사했습니다: %s -> %s", _SAMPLE_GLB, output_path)
    return True
