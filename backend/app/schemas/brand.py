"""브랜드 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.common import (
    validate_explicit_non_nullable,
    validate_non_blank,
    validate_optional_email_format,
)


class BrandCreate(BaseModel):
    """브랜드 생성 요청 모델이다."""

    name: str = Field(..., min_length=1, max_length=200, description="브랜드명")
    logo_url: str | None = Field(None, max_length=500, description="로고 이미지 URL")
    website_url: str | None = Field(None, max_length=500, description="웹사이트 URL")
    contact_email: str | None = Field(None, max_length=255, description="담당자 이메일")

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """브랜드명이 공백만으로 구성되지 않았는지 검증한다."""
        return validate_non_blank(value, "브랜드명")

    @field_validator("contact_email")
    @classmethod
    def validate_contact_email(cls, value: str | None) -> str | None:
        """담당자 이메일 형식을 간단히 검증한다."""
        return validate_optional_email_format(value)


class BrandUpdate(BaseModel):
    """브랜드 수정 요청 모델이다. 전달된 필드만 업데이트한다."""

    name: str | None = Field(None, min_length=1, max_length=200)
    logo_url: str | None = Field(None, max_length=500)
    website_url: str | None = Field(None, max_length=500)
    contact_email: str | None = Field(None, max_length=255)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        """브랜드명이 공백만으로 구성되지 않았는지 검증한다."""
        if value is None:
            return None
        return validate_non_blank(value, "브랜드명")

    @field_validator("contact_email")
    @classmethod
    def validate_contact_email(cls, value: str | None) -> str | None:
        """담당자 이메일 형식을 간단히 검증한다."""
        return validate_optional_email_format(value)

    @model_validator(mode="after")
    def validate_non_nullable_fields(self) -> BrandUpdate:
        """명시적으로 전달된 null 값을 거부한다."""
        return validate_explicit_non_nullable(
            self,
            {
                "name": "브랜드명",
                "is_active": "활성 상태",
            },
        )


class BrandResponse(BaseModel):
    """브랜드 응답 모델이다."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    logo_url: str | None = None
    website_url: str | None = None
    contact_email: str | None = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class BrandListResponse(BaseModel):
    """브랜드 목록 페이지네이션 응답 모델이다."""

    items: list[BrandResponse]
    total: int
    page: int
    per_page: int
