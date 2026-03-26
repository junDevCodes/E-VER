"""2D 이미지 피팅 서비스 — Colab GPU 서버 호출을 관리한다."""

from __future__ import annotations

import json
import logging
import uuid

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.garment import Garment
from app.models.garment_attribute import GarmentAttribute
from app.models.garment_size import GarmentSize
from app.models.image_fit_analysis import ImageFitAnalysis
from app.models.image_fitting_session import ImageFittingSession

logger = logging.getLogger(__name__)


class ColabGPUError(Exception):
    """Colab GPU 서버 통신 오류."""


def _colab_headers() -> dict[str, str]:
    settings = get_settings()
    return {
        "X-API-Key": settings.colab_gpu_api_key,
        "ngrok-skip-browser-warning": "true",
    }


def _colab_base_url() -> str:
    settings = get_settings()
    url = settings.colab_gpu_url.rstrip("/")
    if not url:
        raise ColabGPUError("COLAB_GPU_URL이 설정되지 않았습니다.")
    return url


# ── Colab 서버 호출 ──


async def check_colab_health() -> dict:
    """Colab GPU 서버 상태를 확인한다."""
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            resp = await client.get(f"{_colab_base_url()}/health")
            resp.raise_for_status()
            return resp.json()
    except httpx.ConnectError as e:
        raise ColabGPUError(f"GPU 서버 연결 실패: {e}") from e
    except httpx.TimeoutException as e:
        raise ColabGPUError(f"GPU 서버 타임아웃: {e}") from e


async def call_analyze(
    person_image: bytes,
    height_cm: float,
    weight_kg: float,
    gender: str,
    garment_data: dict,
    operation: str = "replace",
) -> dict:
    """Colab /analyze 엔드포인트를 호출한다."""
    settings = get_settings()
    try:
        async with httpx.AsyncClient(
            timeout=settings.colab_gpu_timeout_seconds,
        ) as client:
            resp = await client.post(
                f"{_colab_base_url()}/analyze",
                files={"person_image": ("photo.jpg", person_image, "image/jpeg")},
                data={
                    "height_cm": str(height_cm),
                    "weight_kg": str(weight_kg),
                    "gender": gender,
                    "garment_json": json.dumps(garment_data),
                    "operation": operation,
                },
                headers=_colab_headers(),
            )
            if resp.status_code == 422:
                return resp.json()
            resp.raise_for_status()
            return resp.json()
    except httpx.ConnectError as e:
        raise ColabGPUError(f"GPU 서버 연결 실패: {e}") from e
    except httpx.TimeoutException as e:
        raise ColabGPUError(f"GPU 서버 타임아웃 ({settings.colab_gpu_timeout_seconds}초): {e}") from e


async def call_generate(
    person_image: bytes,
    prompt: str,
    garment_image: bytes | None = None,
    width: int = 768,
    height: int = 1024,
) -> str:
    """Colab /generate 엔드포인트를 호출하고 task_id를 반환한다."""
    settings = get_settings()
    files = {"person_image": ("photo.jpg", person_image, "image/jpeg")}
    if garment_image:
        files["garment_image"] = ("garment.jpg", garment_image, "image/jpeg")

    try:
        async with httpx.AsyncClient(
            timeout=settings.colab_gpu_generate_timeout_seconds,
        ) as client:
            resp = await client.post(
                f"{_colab_base_url()}/generate",
                files=files,
                data={
                    "prompt": prompt,
                    "width": str(width),
                    "height": str(height),
                },
                headers=_colab_headers(),
            )
            resp.raise_for_status()
            return resp.json()["task_id"]
    except httpx.ConnectError as e:
        raise ColabGPUError(f"GPU 서버 연결 실패: {e}") from e
    except httpx.TimeoutException as e:
        raise ColabGPUError(f"GPU 서버 타임아웃: {e}") from e


async def poll_task(task_id: str) -> dict:
    """Colab /tasks/{id} 엔드포인트를 폴링한다."""
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(
                f"{_colab_base_url()}/tasks/{task_id}",
                headers=_colab_headers(),
            )
            resp.raise_for_status()
            return resp.json()
    except (httpx.ConnectError, httpx.TimeoutException) as e:
        raise ColabGPUError(f"GPU 서버 통신 오류: {e}") from e


async def call_recognize(garment_image: bytes) -> dict:
    """Colab /recognize 엔드포인트를 호출하여 의류 카테고리/속성을 자동 인식한다."""
    settings = get_settings()
    try:
        async with httpx.AsyncClient(
            timeout=settings.colab_gpu_timeout_seconds,
        ) as client:
            resp = await client.post(
                f"{_colab_base_url()}/recognize",
                files={"garment_image": ("garment.jpg", garment_image, "image/jpeg")},
                headers=_colab_headers(),
            )
            resp.raise_for_status()
            return resp.json()
    except httpx.ConnectError as e:
        raise ColabGPUError(f"GPU 서버 연결 실패: {e}") from e
    except httpx.TimeoutException as e:
        raise ColabGPUError(
            f"GPU 서버 타임아웃 ({settings.colab_gpu_timeout_seconds}초): {e}"
        ) from e


async def download_task_image(task_id: str) -> bytes:
    """Colab에서 생성된 이미지를 다운로드한다."""
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(
                f"{_colab_base_url()}/tasks/{task_id}/image",
                headers=_colab_headers(),
            )
            resp.raise_for_status()
            return resp.content
    except (httpx.ConnectError, httpx.TimeoutException) as e:
        raise ColabGPUError(f"이미지 다운로드 실패: {e}") from e


# ── DB 조회 헬퍼 ──


async def get_garment_with_sizes(
    db: AsyncSession, garment_id: uuid.UUID,
) -> tuple[Garment | None, list[GarmentSize], GarmentAttribute | None]:
    """의류 + 사이즈 + 속성 정보를 조회한다."""
    garment = await db.get(Garment, garment_id)
    if garment is None:
        return None, [], None

    sizes_result = await db.execute(
        select(GarmentSize).where(GarmentSize.garment_id == garment_id)
    )
    sizes = list(sizes_result.scalars().all())

    attr_result = await db.execute(
        select(GarmentAttribute).where(GarmentAttribute.garment_id == garment_id)
    )
    attr = attr_result.scalar_one_or_none()

    return garment, sizes, attr


def build_garment_data(
    garment: Garment,
    sizes: list[GarmentSize],
    attr: GarmentAttribute | None,
) -> dict:
    """Colab /analyze 요청용 garment_data dict를 구성한다."""
    cat_id = 1  # default: top, t-shirt
    nickname = ""
    attributes = {}

    if attr:
        cat_id = attr.fashionpedia_category_id
        nickname = attr.nickname or ""
        attributes = {
            k: getattr(attr, k)
            for k in ("neckline", "textile_pattern", "silhouette",
                      "primary_color", "opening_type", "waistline")
            if getattr(attr, k, None) is not None
        }

    sizes_dict = {}
    for s in sizes:
        meas = {}
        for field, key in [
            ("shoulder_width_cm", "shoulder"),
            ("chest_cm", "chest"),
            ("total_length_cm", "length"),
            ("waist_cm", "waist"),
            ("hip_cm", "hip"),
            ("sleeve_length_cm", "sleeve"),
            ("inseam_cm", "inseam"),
            ("rise_cm", "rise"),
        ]:
            val = getattr(s, field, None)
            if val is not None:
                meas[key] = float(val)
        sizes_dict[s.size] = meas

    return {
        "category_id": cat_id,
        "nickname": nickname,
        "attributes": attributes,
        "sizes": sizes_dict,
    }


# ── 세션/분석 결과 저장 ──


async def create_session(
    db: AsyncSession,
    *,
    user_id: uuid.UUID | None,
    garment_id: uuid.UUID,
    height_cm: float,
    weight_kg: float,
    gender: str,
    operation: str,
) -> ImageFittingSession:
    """이미지 피팅 세션을 생성한다."""
    session = ImageFittingSession(
        user_id=user_id,
        garment_id=garment_id,
        height_cm=height_cm,
        weight_kg=weight_kg,
        gender=gender,
        operation=operation,
        status="pending",
        measurement_method="silhouette_front",
    )
    db.add(session)
    await db.flush()
    return session


async def save_analysis_results(
    db: AsyncSession,
    session: ImageFittingSession,
    garment_id: uuid.UUID,
    sizes: list[GarmentSize],
    colab_result: dict,
) -> None:
    """Colab 분석 결과를 DB에 저장한다."""
    fit_results = colab_result.get("fit_results", {})
    size_map = {s.size: s for s in sizes}

    prompts = colab_result.get("prompts", {})

    for size_label, result in fit_results.items():
        gs = size_map.get(size_label)
        if gs is None:
            continue

        def _ease(parts: list, part_name: str) -> float | None:
            for p in parts:
                if p.get("part") == part_name:
                    return p.get("ease")
            return None

        def _label(parts: list, part_name: str) -> str | None:
            for p in parts:
                if p.get("part") == part_name:
                    return p.get("fit_label")
            return None

        fit_parts = result.get("fit_parts", [])
        length_parts = result.get("length_parts", [])
        unwearable = [p["part"] for p in fit_parts if not p.get("wearable", True)]

        analysis = ImageFitAnalysis(
            session_id=session.id,
            garment_id=garment_id,
            garment_size_id=gs.id,
            is_wearable=result.get("wearable", False),
            overall_fit_label=_label(fit_parts, "chest") or "unknown",
            shoulder_ease_cm=_ease(fit_parts, "shoulder"),
            chest_ease_cm=_ease(fit_parts, "chest"),
            waist_ease_cm=_ease(fit_parts, "waist"),
            hip_ease_cm=_ease(fit_parts, "hip"),
            thigh_ease_cm=_ease(fit_parts, "thigh"),
            shoulder_fit_label=_label(fit_parts, "shoulder"),
            chest_fit_label=_label(fit_parts, "chest"),
            waist_fit_label=_label(fit_parts, "waist"),
            hip_fit_label=_label(fit_parts, "hip"),
            sleeve_length_label=_label(length_parts, "sleeve"),
            garment_length_label=_label(length_parts, "length"),
            unwearable_reason=", ".join(unwearable) if unwearable else None,
            prompt=prompts.get(size_label),
        )
        db.add(analysis)

    # 세션 업데이트
    session.recommended_size = colab_result.get("recommended_size")
    session.recommended_score = colab_result.get("recommended_score")
    session.prompt = colab_result.get("prompt")
    session.accuracy_grade = colab_result.get("body_confidence")
    session.status = "analyzing"

    await db.flush()
