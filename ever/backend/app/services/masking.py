"""의류 마스킹 서비스를 제공한다.

Gradio endpoint로 rigged GLB → masked GLB (상의만 visible) 변환을 수행한다.
UniRig 서비스와 동일한 download_files=False + 직접 스트리밍 다운로드 패턴.

환경변수:
    MASKING_GRADIO_URL        Masking Gradio 서버 URL
    MASKING_GRADIO_TIMEOUT_SECONDS   predict timeout (기본 120)
"""

from __future__ import annotations

import asyncio
import json
import logging
from pathlib import Path

from app.core.config import get_settings

logger = logging.getLogger(__name__)

RUNTIME_READY = "ready"
RUNTIME_DISABLED = "disabled"

_semaphore: asyncio.Semaphore | None = None


def _get_semaphore() -> asyncio.Semaphore:
    global _semaphore
    if _semaphore is None:
        _semaphore = asyncio.Semaphore(2)  # masking은 가벼워서 2 동시 허용
    return _semaphore


def get_masking_runtime_state() -> str:
    settings = get_settings()
    url = settings.masking_gradio_url
    if not url or not url.startswith("http"):
        return RUNTIME_DISABLED
    return RUNTIME_READY


def is_masking_available() -> bool:
    return get_masking_runtime_state() == RUNTIME_READY


async def run_masking_pipeline(
    input_glb_path: Path,
    output_glb_path: Path,
) -> bool:
    """Masking Gradio로 rigged GLB를 마스킹한다.

    Returns:
        True: 성공, False: 실패.
    """
    from gradio_client import handle_file

    from app.services.colab_gradio import (
        download_gradio_file,
        extract_gradio_file_url,
        predict_in_thread,
        validate_glb_file,
    )

    settings = get_settings()
    gradio_url = settings.masking_gradio_url

    if not gradio_url:
        logger.error("Masking Gradio URL이 설정되지 않았습니다.")
        return False

    sem = _get_semaphore()
    async with sem:
        logger.info("Masking 시작: %s", input_glb_path.name)

        try:
            result = await predict_in_thread(
                gradio_url,
                handle_file(str(input_glb_path)),
                api_name="/mask_clothing",
                timeout_seconds=settings.masking_gradio_timeout_seconds,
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
                timeout_seconds=settings.masking_gradio_timeout_seconds,
            )

            from app.core.glb import validate_masked_rigged_glb
            validate_masked_rigged_glb(output_glb_path)

            logger.info("Masking 완료: %s → %s (%d KB)",
                        input_glb_path.name, output_glb_path.name,
                        output_glb_path.stat().st_size // 1024)
            return True

        except Exception:
            logger.exception("Masking 중 예외: %s", input_glb_path.name)
            if output_glb_path.exists():
                output_glb_path.unlink(missing_ok=True)
            return False
