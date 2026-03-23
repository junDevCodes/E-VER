"""바디 프리셋 API 엔드포인트를 제공한다."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_admin
from app.core.exceptions import NotFoundError
from app.database import get_db
from app.models.user import User
from app.services import body_preset as preset_service

router = APIRouter(prefix="/api/v1/body-presets", tags=["body-presets"])


# ── 응답 모델 ───────────────────────────────────────────────────
class BodyPresetResponse(BaseModel):
    """바디 프리셋 응답 모델이다."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    preset_id: str
    base_gender: str
    size_band: str
    upper_body_silhouette: str
    torso_or_pelvis_profile: str
    model_url: str | None = None
    height_cm: float | None = None
    chest_cm: float | None = None
    waist_cm: float | None = None
    hip_cm: float | None = None
    shoulder_width_cm: float | None = None
    arm_length_cm: float | None = None
    inseam_cm: float | None = None
    torso_length_cm: float | None = None
    neck_to_hip_cm: float | None = None


class PresetGenerationStatus(BaseModel):
    """프리셋 GLB 생성 상태 응답 모델이다."""

    status: str
    message: str
    total: int = 0
    generated: int = 0
    missing: list[str] = []


class PresetMatchRequest(BaseModel):
    """프리셋 매칭 요청 모델이다."""

    gender: str = Field(..., description="성별 (male/female)")
    height_cm: float | None = Field(default=None, ge=100, le=250)
    chest_cm: float | None = Field(default=None, ge=50, le=200)
    waist_cm: float | None = Field(default=None, ge=40, le=200)
    hip_cm: float | None = Field(default=None, ge=50, le=200)
    shoulder_width_cm: float | None = Field(default=None, ge=25, le=70)


class PresetGenerateRequest(BaseModel):
    """프리셋 생성 요청 모델이다."""

    force: bool = Field(default=False, description="기존 파일 덮어쓰기")
    fallback_only: bool = Field(
        default=False,
        description="MHR 없이 캡슐 폴백만 생성",
    )
    use_cpu: bool = Field(default=False, description="GPU 대신 CPU 사용")


class PresetGenerateResponse(BaseModel):
    """프리셋 생성 결과 응답 모델이다."""

    status: str
    message: str
    output: str | None = None


# ── 엔드포인트 ──────────────────────────────────────────────────
@router.get("/", response_model=list[BodyPresetResponse])
async def list_body_presets(
    db: Annotated[AsyncSession, Depends(get_db)],
    gender: Annotated[str | None, Query(description="성별 필터")] = None,
) -> list[BodyPresetResponse]:
    """바디 프리셋 목록을 반환한다.

    인증 없이 공개적으로 조회할 수 있다.
    """
    presets = await preset_service.list_presets(db, gender=gender)
    return [BodyPresetResponse.model_validate(p) for p in presets]


@router.get("/status", response_model=PresetGenerationStatus)
async def get_generation_status() -> PresetGenerationStatus:
    """바디 프리셋 GLB 생성 상태를 확인한다."""
    status = preset_service.check_presets_generated()
    return PresetGenerationStatus(**status)


@router.post("/match", response_model=BodyPresetResponse)
async def match_body_preset(
    body: PresetMatchRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BodyPresetResponse:
    """측정값에 가장 가까운 바디 프리셋을 반환한다.

    인증 없이 공개적으로 사용할 수 있다.
    """
    preset = await preset_service.find_best_match(
        db,
        gender=body.gender,
        height_cm=body.height_cm,
        chest_cm=body.chest_cm,
        waist_cm=body.waist_cm,
        hip_cm=body.hip_cm,
        shoulder_width_cm=body.shoulder_width_cm,
    )
    if preset is None:
        raise NotFoundError("해당 조건에 맞는 바디 프리셋을 찾을 수 없습니다.")
    return BodyPresetResponse.model_validate(preset)


@router.post("/generate", response_model=PresetGenerateResponse)
async def generate_body_presets(
    _: Annotated[User, Depends(require_admin)],
    body: PresetGenerateRequest | None = None,
) -> PresetGenerateResponse:
    """MHR 바디 프리셋 GLB를 생성한다 (관리자 전용).

    NVIDIA GPU가 필요하며, 없으면 캡슐 폴백 메쉬를 생성한다.
    """
    req = body or PresetGenerateRequest()
    result = await preset_service.trigger_preset_generation(
        force=req.force,
        fallback_only=req.fallback_only,
        use_cpu=req.use_cpu,
    )
    return PresetGenerateResponse(**result)


@router.post("/sync-urls")
async def sync_preset_urls(
    db: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[User, Depends(require_admin)],
) -> dict[str, int]:
    """생성된 GLB 기반으로 DB 프리셋의 model_url을 동기화한다 (관리자 전용)."""
    updated = await preset_service.update_preset_model_urls(db)
    await db.commit()
    return {"updated": updated}
