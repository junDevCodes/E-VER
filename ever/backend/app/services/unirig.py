"""UniRig auto-rigging 서비스를 제공한다.

Colab Gradio endpoint로 GLB → rigged GLB 변환을 수행한다.
Trellis와 동일한 download_files=False + 직접 스트리밍 다운로드 패턴을 따른다.

환경변수:
    RIGGING_PROVIDER=unirig          provider dispatcher에서 선택
    UNIRIG_GRADIO_URL=https://...    Colab share URL
    UNIRIG_GRADIO_TIMEOUT_SECONDS    predict timeout (기본 900)
    UNIRIG_GRADIO_DOWNLOAD_TIMEOUT_SECONDS  다운로드 timeout (기본 900)
    UNIRIG_CONCURRENCY_LIMIT         동시 요청 수 (기본 1)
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
RUNTIME_MISCONFIGURED = "misconfigured"

# Module-level semaphore — Colab 단일 세션 보호
_semaphore: asyncio.Semaphore | None = None


def _get_semaphore() -> asyncio.Semaphore:
    global _semaphore
    if _semaphore is None:
        settings = get_settings()
        _semaphore = asyncio.Semaphore(settings.unirig_concurrency_limit)
    return _semaphore


def get_unirig_runtime_state() -> str:
    """UniRig provider 설정 상태를 반환한다."""
    settings = get_settings()
    if settings.rigging_provider != "unirig":
        return RUNTIME_DISABLED

    url = settings.unirig_gradio_url
    if not url:
        return RUNTIME_MISCONFIGURED
    if not url.startswith("http"):
        return RUNTIME_MISCONFIGURED

    return RUNTIME_READY


def is_unirig_available() -> bool:
    """UniRig 서비스 사용 가능 여부를 반환한다."""
    return get_unirig_runtime_state() == RUNTIME_READY


# ── Pipeline ─────────────────────────────────────────────────────


async def run_unirig_pipeline(
    input_glb_path: Path,
    output_glb_path: Path,
) -> bool:
    """UniRig Colab Gradio로 GLB를 리깅한다.

    Args:
        input_glb_path: 입력 static GLB 경로.
        output_glb_path: 출력 rigged GLB 저장 경로.

    Returns:
        True: 리깅 성공, False: 실패.
    """
    from gradio_client import handle_file

    from app.services.colab_gradio import (
        download_gradio_file,
        extract_gradio_file_url,
        predict_in_thread,
        validate_rigged_glb_file,
    )

    settings = get_settings()
    gradio_url = settings.unirig_gradio_url

    if not gradio_url:
        logger.error("UniRig Gradio URL이 설정되지 않았습니다.")
        return False

    sem = _get_semaphore()
    async with sem:
        logger.info(
            "UniRig 리깅 시작: %s (%d KB)",
            input_glb_path.name,
            input_glb_path.stat().st_size // 1024,
        )

        try:
            # 1단계: Gradio predict (download_files=False)
            result = await predict_in_thread(
                gradio_url,
                handle_file(str(input_glb_path)),
                api_name="/auto_rig",
                timeout_seconds=settings.unirig_gradio_timeout_seconds,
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
                timeout_seconds=settings.unirig_gradio_download_timeout_seconds,
            )

            # 5단계: semantic validation
            validate_rigged_glb_file(output_glb_path)

            logger.info(
                "UniRig 리깅 완료: %s → %s (%d KB)",
                input_glb_path.name,
                output_glb_path.name,
                output_glb_path.stat().st_size // 1024,
            )
            return True

        except Exception:
            logger.exception("UniRig 리깅 중 예외 발생: %s", input_glb_path.name)
            # partial output 정리
            if output_glb_path.exists():
                output_glb_path.unlink(missing_ok=True)
            return False
