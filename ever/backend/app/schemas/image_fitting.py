"""2D 이미지 피팅 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


# ── 요청 스키마 ──


class ImageFitCreateRequest(BaseModel):
    """2D 이미지 피팅 세션 생성 요청."""

    garment_id: uuid.UUID
    height_cm: float = Field(..., gt=0, le=250)
    weight_kg: float = Field(..., gt=0, le=300)
    gender: str = Field(..., pattern="^(male|female)$")
    operation: str = Field("replace", pattern="^(replace|layer_outside|add_base)$")


class ImageFitGenerateRequest(BaseModel):
    """이미지 생성 요청."""

    width: int = Field(768, ge=256, le=2048)
    height: int = Field(1024, ge=256, le=2048)


# ── 응답 스키마 ──


class FitPartResult(BaseModel):
    """부위별 핏 분석 결과."""

    part: str
    garment_dim: float
    body_dim: float
    ease: float
    fit_label: str
    wearable: bool = True


class LengthPartResult(BaseModel):
    """부위별 길이 분석 결과."""

    part: str
    garment_dim: float
    body_dim: float
    ease: float
    fit_label: str


class SizeFitResult(BaseModel):
    """사이즈별 핏 분석 결과."""

    wearable: bool
    score: float | None = None
    fit_parts: list[FitPartResult] = []
    length_parts: list[LengthPartResult] = []
    warnings: list[str] = []


class Gate1Result(BaseModel):
    """전신 검증 결과."""

    passed: bool
    pose_type: str | None = None
    warnings: list[str] = []


class AnalyzeResponse(BaseModel):
    """핏 분석 전체 응답."""

    gate1: Gate1Result
    body_measurements: dict[str, Any] = {}
    body_confidence: str | None = None
    outfit_state: dict[str, Any] = {}
    detected_items: list[dict[str, Any]] = []
    fit_results: dict[str, SizeFitResult] = {}
    recommended_size: str | None = None
    recommended_score: float | None = None
    prompt: str | None = None
    error: str | None = None


class ImageFitSessionResponse(BaseModel):
    """이미지 피팅 세션 응답."""

    id: uuid.UUID
    garment_id: uuid.UUID
    status: str
    height_cm: float
    weight_kg: float
    gender: str
    operation: str
    recommended_size: str | None = None
    recommended_score: float | None = None
    prompt: str | None = None
    generated_image_url: str | None = None
    colab_task_id: str | None = None
    error_message: str | None = None
    duration_seconds: int | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class GenerateTaskResponse(BaseModel):
    """이미지 생성 태스크 상태."""

    task_id: str
    status: str
    created_at: float | None = None
    completed_at: float | None = None
    image_url: str | None = None
    error: str | None = None


# ── VLM 의류 인식 ──


class CategoryScore(BaseModel):
    """카테고리 예측 점수."""

    id: int
    name: str
    score: float


class NicknameScore(BaseModel):
    """닉네임 예측 점수."""

    name: str
    score: float


class RecognizeResponse(BaseModel):
    """의류 이미지 자동 인식 응답."""

    passed: bool
    category_id: int
    category_name: str
    category_confidence: float
    nickname: str
    nickname_confidence: float
    attributes: dict[str, str] = {}
    top3_categories: list[CategoryScore] = []
    top3_nicknames: list[NicknameScore] = []
    warnings: list[str] = []
