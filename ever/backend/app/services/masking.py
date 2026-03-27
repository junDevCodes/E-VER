"""의류 마스킹 서비스를 제공한다.

FastAPI+ngrok HTTP task contract를 우선 사용하고,
masking_api_url 미설정 시 기존 Gradio fallback으로 동작한다.

환경변수:
    MASKING_API_URL                       FastAPI+ngrok endpoint (우선)
    MASKING_API_KEY                       HTTP API 인증 키
    MASKING_GRADIO_URL                    Gradio fallback (deprecated)
    MASKING_SUBMIT_TIMEOUT_SECONDS        task 제출 timeout (기본 30)
    MASKING_POLL_INTERVAL_SECONDS         polling 간격 (기본 5)
    MASKING_TASK_TIMEOUT_SECONDS          task 완료 timeout (기본 120)
    MASKING_DOWNLOAD_TIMEOUT_SECONDS      다운로드 timeout (기본 120)
    MASKING_CONCURRENCY_LIMIT             동시 요청 수 (기본 2)
"""

from __future__ import annotations

import asyncio
import json
import logging
from pathlib import Path

from app.core.config import get_settings
from app.core.glb import validate_masked_rigged_glb

logger = logging.getLogger(__name__)

RUNTIME_READY = "ready"
RUNTIME_DISABLED = "disabled"

_semaphore: asyncio.Semaphore | None = None
_semaphore_lock = asyncio.Lock()


async def _get_semaphore() -> asyncio.Semaphore:
    global _semaphore
    async with _semaphore_lock:
        if _semaphore is None:
            settings = get_settings()
            _semaphore = asyncio.Semaphore(settings.masking_concurrency_limit)
    return _semaphore


def _resolve_url() -> str:
    """masking_api_url 우선, masking_gradio_url fallback."""
    settings = get_settings()
    url = settings.masking_api_url or settings.masking_gradio_url
    if settings.masking_api_url and settings.masking_gradio_url:
        logger.debug("masking_api_url 사용 (gradio_url deprecated)")
    return url


def _is_http_mode() -> bool:
    """FastAPI+ngrok HTTP task contract를 사용하는지 여부."""
    return bool(get_settings().masking_api_url)


def get_masking_runtime_state() -> str:
    """Masking 설정 상태를 반환한다."""
    if _resolve_url():
        return RUNTIME_READY
    return RUNTIME_DISABLED


def is_masking_available() -> bool:
    """Masking 서비스 사용 가능 여부를 반환한다."""
    return get_masking_runtime_state() == RUNTIME_READY


# ── HTTP task contract (FastAPI+ngrok) ───────────────────────────


async def _run_http_pipeline(
    input_glb_path: Path,
    output_glb_path: Path,
) -> bool:
    """FastAPI+ngrok HTTP task contract로 Masking을 호출한다."""
    from app.services.colab_api import submit_and_wait

    settings = get_settings()
    base_url = settings.masking_api_url
    api_key = settings.masking_api_key

    glb_bytes = input_glb_path.read_bytes()
    files = {"input_glb": (input_glb_path.name, glb_bytes, "model/gltf-binary")}

    logger.info("Masking HTTP 요청: %s", input_glb_path.name)

    dest, task_resp = await submit_and_wait(
        base_url, api_key, "/mask_clothing", output_glb_path,
        files=files,
        submit_timeout_seconds=settings.masking_submit_timeout_seconds,
        poll_interval_seconds=settings.masking_poll_interval_seconds,
        task_timeout_seconds=settings.masking_task_timeout_seconds,
        download_timeout_seconds=settings.masking_download_timeout_seconds,
    )

    validate_masked_rigged_glb(dest)
    logger.info("Masking HTTP 완료: %s", dest)
    return True


# ── Gradio fallback (deprecated) ─────────────────────────────────


async def _run_gradio_pipeline(
    input_glb_path: Path,
    output_glb_path: Path,
) -> bool:
    """Gradio Colab으로 Masking을 호출한다 (deprecated fallback)."""
    from gradio_client import handle_file

    from app.services.colab_gradio import (
        download_gradio_file,
        extract_gradio_file_url,
        predict_in_thread,
        validate_glb_file,
    )

    settings = get_settings()
    gradio_url = settings.masking_gradio_url

    logger.warning("Masking Gradio fallback 사용 (deprecated): masking_api_url 설정을 권장합니다")
    logger.info("Masking Gradio 시작: %s", input_glb_path.name)

    result = await predict_in_thread(
        gradio_url,
        handle_file(str(input_glb_path)),
        api_name="/mask_clothing",
        timeout_seconds=settings.masking_task_timeout_seconds,
        download_files=False,
    )

    # 결과 파싱: (file, metadata_json, status_text)
    if isinstance(result, (tuple, list)) and len(result) >= 3:
        raw_file = result[0]
        metadata_str = result[1] if isinstance(result[1], str) else ""
        status_text = result[2] if isinstance(result[2], str) else ""
    elif isinstance(result, (tuple, list)) and len(result) == 2:
        raw_file = result[0]
        metadata_str = ""
        status_text = result[1] if isinstance(result[1], str) else ""
    elif isinstance(result, (tuple, list)) and len(result) >= 1:
        raw_file = result[0]
        metadata_str = ""
        status_text = ""
    else:
        logger.error("Masking: 예상치 못한 결과: %s", type(result))
        return False

    if metadata_str:
        try:
            meta = json.loads(metadata_str)
            logger.info("Masking metadata: elapsed=%.1fs, keep=%.1f%%",
                        meta.get("elapsed_seconds", 0),
                        meta.get("keep_ratio", 0) * 100)
        except json.JSONDecodeError:
            pass

    if raw_file is None:
        logger.error("Masking 실패: %s", status_text[:300])
        return False

    download_url = extract_gradio_file_url(raw_file, gradio_url)
    if download_url is None:
        logger.error("Masking: 다운로드 URL 추출 실패")
        return False

    await download_gradio_file(
        download_url,
        output_glb_path,
        timeout_seconds=settings.masking_download_timeout_seconds,
    )

    validate_masked_rigged_glb(output_glb_path)

    logger.info("Masking Gradio 완료: %s → %s (%d KB)",
                input_glb_path.name, output_glb_path.name,
                output_glb_path.stat().st_size // 1024)
    return True


# ── 통합 런타임 함수 ───────────────────────────────────────────────


async def run_masking_pipeline(
    input_glb_path: Path,
    output_glb_path: Path,
) -> bool:
    """Masking으로 rigged GLB를 마스킹한다.

    masking_api_url 설정 시 HTTP task contract, 미설정 시 Gradio fallback.

    Returns:
        True: 성공, False: 실패.
    """
    if not _resolve_url():
        logger.error("Masking URL이 설정되지 않았습니다 (api_url 또는 gradio_url).")
        return False

    sem = await _get_semaphore()
    async with sem:
        try:
            if _is_http_mode():
                return await _run_http_pipeline(input_glb_path, output_glb_path)
            return await _run_gradio_pipeline(input_glb_path, output_glb_path)
        except Exception:
            logger.exception("Masking 중 예외: %s", input_glb_path.name)
            if output_glb_path.exists():
                output_glb_path.unlink(missing_ok=True)
            return False
