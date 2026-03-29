"""TRELLIS Image-to-3D 클라이언트를 제공한다.

FastAPI+ngrok HTTP task contract를 우선 사용하고,
trellis_api_url 미설정 시 기존 Gradio fallback으로 동작한다.
"""

from __future__ import annotations

import logging
import uuid
from pathlib import Path

from app.core.config import get_settings
from app.services.colab_gradio import validate_glb_file

logger = logging.getLogger(__name__)

RUNTIME_READY = "ready"
RUNTIME_DISABLED = "disabled"


def _resolve_url() -> str:
    """trellis_api_url 우선, trellis_gradio_url fallback."""
    settings = get_settings()
    url = settings.trellis_api_url or settings.trellis_gradio_url
    if settings.trellis_api_url and settings.trellis_gradio_url:
        logger.debug("trellis_api_url 사용 (gradio_url deprecated)")
    return url


def _is_http_mode() -> bool:
    """FastAPI+ngrok HTTP task contract를 사용하는지 여부."""
    return bool(get_settings().trellis_api_url)


def get_trellis_runtime_state() -> str:
    """TRELLIS 설정 상태를 반환한다."""
    if _resolve_url():
        return RUNTIME_READY
    return RUNTIME_DISABLED


def is_trellis_available() -> bool:
    """TRELLIS가 사용 가능한지 확인한다."""
    return get_trellis_runtime_state() == RUNTIME_READY


# ── HTTP task contract (FastAPI+ngrok) ───────────────────────────


async def _run_http_pipeline(
    image_path: Path,
    output_glb_path: Path,
    *,
    decimation_target: int = 100_000,
    texture_size: int = 2048,
) -> bool:
    """FastAPI+ngrok HTTP task contract로 TRELLIS를 호출한다."""
    from app.services.colab_api import submit_and_wait

    settings = get_settings()
    base_url = settings.trellis_api_url
    api_key = settings.trellis_api_key

    image_bytes = image_path.read_bytes()
    files = {"image": (image_path.name, image_bytes, "image/png")}
    data = {
        "seed": "0",
        "randomize_seed": "true",
        "steps": "12",
        "ss_guidance": "7.5",
        "slat_guidance": "7.5",
        "tex_guidance": "1.0",
        "decimation_target": str(decimation_target),
        "texture_size": str(texture_size),
    }

    logger.info("TRELLIS HTTP 생성 요청: %s", image_path.name)

    dest, task_resp = await submit_and_wait(
        base_url, api_key, "/generate", output_glb_path,
        files=files, data=data,
        submit_timeout_seconds=settings.trellis_submit_timeout_seconds,
        poll_interval_seconds=settings.trellis_poll_interval_seconds,
        task_timeout_seconds=settings.trellis_task_timeout_seconds,
        download_timeout_seconds=settings.trellis_download_timeout_seconds,
    )

    validate_glb_file(dest)
    logger.info("TRELLIS HTTP 완료: %s", dest)
    return True


# ── Gradio fallback (deprecated) ─────────────────────────────────


async def _run_gradio_pipeline(
    image_path: Path,
    output_glb_path: Path,
    *,
    decimation_target: int = 100_000,
    texture_size: int = 2048,
) -> bool:
    """Gradio Colab으로 TRELLIS를 호출한다 (deprecated fallback)."""
    from gradio_client import handle_file

    from app.services.colab_gradio import (
        download_gradio_file,
        extract_gradio_file_url,
        predict_in_thread,
    )

    settings = get_settings()
    gradio_url = settings.trellis_gradio_url

    logger.warning("TRELLIS Gradio fallback 사용 (deprecated): trellis_api_url 설정을 권장합니다")
    logger.info("TRELLIS Gradio 생성 요청: %s", image_path.name)

    result = await predict_in_thread(
        gradio_url,
        handle_file(str(image_path)),
        0, True, 12, 7.5, 7.5, 1.0,
        decimation_target, texture_size,
        api_name="/generate",
        timeout_seconds=settings.trellis_task_timeout_seconds,
        download_files=False,
    )

    raw_glb_output = result[0] if isinstance(result, (tuple, list)) else result
    download_url = extract_gradio_file_url(raw_glb_output, gradio_url)
    if download_url is None:
        logger.error("TRELLIS Gradio: URL 추출 실패: %s", raw_glb_output)
        return False

    try:
        await download_gradio_file(
            download_url, output_glb_path,
            timeout_seconds=settings.trellis_download_timeout_seconds,
        )
    except Exception as exc:
        logger.error("TRELLIS Gradio GLB 다운로드 실패: %s", exc)
        return False

    try:
        validate_glb_file(output_glb_path)
    except RuntimeError as exc:
        logger.error("TRELLIS Gradio GLB 검증 실패: %s", exc)
        if output_glb_path.exists():
            output_glb_path.unlink(missing_ok=True)
        return False

    logger.info("TRELLIS Gradio 완료: %s", output_glb_path)
    return True


# ── 통합 런타임 함수 ───────────────────────────────────────────────


async def run_trellis_pipeline(
    garment_id: uuid.UUID,
    image_path: Path,
    output_glb_path: Path,
) -> bool:
    """TRELLIS로 이미지 → 3D GLB를 생성한다.

    trellis_api_url 설정 시 HTTP task contract, 미설정 시 Gradio fallback.
    """
    try:
        if _is_http_mode():
            return await _run_http_pipeline(image_path, output_glb_path)
        return await _run_gradio_pipeline(image_path, output_glb_path)
    except Exception:
        logger.exception("TRELLIS 파이프라인 오류: garment_id=%s", garment_id)
        return False


async def generate_glb_with_params(
    image_path: Path,
    output_glb_path: Path,
    *,
    seed: int = 0,
    randomize_seed: bool = True,
    steps: int = 12,
    ss_guidance: float = 7.5,
    slat_guidance: float = 7.5,
    tex_guidance: float = 1.0,
    decimation_target: int = 300_000,
    texture_size: int = 2048,
) -> dict[str, object]:
    """파라미터를 지정하여 GLB를 생성한다. 내부 에셋 랩용.

    Raises:
        RuntimeError: 설정 미완, 생성 실패, 다운로드 실패, 검증 실패 시.
    """
    if not is_trellis_available():
        raise RuntimeError("TRELLIS가 설정되지 않았습니다.")

    settings = get_settings()

    if _is_http_mode():
        from app.services.colab_api import submit_and_wait

        image_bytes = image_path.read_bytes()
        files = {"image": (image_path.name, image_bytes, "image/png")}
        data = {
            "seed": str(seed),
            "randomize_seed": str(randomize_seed).lower(),
            "steps": str(steps),
            "ss_guidance": str(ss_guidance),
            "slat_guidance": str(slat_guidance),
            "tex_guidance": str(tex_guidance),
            "decimation_target": str(decimation_target),
            "texture_size": str(texture_size),
        }

        _, task_resp = await submit_and_wait(
            settings.trellis_api_url, settings.trellis_api_key,
            "/generate", output_glb_path,
            files=files, data=data,
            submit_timeout_seconds=settings.trellis_submit_timeout_seconds,
            poll_interval_seconds=settings.trellis_poll_interval_seconds,
            task_timeout_seconds=settings.trellis_task_timeout_seconds,
            download_timeout_seconds=settings.trellis_download_timeout_seconds,
        )
        validate_glb_file(output_glb_path)
        metadata = task_resp.get("result", {}).get("metadata", {})
        return metadata if isinstance(metadata, dict) else {}

    # Gradio fallback
    from gradio_client import handle_file

    from app.services.colab_gradio import (
        download_gradio_file,
        extract_gradio_file_url,
        predict_in_thread,
    )

    gradio_url = settings.trellis_gradio_url
    result = await predict_in_thread(
        gradio_url,
        handle_file(str(image_path)),
        seed, randomize_seed, steps, ss_guidance, slat_guidance, tex_guidance,
        decimation_target, texture_size,
        api_name="/generate",
        timeout_seconds=settings.trellis_task_timeout_seconds,
        download_files=False,
    )

    raw_glb_output = result[0] if isinstance(result, (tuple, list)) else result
    metadata = result[1] if isinstance(result, (tuple, list)) and len(result) > 1 else {}

    download_url = extract_gradio_file_url(raw_glb_output, gradio_url)
    if download_url is None:
        raise RuntimeError(f"TRELLIS raw output에서 URL 추출 실패: {raw_glb_output}")

    await download_gradio_file(
        download_url, output_glb_path,
        timeout_seconds=settings.trellis_download_timeout_seconds,
    )
    validate_glb_file(output_glb_path)
    return metadata if isinstance(metadata, dict) else {}
