"""공통 에러 응답 스키마를 정의한다."""

from __future__ import annotations

from pydantic import BaseModel, Field


class FieldErrorResponse(BaseModel):
    """개별 필드 검증 에러 응답이다."""

    field: str = Field(..., description="에러가 발생한 필드명")
    reason: str = Field(..., description="에러 사유")


class ErrorResponse(BaseModel):
    """API 명세에 정의된 표준 에러 응답이다.

    모든 에러 응답은 이 형식을 따른다.
    trace_id와 fields는 선택 필드이다.
    """

    detail: str = Field(..., description="사람이 읽을 수 있는 에러 메시지")
    code: str = Field(..., description="머신 판독 가능한 에러 코드")
    trace_id: str | None = Field(default=None, description="요청 추적 ID")
    fields: list[FieldErrorResponse] | None = Field(
        default=None, description="필드별 검증 에러 목록"
    )
