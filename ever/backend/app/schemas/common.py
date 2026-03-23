"""공통 응답 스키마와 재사용 가능한 Pydantic 검증 유틸리티를 정의한다."""

from __future__ import annotations

import re
from datetime import datetime
from typing import TypeVar

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """헬스 체크 응답 모델이다."""

    status: str
    version: str
    timestamp: datetime


# ── 공유 검증 유틸리티 ──────────────────────────────────────────────


ModelT = TypeVar("ModelT", bound=BaseModel)


def validate_non_blank(value: str, field_label: str = "값") -> str:
    """문자열이 공백만으로 구성되지 않았는지 검증하고, strip된 결과를 반환한다."""
    normalized = value.strip()
    if not normalized:
        raise ValueError(f"{field_label}은(는) 공백일 수 없습니다.")
    return normalized


def validate_email_format(value: str) -> str:
    """이메일 형식을 간단히 검증하고 정규화(strip + lowercase)한다."""
    normalized = value.strip().lower()
    if not normalized or "@" not in normalized:
        raise ValueError("올바른 이메일 주소를 입력해야 합니다.")
    return normalized


def validate_password_policy(value: str) -> str:
    """비밀번호 정책(8자 이상, 영문/숫자/특수문자 포함)을 검증한다."""
    if len(value) < 8:
        raise ValueError("비밀번호는 8자 이상이어야 합니다.")
    if not re.search(r"[A-Za-z]", value):
        raise ValueError("비밀번호에는 영문자가 포함되어야 합니다.")
    if not re.search(r"\d", value):
        raise ValueError("비밀번호에는 숫자가 포함되어야 합니다.")
    if not re.search(r"[^A-Za-z0-9]", value):
        raise ValueError("비밀번호에는 특수문자가 포함되어야 합니다.")
    return value


def validate_optional_email_format(value: str | None) -> str | None:
    """선택적 이메일 필드를 검증한다. None이면 그대로 반환한다."""
    if value is None:
        return None
    return validate_email_format(value)


def validate_explicit_non_nullable(
    model: ModelT,
    field_labels: dict[str, str],
) -> ModelT:
    """부분 수정 모델에서 명시적으로 전달된 null 값을 거부한다."""
    for field_name, field_label in field_labels.items():
        if field_name in model.model_fields_set and getattr(model, field_name) is None:
            raise ValueError(f"{field_label}은(는) null일 수 없습니다.")
    return model
