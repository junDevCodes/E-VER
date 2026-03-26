"""의류 도메인 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import validate_non_blank


class AssetStatus(str, Enum):
    """의류 3D 에셋 상태를 나타낸다.

    DB CHECK: 9종 (uploaded ~ ready)
    상위 그룹: pending={uploaded}, processing={trellis_*,rigging_pending,rigging_in_progress},
              ready={ready}, failed={rigging_failed,rigging_fallback}
    """

    UPLOADED = "uploaded"
    TRELLIS_PENDING = "trellis_pending"
    TRELLIS_COMPLETE = "trellis_complete"
    RIGGING_PENDING = "rigging_pending"
    RIGGING_IN_PROGRESS = "rigging_in_progress"
    RIGGING_COMPLETE = "rigging_complete"
    RIGGING_FAILED = "rigging_failed"
    RIGGING_FALLBACK = "rigging_fallback"
    READY = "ready"


class PipelineMode(str, Enum):
    """의류 3D 생성 파이프라인 모드를 나타낸다.

    legacy_split: 기존 경로 (flux tpose + Trellis 의류 + Blender 리깅)
    fullbody_uppermask: 새 경로 (Trellis 전신 + UniRig + AI 마스킹)
    """

    LEGACY_SPLIT = "legacy_split"
    FULLBODY_UPPERMASK = "fullbody_uppermask"


# 레거시 별칭 — 기존 코드 호환용 (점진적 제거 예정)
PipelineStage = AssetStatus


ALLOWED_CATEGORIES = frozenset({"top", "bottom", "dress", "outer", "accessory"})
ALLOWED_OCCLUSION_HINTS = frozenset(
    {"none", "upper_body", "hooded_outer", "headwear", "accessory"}
)


class OcclusionHint(str, Enum):
    """의류 전경 복원 힌트를 나타낸다."""

    NONE = "none"
    UPPER_BODY = "upper_body"
    HOODED_OUTER = "hooded_outer"
    HEADWEAR = "headwear"
    ACCESSORY = "accessory"


class GarmentCreate(BaseModel):
    """의류 생성 입력 모델이다.

    JSON 기반 생성 요청에서 사용한다.
    vendor는 brand_id를 생략하거나 자기 브랜드만 지정 가능하다.
    manager/admin은 brand_id 필수이다.
    """

    name: str = Field(..., max_length=200)
    category: str = Field(...)
    occlusion_hint: str | None = Field(default=None)
    description: str | None = Field(default=None, max_length=2000)
    material: str | None = Field(default=None, max_length=100)
    price: Decimal | None = Field(default=None, ge=0)
    brand_id: uuid.UUID | None = Field(default=None)
    external_url: str | None = Field(default=None, max_length=500)
    thumbnail_url: str | None = Field(default=None, max_length=500)
    model_url: str | None = Field(default=None, max_length=500)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """의류 이름이 공백만으로 구성되지 않았는지 검증한다."""
        return validate_non_blank(value, "의류 이름")

    @field_validator("category")
    @classmethod
    def validate_category(cls, value: str) -> str:
        """카테고리가 허용된 값인지 검증한다."""
        if value not in ALLOWED_CATEGORIES:
            raise ValueError(
                f"카테고리는 {', '.join(sorted(ALLOWED_CATEGORIES))} 중 하나여야 합니다."
            )
        return value

    @field_validator("occlusion_hint")
    @classmethod
    def validate_occlusion_hint(cls, value: str | None) -> str | None:
        """전경 복원 힌트가 허용된 값인지 검증한다."""
        if value is None:
            return None

        if value not in ALLOWED_OCCLUSION_HINTS:
            raise ValueError(
                "전경 복원 힌트는 "
                f"{', '.join(sorted(ALLOWED_OCCLUSION_HINTS))} 중 하나여야 합니다."
            )
        return value


class GarmentUpdate(BaseModel):
    """의류 수정 입력 모델이다.

    모든 필드가 선택적이며, 전송된 필드만 갱신한다.
    brand_id와 asset_status는 수정 대상이 아니다.
    """

    name: str | None = Field(default=None, max_length=200)
    category: str | None = Field(default=None)
    occlusion_hint: str | None = Field(default=None)
    description: str | None = Field(default=None, max_length=2000)
    material: str | None = Field(default=None, max_length=100)
    price: Decimal | None = Field(default=None, ge=0)
    external_url: str | None = Field(default=None, max_length=500)
    thumbnail_url: str | None = Field(default=None, max_length=500)
    is_active: bool | None = Field(default=None)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        """의류 이름이 공백만으로 구성되지 않았는지 검증한다."""
        if value is None:
            return None
        return validate_non_blank(value, "의류 이름")

    @field_validator("category")
    @classmethod
    def validate_category(cls, value: str | None) -> str | None:
        """카테고리가 허용된 값인지 검증한다."""
        if value is None:
            return None
        if value not in ALLOWED_CATEGORIES:
            raise ValueError(
                f"카테고리는 {', '.join(sorted(ALLOWED_CATEGORIES))} 중 하나여야 합니다."
            )
        return value

    @field_validator("occlusion_hint")
    @classmethod
    def validate_occlusion_hint(cls, value: str | None) -> str | None:
        """전경 복원 힌트가 허용된 값인지 검증한다."""
        if value is None:
            return None
        if value not in ALLOWED_OCCLUSION_HINTS:
            raise ValueError(
                "전경 복원 힌트는 "
                f"{', '.join(sorted(ALLOWED_OCCLUSION_HINTS))} 중 하나여야 합니다."
            )
        return value


class GarmentResponse(BaseModel):
    """의류 응답 모델이다."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    brand_id: uuid.UUID
    name: str
    category: str
    occlusion_hint: OcclusionHint | None = None
    description: str | None = None
    material: str | None = None
    price: Decimal | None = None
    external_url: str | None = None
    thumbnail_url: str | None = None
    model_url: str | None = None
    asset_status: AssetStatus
    is_active: bool
    created_at: datetime
    updated_at: datetime


class BrandSummary(BaseModel):
    """의류 상세 응답에 포함되는 브랜드 요약 모델이다."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    logo_url: str | None = None
    website_url: str | None = None


SOURCE_IMAGE_TYPES = frozenset({
    "front", "back", "detail", "side_left", "side_right",
    "multi_angle", "flat_lay",
})
"""공개 API에서 업로드/수정/삭제 가능한 사용자 소스 이미지 타입."""

INTERNAL_IMAGE_TYPES = frozenset({
    "tpose_front", "tpose_back",
})
"""시스템이 자동 생성하는 내부 이미지 타입. 공개 API 입력에서 거부한다."""

ALLOWED_IMAGE_TYPES = SOURCE_IMAGE_TYPES | INTERNAL_IMAGE_TYPES
"""DB 허용값 전체 (source + internal). 도메인 모델 검증용."""


class GarmentImageUpdate(BaseModel):
    """의류 이미지 메타데이터 수정 입력 모델이다.

    sort_order와 is_primary만 수정할 수 있다.
    """

    sort_order: int | None = Field(default=None, ge=0)
    is_primary: bool | None = Field(default=None)


class GarmentImageResponse(BaseModel):
    """의류 이미지 응답 모델이다."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    image_url: str
    image_type: str
    sort_order: int
    is_primary: bool


ALLOWED_SIZES = frozenset({"XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL", "FREE"})
ALLOWED_FIT_TYPES = frozenset({"slim", "regular", "oversize"})


class GarmentVariantCreate(BaseModel):
    """의류 변형 생성 입력 모델이다.

    variant 필드(color, pattern, is_default, model_url)와
    garment_size 필드(size, fit_type, 실측 치수)를 함께 받는다.
    서버에서 garment_sizes를 upsert한 뒤 variant를 생성한다.
    """

    color: str = Field(..., min_length=1, max_length=50)
    pattern: str = Field(default="solid", min_length=1, max_length=50)
    is_default: bool = Field(default=False)
    model_url: str | None = Field(default=None, max_length=500)
    # garment_size 필드
    size: str = Field(..., min_length=1, max_length=10)
    fit_type: str = Field(default="regular", min_length=1, max_length=20)
    # 실측 치수 (선택)
    shoulder_width_cm: float | None = Field(default=None, ge=0)
    chest_cm: float | None = Field(default=None, ge=0)
    total_length_cm: float | None = Field(default=None, ge=0)
    waist_cm: float | None = Field(default=None, ge=0)
    hip_cm: float | None = Field(default=None, ge=0)
    sleeve_length_cm: float | None = Field(default=None, ge=0)
    inseam_cm: float | None = Field(default=None, ge=0)
    rise_cm: float | None = Field(default=None, ge=0)
    thigh_cm: float | None = Field(default=None, ge=0)
    hem_cm: float | None = Field(default=None, ge=0)

    @field_validator("color")
    @classmethod
    def validate_color(cls, value: str) -> str:
        """색상이 공백만으로 구성되지 않았는지 검증한다."""
        return validate_non_blank(value, "색상")

    @field_validator("size")
    @classmethod
    def validate_size(cls, value: str) -> str:
        """사이즈가 허용된 값인지 검증한다."""
        if value not in ALLOWED_SIZES:
            raise ValueError(
                f"사이즈는 {', '.join(sorted(ALLOWED_SIZES))} 중 하나여야 합니다."
            )
        return value

    @field_validator("fit_type")
    @classmethod
    def validate_fit_type(cls, value: str) -> str:
        """핏 타입이 허용된 값인지 검증한다."""
        if value not in ALLOWED_FIT_TYPES:
            raise ValueError(
                f"핏 타입은 {', '.join(sorted(ALLOWED_FIT_TYPES))} 중 하나여야 합니다."
            )
        return value


class GarmentVariantUpdate(BaseModel):
    """의류 변형 수정 입력 모델이다.

    모든 필드가 선택적이며, 전송된 필드만 갱신한다.
    size/fit_type 변경 시 garment_sizes를 upsert한다.
    """

    color: str | None = Field(default=None, min_length=1, max_length=50)
    pattern: str | None = Field(default=None, min_length=1, max_length=50)
    is_default: bool | None = Field(default=None)
    model_url: str | None = Field(default=None, max_length=500)
    # garment_size 필드 (변경 시 upsert)
    size: str | None = Field(default=None, min_length=1, max_length=10)
    fit_type: str | None = Field(default=None, min_length=1, max_length=20)
    # 실측 치수 (선택)
    shoulder_width_cm: float | None = Field(default=None, ge=0)
    chest_cm: float | None = Field(default=None, ge=0)
    total_length_cm: float | None = Field(default=None, ge=0)
    waist_cm: float | None = Field(default=None, ge=0)
    hip_cm: float | None = Field(default=None, ge=0)
    sleeve_length_cm: float | None = Field(default=None, ge=0)
    inseam_cm: float | None = Field(default=None, ge=0)
    rise_cm: float | None = Field(default=None, ge=0)
    thigh_cm: float | None = Field(default=None, ge=0)
    hem_cm: float | None = Field(default=None, ge=0)

    @field_validator("color")
    @classmethod
    def validate_color(cls, value: str | None) -> str | None:
        """색상이 공백만으로 구성되지 않았는지 검증한다."""
        if value is None:
            return None
        return validate_non_blank(value, "색상")

    @field_validator("size")
    @classmethod
    def validate_size(cls, value: str | None) -> str | None:
        """사이즈가 허용된 값인지 검증한다."""
        if value is None:
            return None
        if value not in ALLOWED_SIZES:
            raise ValueError(
                f"사이즈는 {', '.join(sorted(ALLOWED_SIZES))} 중 하나여야 합니다."
            )
        return value

    @field_validator("fit_type")
    @classmethod
    def validate_fit_type(cls, value: str | None) -> str | None:
        """핏 타입이 허용된 값인지 검증한다."""
        if value is None:
            return None
        if value not in ALLOWED_FIT_TYPES:
            raise ValueError(
                f"핏 타입은 {', '.join(sorted(ALLOWED_FIT_TYPES))} 중 하나여야 합니다."
            )
        return value


class GarmentVariantResponse(BaseModel):
    """의류 변형 응답 모델이다.

    variant + garment_size 정보를 평탄화하여 반환한다.
    """

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    color: str | None = None
    pattern: str | None = None
    is_default: bool
    model_url: str | None = None
    # garment_size에서 가져온 필드
    size: str | None = None
    fit_type: str | None = None
    shoulder_width_cm: float | None = None
    chest_cm: float | None = None
    total_length_cm: float | None = None
    waist_cm: float | None = None
    hip_cm: float | None = None
    sleeve_length_cm: float | None = None
    inseam_cm: float | None = None
    rise_cm: float | None = None
    thigh_cm: float | None = None
    hem_cm: float | None = None


class FabricPhysicsResponse(BaseModel):
    """직물 물리 파라미터 응답 모델이다.

    material 텍스트를 파싱하여 산출된 시뮬레이션 파라미터를 반환한다.
    프론트엔드의 Spring 보정 및 XPBD 물리 시뮬레이션에서 사용한다.
    """

    fabric_key: str
    fabric_label: str
    density_kg_m2: float
    stretch_stiffness: float
    bend_stiffness: float
    shear_stiffness: float
    damping: float
    friction: float
    spring_stiffness: float
    spring_damping: float
    distance_compliance: float
    bending_compliance: float


class GarmentDetailResponse(GarmentResponse):
    """의류 상세 응답 모델이다.

    기본 GarmentResponse에 brand, images, sizes, variants, fabric_physics를 추가한다.
    """

    brand: BrandSummary | None = None
    images: list[GarmentImageResponse] = []
    sizes: list["GarmentSizeResponse"] = []
    variants: list[GarmentVariantResponse] = []
    fabric_physics: FabricPhysicsResponse | None = None


class GarmentUploadAcceptedResponse(BaseModel):
    """의류 업로드 접수 응답 모델이다."""

    id: uuid.UUID
    asset_status: AssetStatus


class AssetUploadResponse(BaseModel):
    """에셋 업로드 응답 모델이다."""

    asset_url: str
    asset_id: uuid.UUID
    uploaded_at: datetime


class GarmentListResponse(BaseModel):
    """의류 목록 응답 모델이다."""

    items: list[GarmentResponse]
    total: int
    page: int = 1
    size: int = 20


# ── 의류 사이즈 스키마 ──────────────────────────────────────────────


class GarmentSizeCreate(BaseModel):
    """의류 사이즈 생성 입력 모델이다.

    업체가 사이즈 차트를 직접 입력할 때 사용한다.
    """

    size: str = Field(..., min_length=1, max_length=10)
    fit_type: str = Field(default="regular", min_length=1, max_length=20)
    shoulder_width_cm: float | None = Field(default=None, ge=0)
    chest_cm: float | None = Field(default=None, ge=0)
    total_length_cm: float | None = Field(default=None, ge=0)
    waist_cm: float | None = Field(default=None, ge=0)
    hip_cm: float | None = Field(default=None, ge=0)
    sleeve_length_cm: float | None = Field(default=None, ge=0)
    inseam_cm: float | None = Field(default=None, ge=0)
    rise_cm: float | None = Field(default=None, ge=0)
    thigh_cm: float | None = Field(default=None, ge=0)
    hem_cm: float | None = Field(default=None, ge=0)

    @field_validator("size")
    @classmethod
    def validate_size(cls, value: str) -> str:
        """사이즈가 허용된 값인지 검증한다."""
        if value not in ALLOWED_SIZES:
            raise ValueError(
                f"사이즈는 {', '.join(sorted(ALLOWED_SIZES))} 중 하나여야 합니다."
            )
        return value

    @field_validator("fit_type")
    @classmethod
    def validate_fit_type(cls, value: str) -> str:
        """핏 타입이 허용된 값인지 검증한다."""
        if value not in ALLOWED_FIT_TYPES:
            raise ValueError(
                f"핏 타입은 {', '.join(sorted(ALLOWED_FIT_TYPES))} 중 하나여야 합니다."
            )
        return value


class GarmentSizeUpdate(BaseModel):
    """의류 사이즈 수정 입력 모델이다.

    모든 필드가 선택적이며, 전송된 필드만 갱신한다.
    """

    size: str | None = Field(default=None, min_length=1, max_length=10)
    fit_type: str | None = Field(default=None, min_length=1, max_length=20)
    shoulder_width_cm: float | None = Field(default=None, ge=0)
    chest_cm: float | None = Field(default=None, ge=0)
    total_length_cm: float | None = Field(default=None, ge=0)
    waist_cm: float | None = Field(default=None, ge=0)
    hip_cm: float | None = Field(default=None, ge=0)
    sleeve_length_cm: float | None = Field(default=None, ge=0)
    inseam_cm: float | None = Field(default=None, ge=0)
    rise_cm: float | None = Field(default=None, ge=0)
    thigh_cm: float | None = Field(default=None, ge=0)
    hem_cm: float | None = Field(default=None, ge=0)

    @field_validator("size")
    @classmethod
    def validate_size(cls, value: str | None) -> str | None:
        """사이즈가 허용된 값인지 검증한다."""
        if value is None:
            return None
        if value not in ALLOWED_SIZES:
            raise ValueError(
                f"사이즈는 {', '.join(sorted(ALLOWED_SIZES))} 중 하나여야 합니다."
            )
        return value

    @field_validator("fit_type")
    @classmethod
    def validate_fit_type(cls, value: str | None) -> str | None:
        """핏 타입이 허용된 값인지 검증한다."""
        if value is None:
            return None
        if value not in ALLOWED_FIT_TYPES:
            raise ValueError(
                f"핏 타입은 {', '.join(sorted(ALLOWED_FIT_TYPES))} 중 하나여야 합니다."
            )
        return value


class GarmentSizeBulkCreate(BaseModel):
    """의류 사이즈 일괄 생성/갱신 입력 모델이다.

    여러 사이즈의 실측 정보를 한 번에 입력할 때 사용한다.
    (garment_id, size, fit_type) 기준으로 upsert된다.
    """

    sizes: list[GarmentSizeCreate] = Field(..., min_length=1, max_length=20)


class GarmentSizeResponse(BaseModel):
    """의류 사이즈 응답 모델이다."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    garment_id: uuid.UUID
    size: str
    fit_type: str
    shoulder_width_cm: float | None = None
    chest_cm: float | None = None
    total_length_cm: float | None = None
    waist_cm: float | None = None
    hip_cm: float | None = None
    sleeve_length_cm: float | None = None
    inseam_cm: float | None = None
    rise_cm: float | None = None
    thigh_cm: float | None = None
    hem_cm: float | None = None
    created_at: datetime
    updated_at: datetime
