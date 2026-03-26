"""애플리케이션 설정과 경로를 관리한다."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent.parent
PROJECT_ROOT = BASE_DIR.parent


def _resolve_path_from_env(env_name: str, default: Path) -> Path:
    """환경 변수가 지정되면 해당 경로를, 아니면 기본 경로를 반환한다."""
    raw_path = os.getenv(env_name)
    return Path(raw_path).expanduser() if raw_path else default


UPLOAD_DIR = _resolve_path_from_env("UPLOAD_DIR", PROJECT_ROOT / "data" / "uploads")
ASSETS_DIR = _resolve_path_from_env("ASSETS_DIR", PROJECT_ROOT / "data" / "assets")
GLB_DIR = ASSETS_DIR / "glb"
RIGGED_DIR = ASSETS_DIR / "rigged"
GARMENTS_ASSETS_DIR = ASSETS_DIR / "garments"
BODY_PRESET_ASSETS_DIR = ASSETS_DIR / "body-presets"
THUMBNAIL_ASSETS_DIR = ASSETS_DIR / "thumbnails"
MEASUREMENT_DIR = PROJECT_ROOT / "measurement"
AVATAR_ASSETS_DIR = ASSETS_DIR / "avatars"
AVATAR_SOURCE_DIR = PROJECT_ROOT / "data" / "avatar-sources"

# 내부 에셋 랩 — /data/assets 밖에 격리
INTERNAL_ASSET_LAB_DIR = _resolve_path_from_env(
    "INTERNAL_ASSET_LAB_DIR",
    PROJECT_ROOT / "data" / "internal-lab",
)
INTERNAL_ASSET_LAB_JOBS_DIR = INTERNAL_ASSET_LAB_DIR / "jobs"


def ensure_directories() -> None:
    """필요한 디렉토리가 없으면 생성한다. 앱 기동 시 호출한다."""
    for directory in (
        UPLOAD_DIR,
        GLB_DIR,
        RIGGED_DIR,
        GARMENTS_ASSETS_DIR,
        BODY_PRESET_ASSETS_DIR,
        THUMBNAIL_ASSETS_DIR,
        AVATAR_ASSETS_DIR,
        AVATAR_SOURCE_DIR,
        INTERNAL_ASSET_LAB_DIR,
        INTERNAL_ASSET_LAB_JOBS_DIR,
    ):
        directory.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    """애플리케이션 실행 설정이다."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AR-VTON API"
    debug: bool = True
    host: str = "0.0.0.0"
    port: int = 8000
    frontend_origin: str = "http://localhost:3000"
    max_upload_size_mb: int = 50
    api_version: str = "0.1.0"
    database_url: str = "sqlite+aiosqlite:///./ever.db"
    secret_key: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7
    refresh_cookie_name: str = "refresh_token"
    refresh_cookie_secure: bool = False
    refresh_cookie_samesite: str = "lax"
    refresh_cookie_path: str = "/api/v1/auth"
    email_verification_expire_minutes: int = 60
    email_verification_url: str = "http://localhost:8000/api/v1/auth/verify-email"
    email_verification_success_redirect_url: str = ""
    email_verification_failure_redirect_url: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_from_name: str = "Ever"
    smtp_starttls: bool = True
    google_oauth_client_id: str = ""
    google_oauth_client_secret: str = ""
    google_oauth_authorize_url: str = "https://accounts.google.com/o/oauth2/v2/auth"
    google_oauth_token_url: str = "https://oauth2.googleapis.com/token"
    google_oauth_userinfo_url: str = "https://openidconnect.googleapis.com/v1/userinfo"
    google_oauth_scope: str = "openid email profile"

    # TRELLIS API 설정 (외부 GPU 서버 Image-to-3D)
    trellis_api_url: str = ""
    trellis_api_key: str = ""
    trellis_timeout_seconds: int = 300
    trellis_poll_interval_seconds: int = 5
    internal_generate_3d_enabled: bool = False

    # TRELLIS provider 설정 ("" = disabled, "bearer" = 기존 job API, "gradio" = Colab Gradio)
    trellis_provider: str = ""
    trellis_gradio_url: str = ""
    trellis_gradio_timeout_seconds: int = 300
    trellis_gradio_download_timeout_seconds: int = 300

    # flux2-tpose 설정 (Colab Gradio T-pose 정규화)
    flux_tpose_api_url: str = ""
    flux_tpose_timeout_seconds: int = 120

    # 리깅 파이프라인 설정
    rigging_provider: str = "blender"  # "blender" | "unirig"
    blender_path: str = ""
    rigging_scan_interval_seconds: int = 60
    rigging_max_retries: int = 3
    rigging_retry_face_reduction: float = 0.7
    rigging_target_face_count: int = 5000

    # UniRig 설정 (Colab Gradio auto-rigging)
    unirig_gradio_url: str = ""
    unirig_gradio_timeout_seconds: int = 900
    unirig_gradio_download_timeout_seconds: int = 900
    unirig_concurrency_limit: int = 1

    # Clothing Masking 설정 (Gradio 의류 마스킹)
    masking_gradio_url: str = ""
    masking_gradio_timeout_seconds: int = 120

    # TRELLIS 재시도 설정
    trellis_max_retries: int = 3
    trellis_retry_backoff_base_seconds: int = 5

    # 전체 파이프라인 최대 재시도 횟수 (백그라운드 스캐너 복구 시)
    pipeline_max_retries: int = 3

    # body-avatar
    body_avatar_enabled: bool = False
    sam3d_api_url: str = ""
    sam3d_timeout_seconds: int = 180

    # --- 내부 에셋 랩 ---
    internal_asset_lab_enabled: bool = False
    internal_asset_lab_retention_hours: int = 72
    internal_asset_lab_heartbeat_seconds: int = 3
    internal_asset_lab_stale_seconds: int = 45
    internal_asset_lab_default_run_rigging: bool = False
    internal_asset_lab_max_bundle_size_mb: int = 1024

    # --- E2E 제어 플래그 ---
    # front 업로드 시 파이프라인 자동 트리거 (기본: 활성)
    auto_pipeline_on_front_upload: bool = True
    # 백그라운드 스캐너 (기본: 활성)
    background_scanner_enabled: bool = True
    # 시드 분리: admin만 / 데모 데이터 포함 (기본: 비활성 — dev/e2e에서 opt-in)
    startup_seed_admin_enabled: bool = False
    startup_seed_demo_data_enabled: bool = False
    # E2E 전용: register 응답에 이메일 인증 토큰 노출 (기본: 비활성)
    e2e_expose_verify_token: bool = False

    @field_validator("trellis_provider")
    @classmethod
    def validate_trellis_provider(cls, value: str) -> str:
        """TRELLIS_PROVIDER는 빈 문자열, bearer, gradio만 허용한다."""
        allowed = {"", "bearer", "gradio"}
        if value not in allowed:
            raise ValueError(
                f"TRELLIS_PROVIDER는 {allowed} 중 하나여야 합니다. "
                f"현재 값: '{value}'"
            )
        return value

    @field_validator("rigging_provider")
    @classmethod
    def validate_rigging_provider(cls, value: str) -> str:
        """RIGGING_PROVIDER는 blender 또는 unirig만 허용한다."""
        allowed = {"blender", "unirig"}
        if value not in allowed:
            raise ValueError(
                f"RIGGING_PROVIDER는 {allowed} 중 하나여야 합니다. "
                f"현재 값: '{value}'"
            )
        return value

    @field_validator("unirig_concurrency_limit")
    @classmethod
    def validate_unirig_concurrency_limit(cls, value: int) -> int:
        """UNIRIG_CONCURRENCY_LIMIT는 양수여야 한다."""
        if value <= 0:
            raise ValueError("UNIRIG_CONCURRENCY_LIMIT는 양수여야 합니다.")
        return value

    @field_validator("rigging_target_face_count")
    @classmethod
    def validate_target_face_count(cls, value: int) -> int:
        """RIGGING_TARGET_FACE_COUNT는 양수여야 한다."""
        if value <= 0:
            raise ValueError("RIGGING_TARGET_FACE_COUNT는 양수여야 합니다.")
        return value

    @property
    def max_upload_size_bytes(self) -> int:
        """최대 업로드 허용 바이트 크기를 반환한다."""
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def smtp_enabled(self) -> bool:
        """SMTP 실발송 가능 여부를 반환한다."""
        return bool(
            self.smtp_host
            and self.smtp_port
            and self.smtp_username
            and self.smtp_password
        )

    @property
    def refresh_cookie_max_age(self) -> int:
        """리프레시 쿠키 max-age(초)를 반환한다."""
        return self.refresh_token_expire_days * 24 * 60 * 60

    @property
    def google_oauth_enabled(self) -> bool:
        """Google OAuth 구성 완료 여부를 반환한다."""
        return bool(self.google_oauth_client_id and self.google_oauth_client_secret)


@lru_cache
def get_settings() -> Settings:
    """캐시된 설정 객체를 반환한다."""
    return Settings()


settings = get_settings()
