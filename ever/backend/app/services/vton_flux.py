"""VTON FLUX 가상 시착 서비스 클라이언트를 제공한다.

Colab FastAPI+ngrok endpoint로 사용자 사진 + 의류 데이터를 보내
착장 전신 이미지(JPEG)를 받아온다.

환경변수:
    VTON_FLUX_API_URL                  FastAPI+ngrok endpoint
    VTON_FLUX_API_KEY                  HTTP API 인증 키
    VTON_FLUX_ANALYZE_TIMEOUT_SECONDS  /analyze 동기 timeout (기본 60)
    VTON_FLUX_SUBMIT_TIMEOUT_SECONDS   /generate 제출 timeout (기본 30)
    VTON_FLUX_POLL_INTERVAL_SECONDS    task polling 간격 (기본 5)
    VTON_FLUX_TASK_TIMEOUT_SECONDS     task 완료 timeout (기본 120)
    VTON_FLUX_DOWNLOAD_TIMEOUT_SECONDS 이미지 다운로드 timeout (기본 60)
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger(__name__)

RUNTIME_READY = "ready"
RUNTIME_DISABLED = "disabled"


def get_vton_flux_runtime_state() -> str:
    """VTON FLUX 설정 상태를 반환한다."""
    settings = get_settings()
    if settings.vton_flux_api_url:
        return RUNTIME_READY
    return RUNTIME_DISABLED


def is_vton_flux_available() -> bool:
    """VTON FLUX 사용 가능 여부를 반환한다."""
    return get_vton_flux_runtime_state() == RUNTIME_READY


async def analyze_fit(
    person_image_path: Path,
    *,
    height_cm: float,
    weight_kg: float,
    gender: str,
    garment_json: str,
    operation: str = "replace",
) -> dict[str, Any]:
    """VTON /analyze 동기 엔드포인트를 호출한다.

    체형 분석, 핏 평가, 프롬프트 생성을 수행한다.

    Returns:
        analyze 응답 dict (recommended_size, prompts, fit_results 등).

    Raises:
        RuntimeError: 서비스 미설정 또는 호출 실패.
    """
    from app.services.colab_api import call_sync_endpoint

    settings = get_settings()
    if not settings.vton_flux_api_url:
        raise RuntimeError("VTON FLUX API URL이 설정되지 않았습니다.")

    image_bytes = person_image_path.read_bytes()
    files = {"person_image": (person_image_path.name, image_bytes, "image/jpeg")}
    data = {
        "height_cm": str(height_cm),
        "weight_kg": str(weight_kg),
        "gender": gender,
        "garment_json": garment_json,
        "operation": operation,
    }

    logger.info("VTON analyze 요청: %s (%.0fcm, %.0fkg, %s)", person_image_path.name, height_cm, weight_kg, gender)

    result = await call_sync_endpoint(
        settings.vton_flux_api_url,
        settings.vton_flux_api_key,
        "/analyze",
        files=files,
        data=data,
        timeout_seconds=settings.vton_flux_analyze_timeout_seconds,
    )

    logger.info("VTON analyze 완료: recommended_size=%s", result.get("recommended_size"))
    return result


async def generate_image(
    person_image_path: Path,
    output_image_path: Path,
    *,
    prompt: str,
    width: int = 768,
    height: int = 1024,
    garment_image_path: Path | None = None,
) -> Path:
    """VTON /generate 비동기 엔드포인트로 착장 이미지를 생성한다.

    Args:
        person_image_path: 사용자 전신 사진 경로.
        output_image_path: 결과 JPEG 저장 경로.
        prompt: FLUX 생성 프롬프트 (analyze 결과에서 획득).
        width: 출력 이미지 너비.
        height: 출력 이미지 높이.
        garment_image_path: 의류 참조 이미지 (선택).

    Returns:
        저장된 이미지 경로.

    Raises:
        RuntimeError: 서비스 미설정, 생성 실패, 다운로드 실패.
    """
    from app.services.colab_api import submit_and_wait

    settings = get_settings()
    if not settings.vton_flux_api_url:
        raise RuntimeError("VTON FLUX API URL이 설정되지 않았습니다.")

    person_bytes = person_image_path.read_bytes()
    files: dict[str, tuple[str, bytes, str]] = {
        "person_image": (person_image_path.name, person_bytes, "image/jpeg"),
    }
    if garment_image_path and garment_image_path.exists():
        garment_bytes = garment_image_path.read_bytes()
        files["garment_image"] = (garment_image_path.name, garment_bytes, "image/jpeg")

    data = {
        "prompt": prompt,
        "width": str(width),
        "height": str(height),
    }

    logger.info("VTON generate 요청: %s (%dx%d)", person_image_path.name, width, height)

    dest, task_resp = await submit_and_wait(
        settings.vton_flux_api_url,
        settings.vton_flux_api_key,
        "/generate",
        output_image_path,
        files=files,
        data=data,
        submit_timeout_seconds=settings.vton_flux_submit_timeout_seconds,
        poll_interval_seconds=settings.vton_flux_poll_interval_seconds,
        task_timeout_seconds=settings.vton_flux_task_timeout_seconds,
        download_timeout_seconds=settings.vton_flux_download_timeout_seconds,
    )

    logger.info("VTON generate 완료: %s (%d bytes)", dest, dest.stat().st_size)
    return dest


async def recognize_garment(
    garment_image_path: Path,
) -> dict[str, Any]:
    """VTON /recognize 동기 엔드포인트로 의류를 자동 인식한다.

    Returns:
        인식 결과 dict (category_id, nickname, attributes 등).

    Raises:
        RuntimeError: 서비스 미설정 또는 호출 실패.
    """
    from app.services.colab_api import call_sync_endpoint

    settings = get_settings()
    if not settings.vton_flux_api_url:
        raise RuntimeError("VTON FLUX API URL이 설정되지 않았습니다.")

    image_bytes = garment_image_path.read_bytes()
    files = {"garment_image": (garment_image_path.name, image_bytes, "image/jpeg")}

    logger.info("VTON recognize 요청: %s", garment_image_path.name)

    result = await call_sync_endpoint(
        settings.vton_flux_api_url,
        settings.vton_flux_api_key,
        "/recognize",
        files=files,
        timeout_seconds=settings.vton_flux_analyze_timeout_seconds,
    )

    logger.info("VTON recognize 완료: category=%s", result.get("category_name"))
    return result
