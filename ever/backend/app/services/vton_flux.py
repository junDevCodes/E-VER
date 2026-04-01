"""VTON FLUX 가상 시착 서비스 클라이언트를 제공한다.

Colab Gradio share tunnel endpoint로 사용자 사진 + 의류 데이터를 보내
착장 전신 이미지(JPEG)를 받아온다.

환경변수:
    VTON_FLUX_API_URL       Gradio share URL (e.g. https://xxx.gradio.live)
    VTON_FLUX_API_KEY       Gradio auth password
    VTON_FLUX_AUTH_USER     Gradio auth username (기본 "ever")
"""

from __future__ import annotations

import asyncio
import logging
import shutil
from pathlib import Path
from typing import Any

from gradio_client import Client, handle_file

from app.core.config import get_settings

logger = logging.getLogger(__name__)

RUNTIME_READY = "ready"
RUNTIME_DISABLED = "disabled"

# ── Cached Gradio client ──
_client: Client | None = None
_client_url: str = ""


def _get_client() -> Client:
    """Gradio Client 인스턴스를 반환한다 (URL 변경 시 재생성)."""
    global _client, _client_url
    settings = get_settings()
    url = settings.vton_flux_api_url.rstrip("/")
    if _client is None or _client_url != url:
        _client = Client(
            url,
            auth=(settings.vton_flux_auth_user, settings.vton_flux_api_key),
        )
        _client_url = url
        logger.info("Gradio client 생성: %s", url)
    return _client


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
    """VTON /analyze: 체형 분석, 핏 평가, 프롬프트 생성.

    Returns:
        analyze 응답 dict (recommended_size, prompts, fit_results 등).

    Raises:
        RuntimeError: 서비스 미설정 또는 호출 실패.
    """
    settings = get_settings()
    if not settings.vton_flux_api_url:
        raise RuntimeError("VTON FLUX API URL이 설정되지 않았습니다.")

    client = _get_client()
    logger.info(
        "VTON analyze 요청: %s (%.0fcm, %.0fkg, %s)",
        person_image_path.name, height_cm, weight_kg, gender,
    )

    try:
        result = await asyncio.to_thread(
            client.predict,
            person_image=handle_file(str(person_image_path)),
            height_cm=height_cm,
            weight_kg=weight_kg,
            gender=gender,
            garment_json=garment_json,
            operation=operation,
            api_name="/analyze",
        )
    except Exception as exc:
        raise RuntimeError(f"VTON analyze 실패: {exc}") from exc

    logger.info("VTON analyze 완료: recommended_size=%s", result.get("recommended_size") if isinstance(result, dict) else "?")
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
    """VTON /generate: 착장 이미지 생성 (동기 — Gradio 큐가 대기 처리).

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
        RuntimeError: 서비스 미설정 또는 생성 실패.
    """
    settings = get_settings()
    if not settings.vton_flux_api_url:
        raise RuntimeError("VTON FLUX API URL이 설정되지 않았습니다.")

    client = _get_client()
    logger.info("VTON generate 요청: %s (%dx%d)", person_image_path.name, width, height)

    garment_file = (
        handle_file(str(garment_image_path))
        if garment_image_path and garment_image_path.exists()
        else None
    )

    try:
        result_path = await asyncio.to_thread(
            client.predict,
            person_image=handle_file(str(person_image_path)),
            garment_image=garment_file,
            prompt=prompt,
            width=width,
            height=height,
            api_name="/generate",
        )
    except Exception as exc:
        raise RuntimeError(f"VTON generate 실패: {exc}") from exc

    # gradio_client가 다운로드한 임시 파일을 output 경로로 복사
    output_image_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(result_path, output_image_path)

    logger.info("VTON generate 완료: %s (%d bytes)", output_image_path, output_image_path.stat().st_size)
    return output_image_path


async def recognize_garment(
    garment_image_path: Path,
) -> dict[str, Any]:
    """VTON /recognize: 의류 자동 인식.

    Returns:
        인식 결과 dict (category_id, nickname, attributes 등).

    Raises:
        RuntimeError: 서비스 미설정 또는 호출 실패.
    """
    settings = get_settings()
    if not settings.vton_flux_api_url:
        raise RuntimeError("VTON FLUX API URL이 설정되지 않았습니다.")

    client = _get_client()
    logger.info("VTON recognize 요청: %s", garment_image_path.name)

    try:
        result = await asyncio.to_thread(
            client.predict,
            garment_image=handle_file(str(garment_image_path)),
            api_name="/recognize",
        )
    except Exception as exc:
        raise RuntimeError(f"VTON recognize 실패: {exc}") from exc

    logger.info("VTON recognize 완료: category=%s", result.get("category_name") if isinstance(result, dict) else "?")
    return result
