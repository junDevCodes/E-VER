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


def is_trellis_gradio_configured() -> bool:
    """TRELLIS Gradio provider가 설정되어 있는지 확인한다."""
    settings = get_settings()
    return settings.trellis_provider == "gradio" and bool(settings.trellis_gradio_url)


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
    *,
    decimation_target: int = 5000,
    texture_size: int = 2048,
) -> bool:
    """Gradio Colab으로 TRELLIS 전체 흐름을 실행한다.

    download_files=False로 호출하여 gradio_client 자동 다운로드를 우회하고,
    백엔드가 httpx.stream()으로 직접 GLB를 받는다.
    """
    from gradio_client import handle_file

    from app.services.colab_gradio import (
        download_gradio_file,
        extract_gradio_file_url,
        predict_in_thread,
        validate_glb_file,
    )

    settings = get_settings()
    gradio_url = settings.trellis_gradio_url

    # 1단계: Gradio predict (download_files=False → raw FileData 반환)
    logger.info("TRELLIS Gradio 생성 요청 시작: %s", image_path.name)
    result = await predict_in_thread(
        gradio_url,
        handle_file(str(image_path)),  # 0: input_image
        0,                              # 1: seed
        True,                           # 2: randomize_seed
        12,                             # 3: steps
        7.5,                            # 4: ss_guidance
        7.5,                            # 5: slat_guidance
        1.0,                            # 6: tex_guidance
        decimation_target,              # 7: decimation_target
        texture_size,                   # 8: texture_size
        api_name="/generate",
        timeout_seconds=settings.trellis_gradio_timeout_seconds,
        download_files=False,
    )

    # 2단계: raw 결과에서 GLB 다운로드 URL 추출
    raw_glb_output = result[0] if isinstance(result, (tuple, list)) else result
    logger.info("TRELLIS Gradio 생성 완료, raw output 파싱: %s", type(raw_glb_output).__name__)

    download_url = extract_gradio_file_url(raw_glb_output, gradio_url)
    if download_url is None:
        logger.error(
            "TRELLIS Gradio: raw output에서 다운로드 URL을 추출할 수 없습니다: %s",
            raw_glb_output,
        )
        return False

    logger.info("TRELLIS Gradio GLB 다운로드 시작: %s", download_url[:100])

    # 3단계: 직접 다운로드 (httpx.stream, read timeout=None)
    try:
        await download_gradio_file(
            download_url,
            output_glb_path,
            timeout_seconds=settings.trellis_gradio_download_timeout_seconds,
        )
    except Exception as exc:
        logger.error("TRELLIS Gradio GLB 직접 다운로드 실패: %s", exc)
        return False

    # 4단계: GLB 파일 검증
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
    *,
    profile: str = "legacy_split_garment",
) -> bool:
    """TRELLIS 전체 흐름: provider에 따라 Bearer 또는 Gradio를 사용한다.

    profile: 'legacy_split_garment' (5000 faces) 또는 'fullbody_person' (원본 보존)
    """
    settings = get_settings()
    provider = settings.trellis_provider

    # Profile-based parameters
    if profile == "fullbody_person":
        decimation = 100000  # effectively no decimation
        texture = 2048
        logger.info("TRELLIS profile=fullbody_person: decimation=%d", decimation)
    else:
        decimation = 5000
        texture = 2048

    try:
        if provider == "bearer":
            return await _run_bearer_pipeline(image_path, output_glb_path)
        if provider == "gradio":
            return await _run_gradio_pipeline(
                image_path, output_glb_path,
                decimation_target=decimation, texture_size=texture,
            )

        logger.error("TRELLIS provider '%s' 미지원", provider)
        return False
    except Exception:
        logger.exception("TRELLIS 파이프라인 오류: garment_id=%s", garment_id)
        return False


async def generate_glb_with_gradio_params(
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
    """파라미터를 지정하여 Gradio로 GLB를 생성한다. 내부 에셋 랩용.

    실패 시 예외를 발생시킨다 (bool 반환 아님).

    Returns:
        trellis metadata dict.

    Raises:
        RuntimeError: 설정 미완, 생성 실패, 다운로드 실패, 검증 실패 시.
    """
    from gradio_client import handle_file

    from app.services.colab_gradio import (
        download_gradio_file,
        extract_gradio_file_url,
        predict_in_thread,
        validate_glb_file,
    )

    settings = get_settings()
    gradio_url = settings.trellis_gradio_url

    if not is_trellis_gradio_configured():
        raise RuntimeError("TRELLIS Gradio가 설정되지 않았습니다.")

    logger.info("TRELLIS Gradio (params) 생성 요청: decimation=%d, texture=%d", decimation_target, texture_size)

    result = await predict_in_thread(
        gradio_url,
        handle_file(str(image_path)),
        seed,
        randomize_seed,
        steps,
        ss_guidance,
        slat_guidance,
        tex_guidance,
        decimation_target,
        texture_size,
        api_name="/generate",
        timeout_seconds=settings.trellis_gradio_timeout_seconds,
        download_files=False,
    )

    raw_glb_output = result[0] if isinstance(result, (tuple, list)) else result
    metadata = result[1] if isinstance(result, (tuple, list)) and len(result) > 1 else {}

    download_url = extract_gradio_file_url(raw_glb_output, gradio_url)
    if download_url is None:
        raise RuntimeError(f"TRELLIS raw output에서 URL 추출 실패: {raw_glb_output}")

    logger.info("TRELLIS Gradio GLB 다운로드: %s", download_url[:100])

    await download_gradio_file(
        download_url,
        output_glb_path,
        timeout_seconds=settings.trellis_gradio_download_timeout_seconds,
    )

    validate_glb_file(output_glb_path)
    logger.info("TRELLIS Gradio (params) 완료: %s", output_glb_path)

    return metadata if isinstance(metadata, dict) else {}


async def copy_sample_glb(output_path: Path) -> bool:
    """TRELLIS 미설정 시 샘플 GLB를 복사한다. 성공 시 True를 반환한다."""
    if not _SAMPLE_GLB.exists():
        logger.error("샘플 GLB를 찾을 수 없습니다: %s", _SAMPLE_GLB)
        return False

    output_path.parent.mkdir(parents=True, exist_ok=True)
    await asyncio.to_thread(shutil.copy2, _SAMPLE_GLB, output_path)
    logger.info("샘플 GLB를 복사했습니다: %s -> %s", _SAMPLE_GLB, output_path)
    return True
