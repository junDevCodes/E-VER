"""UniRig auto-rigging 서비스를 제공한다.

FastAPI+ngrok HTTP task contract를 우선 사용하고,
unirig_api_url 미설정 시 기존 Gradio fallback으로 동작한다.

환경변수:
    UNIRIG_API_URL                       FastAPI+ngrok endpoint (우선)
    UNIRIG_API_KEY                       HTTP API 인증 키
    UNIRIG_GRADIO_URL                    Gradio fallback (deprecated)
    UNIRIG_SUBMIT_TIMEOUT_SECONDS        task 제출 timeout (기본 30)
    UNIRIG_POLL_INTERVAL_SECONDS         polling 간격 (기본 10)
    UNIRIG_TASK_TIMEOUT_SECONDS          task 완료 timeout (기본 900)
    UNIRIG_DOWNLOAD_TIMEOUT_SECONDS      다운로드 timeout (기본 900)
    UNIRIG_CONCURRENCY_LIMIT             동시 요청 수 (기본 1)
"""

from __future__ import annotations

import asyncio
import json
import logging
from pathlib import Path

from app.core.config import get_settings

logger = logging.getLogger(__name__)

# ── Runtime State ────────────────────────────────────────────────

RUNTIME_READY = "ready"
RUNTIME_DISABLED = "disabled"

# Module-level semaphore — Colab 단일 세션 보호
_semaphore: asyncio.Semaphore | None = None
_semaphore_lock = asyncio.Lock()


async def _get_semaphore() -> asyncio.Semaphore:
    global _semaphore
    async with _semaphore_lock:
        if _semaphore is None:
            settings = get_settings()
            _semaphore = asyncio.Semaphore(settings.unirig_concurrency_limit)
    return _semaphore


def _resolve_url() -> str:
    """unirig_api_url 우선, unirig_gradio_url fallback."""
    settings = get_settings()
    url = settings.unirig_api_url or settings.unirig_gradio_url
    if settings.unirig_api_url and settings.unirig_gradio_url:
        logger.debug("unirig_api_url 사용 (gradio_url deprecated)")
    return url


def _is_http_mode() -> bool:
    """FastAPI+ngrok HTTP task contract를 사용하는지 여부."""
    return bool(get_settings().unirig_api_url)


def get_unirig_runtime_state() -> str:
    """UniRig 설정 상태를 반환한다."""
    if _resolve_url():
        return RUNTIME_READY
    return RUNTIME_DISABLED


def is_unirig_available() -> bool:
    """UniRig 서비스 사용 가능 여부를 반환한다."""
    return get_unirig_runtime_state() == RUNTIME_READY


# ── HTTP task contract (FastAPI+ngrok) ───────────────────────────


async def _run_http_pipeline(
    input_glb_path: Path,
    output_glb_path: Path,
) -> bool:
    """FastAPI+ngrok HTTP task contract로 UniRig를 호출한다."""
    from app.services.colab_api import submit_and_wait
    from app.services.colab_gradio import validate_rigged_glb_file

    settings = get_settings()
    base_url = settings.unirig_api_url
    api_key = settings.unirig_api_key

    glb_bytes = input_glb_path.read_bytes()
    files = {"input_glb": (input_glb_path.name, glb_bytes, "model/gltf-binary")}

    logger.info("UniRig HTTP 리깅 요청: %s", input_glb_path.name)

    dest, task_resp = await submit_and_wait(
        base_url, api_key, "/auto_rig", output_glb_path,
        files=files,
        submit_timeout_seconds=settings.unirig_submit_timeout_seconds,
        poll_interval_seconds=settings.unirig_poll_interval_seconds,
        task_timeout_seconds=settings.unirig_task_timeout_seconds,
        download_timeout_seconds=settings.unirig_download_timeout_seconds,
    )

    validate_rigged_glb_file(dest)
    logger.info("UniRig HTTP 완료: %s", dest)
    return True


# ── Gradio fallback (deprecated) ─────────────────────────────────


async def _run_gradio_pipeline(
    input_glb_path: Path,
    output_glb_path: Path,
) -> bool:
    """Gradio Colab으로 UniRig를 호출한다 (deprecated fallback)."""
    from gradio_client import handle_file

    from app.services.colab_gradio import (
        download_gradio_file,
        extract_gradio_file_url,
        predict_in_thread,
        validate_rigged_glb_file,
    )

    settings = get_settings()
    gradio_url = settings.unirig_gradio_url

    logger.warning("UniRig Gradio fallback 사용 (deprecated): unirig_api_url 설정을 권장합니다")
    logger.info(
        "UniRig Gradio 리깅 시작: %s (%d KB)",
        input_glb_path.name,
        input_glb_path.stat().st_size // 1024,
    )

    # 1단계: Gradio predict (download_files=False)
    result = await predict_in_thread(
        gradio_url,
        handle_file(str(input_glb_path)),
        api_name="/auto_rig",
        timeout_seconds=settings.unirig_task_timeout_seconds,
        download_files=False,
    )

    # 2단계: 결과 파싱 — 3-tuple (file, metadata_json, status_text) 또는 2-tuple (file, status_text)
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
        logger.error("UniRig: 예상치 못한 결과 형태: %s", type(result))
        return False

    # metadata 로깅
    if metadata_str:
        try:
            meta = json.loads(metadata_str)
            logger.info(
                "UniRig metadata: elapsed=%.1fs, size=%d, joints=%d, merge=%s",
                meta.get("elapsed_seconds", 0),
                meta.get("output_size_bytes", 0),
                meta.get("joint_count", 0),
                meta.get("merge_ok", False),
            )
        except json.JSONDecodeError:
            logger.warning("UniRig metadata JSON 파싱 실패: %s", metadata_str[:100])

    # 파일 없음 = 리깅 실패
    if raw_file is None:
        logger.error("UniRig 리깅 실패: %s", status_text[:300])
        return False

    # 3단계: GLB 다운로드 URL 추출
    download_url = extract_gradio_file_url(raw_file, gradio_url)
    if download_url is None:
        logger.error(
            "UniRig: raw output에서 다운로드 URL을 추출할 수 없습니다: %s",
            raw_file,
        )
        return False

    logger.info("UniRig GLB 다운로드 시작: %s", download_url[:100])

    # 4단계: 직접 다운로드
    await download_gradio_file(
        download_url,
        output_glb_path,
        timeout_seconds=settings.unirig_download_timeout_seconds,
    )

    # 5단계: semantic validation
    validate_rigged_glb_file(output_glb_path)

    logger.info(
        "UniRig Gradio 리깅 완료: %s → %s (%d KB)",
        input_glb_path.name,
        output_glb_path.name,
        output_glb_path.stat().st_size // 1024,
    )
    return True


# ── 통합 런타임 함수 ───────────────────────────────────────────────


async def run_unirig_pipeline(
    input_glb_path: Path,
    output_glb_path: Path,
) -> bool:
    """UniRig로 GLB를 리깅한다.

    unirig_api_url 설정 시 HTTP task contract, 미설정 시 Gradio fallback.

    Args:
        input_glb_path: 입력 static GLB 경로.
        output_glb_path: 출력 rigged GLB 저장 경로.

    Returns:
        True: 리깅 성공, False: 실패.
    """
    if not _resolve_url():
        logger.error("UniRig URL이 설정되지 않았습니다 (api_url 또는 gradio_url).")
        return False

    sem = await _get_semaphore()
    async with sem:
        try:
            if _is_http_mode():
                return await _run_http_pipeline(input_glb_path, output_glb_path)
            return await _run_gradio_pipeline(input_glb_path, output_glb_path)
        except Exception:
            logger.exception("UniRig 리깅 중 예외 발생: %s", input_glb_path.name)
            # partial output 정리
            if output_glb_path.exists():
                output_glb_path.unlink(missing_ok=True)
            return False
