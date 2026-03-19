"""인증 도메인 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import UserRole
from app.schemas.common import (
    validate_email_format,
    validate_explicit_non_nullable,
    validate_non_blank,
)


class UserRegisterRequest(BaseModel):
    """회원가입 요청 모델이다."""

    email: str = Field(..., max_length=255)
    password: str = Field(..., min_length=8, max_length=128)
    nickname: str = Field(..., min_length=1, max_length=100)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        """이메일 형식을 간단히 검증하고 정규화한다."""
        return validate_email_format(value)

    @field_validator("nickname")
    @classmethod
    def validate_nickname(cls, value: str) -> str:
        """닉네임이 공백만으로 구성되지 않았는지 검증한다."""
        return validate_non_blank(value, "닉네임")


class UserResponse(BaseModel):
    """사용자 응답 모델이다.

    API 명세: id, email, name, role, brand_id, created_at.
    nickname은 name의 별칭으로 호환성 유지.
    """

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    name: str
    nickname: str
    role: UserRole
    is_active: bool
    brand_id: uuid.UUID | None = None
    created_at: datetime
    last_login_at: datetime | None = None


class UserCreateRequest(BaseModel):
    """관리자용 사용자 생성 요청 모델이다."""

    email: str = Field(..., max_length=255)
    password: str = Field(..., min_length=8, max_length=128)
    name: str = Field(..., min_length=1, max_length=100)
    role: UserRole = Field(default=UserRole.USER)
    brand_id: uuid.UUID | None = None
    is_active: bool = True

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        """이메일 형식을 간단히 검증하고 정규화한다."""
        return validate_email_format(value)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """이름이 공백만으로 구성되지 않았는지 검증한다."""
        return validate_non_blank(value, "이름")

    @model_validator(mode="after")
    def validate_vendor_brand(self) -> UserCreateRequest:
        """vendor 역할인 경우 brand_id가 필수인지 검증한다."""
        if self.role == UserRole.VENDOR and self.brand_id is None:
            raise ValueError("vendor 역할에는 brand_id가 필수입니다.")
        if self.role != UserRole.VENDOR and self.brand_id is not None:
            raise ValueError("vendor가 아닌 역할에는 brand_id를 지정할 수 없습니다.")
        return self


class UserUpdateRequest(BaseModel):
    """관리자용 사용자 수정 요청 모델이다.

    전달된 필드만 업데이트한다 (partial update).
    """

    name: str | None = Field(None, min_length=1, max_length=100)
    role: UserRole | None = None
    brand_id: uuid.UUID | None = None
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        """이름이 공백만으로 구성되지 않았는지 검증한다."""
        if value is None:
            return None
        return validate_non_blank(value, "이름")

    @model_validator(mode="after")
    def validate_non_nullable_fields(self) -> UserUpdateRequest:
        """명시적으로 전달된 null 값을 거부한다."""
        return validate_explicit_non_nullable(
            self,
            {
                "name": "이름",
                "role": "역할",
                "is_active": "활성 상태",
            },
        )


class UserListResponse(BaseModel):
    """사용자 목록 페이지네이션 응답 모델이다."""

    items: list[UserResponse]
    total: int
    page: int
    per_page: int


class TokenResponse(BaseModel):
    """로그인 토큰 응답 모델이다."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshTokenRequest(BaseModel):
    """토큰 갱신 요청 모델이다."""

    refresh_token: str = Field(..., min_length=1)
