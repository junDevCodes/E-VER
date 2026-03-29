"""인증 도메인 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import UserRole
from app.schemas.brand import BrandResponse
from app.schemas.common import (
    validate_email_format,
    validate_explicit_non_nullable,
    validate_non_blank,
    validate_password_policy,
)


class UserRegisterRequest(BaseModel):
    """회원가입 요청 모델이다."""

    email: str = Field(..., max_length=255)
    password: str = Field(..., min_length=8, max_length=128)
    name: str = Field(
        ...,
        min_length=1,
        max_length=100,
        validation_alias=AliasChoices("name", "nickname"),
    )

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        """이메일 형식을 간단히 검증하고 정규화한다."""
        return validate_email_format(value)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        """비밀번호 정책을 검증한다."""
        return validate_password_policy(value)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """이름이 공백만으로 구성되지 않았는지 검증한다."""
        return validate_non_blank(value, "이름")


class LoginRequest(BaseModel):
    """이메일 로그인 요청 모델이다."""

    email: str = Field(..., max_length=255)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        """이메일 형식을 검증한다."""
        return validate_email_format(value)


class ResendVerificationEmailRequest(BaseModel):
    """이메일 인증 메일 재전송 요청 모델이다."""

    email: str = Field(..., max_length=255)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        """이메일 형식을 검증한다."""
        return validate_email_format(value)


class EmailVerificationResponse(BaseModel):
    """이메일 인증 완료 응답 모델이다."""

    verified: bool = True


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
    email_verified: bool
    brand_id: uuid.UUID | None = None
    created_at: datetime
    last_login_at: datetime | None = None


class UserRegistrationResponse(UserResponse):
    """회원가입 응답 모델이다."""

    email_verification_required: bool = True
    # E2E 전용: 이메일 인증 토큰 (E2E_EXPOSE_VERIFY_TOKEN=true 시에만 채워짐)
    e2e_verify_token: str | None = None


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

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        """비밀번호 정책을 검증한다."""
        return validate_password_policy(value)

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


class VendorOnboardingRequest(BaseModel):
    """일반 사용자의 업체 권한 전환 요청 모델이다."""

    brand_name: str = Field(..., min_length=1, max_length=200)

    @field_validator("brand_name")
    @classmethod
    def validate_brand_name(cls, value: str) -> str:
        """업체명이 공백만으로 구성되지 않았는지 검증한다."""
        return validate_non_blank(value, "업체명")


class VendorOnboardingResponse(BaseModel):
    """업체 권한 전환 완료 응답 모델이다."""

    user: UserResponse
    brand: BrandResponse


class TokenResponse(BaseModel):
    """로그인 토큰 응답 모델이다."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class GoogleAuthorizationResponse(BaseModel):
    """Google OAuth 시작 응답 모델이다."""

    authorization_url: str
    state: str
    expires_in: int


class GoogleLoginRequest(BaseModel):
    """Google OAuth 콜백 코드 교환 요청 모델이다."""

    code: str = Field(..., min_length=1)
    state: str = Field(..., min_length=1)
    redirect_uri: str = Field(..., min_length=1, max_length=2048)


class EmptyResponse(BaseModel):
    """본문 없는 성공 응답 대체 모델이다."""
