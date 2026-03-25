"""도메인별 Pydantic 스키마를 re-export 한다."""

from app.schemas.auth import (
    TokenResponse,
    UserCreateRequest,
    UserListResponse,
    UserRegisterRequest,
    UserResponse,
    UserUpdateRequest,
    VendorOnboardingRequest,
    VendorOnboardingResponse,
)
from app.schemas.asset import AssetCategory, PublicAssetUploadResponse
from app.schemas.brand import (
    BrandCreate,
    BrandListResponse,
    BrandResponse,
    BrandUpdate,
)
from app.schemas.body_profile import (
    UserBodyProfileCreate,
    UserBodyProfileResponse,
    UserBodyProfileUpdate,
)
from app.schemas.common import HealthResponse
from app.schemas.error import ErrorResponse, FieldErrorResponse
from app.schemas.fitting_session import (
    FittingSessionCreate,
    FittingSessionListResponse,
    FittingSessionResponse,
    FittingSessionUpdate,
)
from app.schemas.generate_3d import (
    Generate3DAssetStatus,
    Generate3DRequest,
    Generate3DStatusResponse,
)
from app.schemas.garment import (
    AssetStatus,
    BrandSummary,
    FabricPhysicsResponse,
    GarmentCreate,
    GarmentDetailResponse,
    GarmentImageResponse,
    GarmentListResponse,
    GarmentResponse,
    GarmentUploadAcceptedResponse,
    GarmentVariantResponse,
    OcclusionHint,
    PipelineStage,
)
from app.schemas.measurement import MeasurementInput, MeasurementResult
from app.schemas.pipeline import PipelineStatus, RigRequest, RigResponse, TryOnConfig

__all__ = [
    "ErrorResponse",
    "FieldErrorResponse",
    "FittingSessionCreate",
    "FittingSessionListResponse",
    "FittingSessionResponse",
    "FittingSessionUpdate",
    "AssetCategory",
    "PublicAssetUploadResponse",
    "BrandCreate",
    "BrandListResponse",
    "BrandResponse",
    "BrandUpdate",
    "AssetStatus",
    "BrandSummary",
    "FabricPhysicsResponse",
    "GarmentCreate",
    "GarmentDetailResponse",
    "GarmentImageResponse",
    "GarmentListResponse",
    "GarmentResponse",
    "GarmentUploadAcceptedResponse",
    "GarmentVariantResponse",
    "HealthResponse",
    "MeasurementInput",
    "MeasurementResult",
    "OcclusionHint",
    "PipelineStage",
    "PipelineStatus",
    "Generate3DAssetStatus",
    "Generate3DRequest",
    "Generate3DStatusResponse",
    "RigRequest",
    "RigResponse",
    "TokenResponse",
    "TryOnConfig",
    "UserBodyProfileCreate",
    "UserBodyProfileResponse",
    "UserBodyProfileUpdate",
    "UserCreateRequest",
    "UserListResponse",
    "UserRegisterRequest",
    "UserResponse",
    "UserUpdateRequest",
    "VendorOnboardingRequest",
    "VendorOnboardingResponse",
]
