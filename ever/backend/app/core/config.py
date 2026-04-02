"""애플리케이션 설정과 경로를 관리한다."""

from __future__ import annotations

import ipaddress
import os
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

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
THUMBNAIL_ASSETS_DIR = ASSETS_DIR / "thumbnails"
MEASUREMENT_DIR = PROJECT_ROOT / "measurement"
BODY_PRESET_ASSETS_DIR = ASSETS_DIR / "body-presets"

# 카탈로그 고정모델 파이프라인 산출물
CATALOG_GENERATED_DIR = _resolve_path_from_env(
    "CATALOG_GENERATED_DIR",
    ASSETS_DIR / "catalog-generated",
)

# 고정 모델 사진 디렉토리
FIXED_MODEL_DIR = _resolve_path_from_env(
    "FIXED_MODEL_DIR",
    ASSETS_DIR / "models",
)

# 내부 에셋 랩 — /data/assets 밖에 격리
INTERNAL_ASSET_LAB_DIR = _resolve_path_from_env(
    "INTERNAL_ASSET_LAB_DIR",
    PROJECT_ROOT / "data" / "internal-lab",
)
INTERNAL_ASSET_LAB_JOBS_DIR = INTERNAL_ASSET_LAB_DIR / "jobs"

LOOPBACK_HOSTS = ("localhost", "127.0.0.1", "::1")


def ensure_directories() -> None:
    """필요한 디렉토리가 없으면 생성한다. 앱 기동 시 호출한다."""
    for directory in (
        UPLOAD_DIR,
        GLB_DIR,
        RIGGED_DIR,
        GARMENTS_ASSETS_DIR,
        THUMBNAIL_ASSETS_DIR,
        BODY_PRESET_ASSETS_DIR,
        CATALOG_GENERATED_DIR,
        FIXED_MODEL_DIR,
        INTERNAL_ASSET_LAB_DIR,
        INTERNAL_ASSET_LAB_JOBS_DIR,
    ):
        directory.mkdir(parents=True, exist_ok=True)


def _split_csv(value: str) -> tuple[str, ...]:
    """콤마 구분 문자열을 origin 목록으로 분리한다."""
    return tuple(item.strip() for item in value.split(",") if item.strip())


def _normalize_origin(origin: str) -> str | None:
    """Origin 문자열을 scheme://host[:port] 형식으로 정규화한다."""
    parsed = urlsplit(origin.strip())
    if not parsed.scheme or not parsed.netloc:
        return None
    return f"{parsed.scheme}://{parsed.netloc}"


def _is_loopback_hostname(hostname: str | None) -> bool:
    """호스트가 loopback(localhost/127.0.0.1/::1)인지 확인한다."""
    if hostname is None:
        return False
    if hostname in LOOPBACK_HOSTS:
        return True

    try:
        return ipaddress.ip_address(hostname).is_loopback
    except ValueError:
        return False


def _build_origin(scheme: str, hostname: str, port: int | None) -> str:
    """개별 origin 문자열을 생성한다."""
    host = f"[{hostname}]" if ":" in hostname and not hostname.startswith("[") else hostname
    return f"{scheme}://{host}:{port}" if port is not None else f"{scheme}://{host}"


def _derive_loopback_origin_aliases(origin: str) -> tuple[str, ...]:
    """loopback origin이면 localhost/127.0.0.1/::1 별칭을 함께 허용한다."""
    parsed = urlsplit(origin)
    if not _is_loopback_hostname(parsed.hostname):
        return ()

    return tuple(
        _build_origin(parsed.scheme, hostname, parsed.port)
        for hostname in LOOPBACK_HOSTS
    )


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
    frontend_extra_origins: str = ""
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

    # --- 3D 생성 파이프라인: Trellis → UniRig → Masking ---
    internal_generate_3d_enabled: bool = False

    # TRELLIS 설정 (FastAPI+ngrok 우선, Gradio fallback)
    trellis_api_url: str = ""
    trellis_api_key: str = ""
    trellis_gradio_url: str = ""  # deprecated: trellis_api_url 사용 권장
    trellis_submit_timeout_seconds: int = 30
    trellis_poll_interval_seconds: int = 5
    trellis_task_timeout_seconds: int = 300
    trellis_download_timeout_seconds: int = 300
    trellis_max_retries: int = 3
    trellis_retry_backoff_base_seconds: int = 5

    # UniRig 설정 (FastAPI+ngrok 우선, Gradio fallback)
    unirig_api_url: str = ""
    unirig_api_key: str = ""
    unirig_gradio_url: str = ""  # deprecated: unirig_api_url 사용 권장
    unirig_submit_timeout_seconds: int = 30
    unirig_poll_interval_seconds: int = 10
    unirig_task_timeout_seconds: int = 900
    unirig_download_timeout_seconds: int = 900
    unirig_concurrency_limit: int = 1

    # Clothing Masking 설정 (FastAPI+ngrok 우선, Gradio fallback)
    masking_api_url: str = ""
    masking_api_key: str = ""
    masking_gradio_url: str = ""  # deprecated: masking_api_url 사용 권장
    masking_submit_timeout_seconds: int = 30
    masking_poll_interval_seconds: int = 5
    masking_task_timeout_seconds: int = 120
    masking_download_timeout_seconds: int = 120
    masking_concurrency_limit: int = 2

    # VTON FLUX 설정 (FastAPI+ngrok)
    vton_flux_api_url: str = ""
    vton_flux_api_key: str = ""
    vton_flux_analyze_timeout_seconds: int = 60
    vton_flux_submit_timeout_seconds: int = 30
    vton_flux_poll_interval_seconds: int = 5
    vton_flux_task_timeout_seconds: int = 600
    vton_flux_download_timeout_seconds: int = 60

    # 파이프라인 스캐너/재시도 설정
    rigging_scan_interval_seconds: int = 60
    pipeline_max_retries: int = 3

    # --- 카탈로그 고정모델 파이프라인 ---
    catalog_fixed_model_pipeline_enabled: bool = False
    # 고정 모델 사진 + 체형 (남자)
    fixed_model_male_image: str = "male_default.png"
    fixed_model_male_height_cm: float = 180.0
    fixed_model_male_weight_kg: float = 75.0
    # 고정 모델 사진 + 체형 (여자)
    fixed_model_female_image: str = "female_default.png"
    fixed_model_female_height_cm: float = 165.0
    fixed_model_female_weight_kg: float = 55.0
    # VTON 해상도 (3:4 비율 2배)
    catalog_vton_width: int = 1536
    catalog_vton_height: int = 2048
    # Trellis 카탈로그 전용 파라미터
    catalog_trellis_steps: int = 20
    catalog_trellis_decimation_target: int = 1000000
    catalog_trellis_texture_size: int = 2048
    catalog_trellis_remesh: bool = True
    # 사이즈별 병렬 동시성 제한
    catalog_size_concurrency: int = 3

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

    @field_validator("unirig_concurrency_limit", "masking_concurrency_limit")
    @classmethod
    def validate_concurrency_limit(cls, value: int) -> int:
        """동시성 제한 값은 양수여야 한다."""
        if value <= 0:
            raise ValueError("동시성 제한 값은 양수여야 합니다.")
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

    @property
    def allowed_frontend_origins(self) -> tuple[str, ...]:
        """쿠키 기반 인증과 CORS에 허용할 프론트엔드 origin 목록을 반환한다."""
        candidates = (
            self.frontend_origin,
            *_split_csv(self.frontend_extra_origins),
        )
        normalized: list[str] = []
        seen: set[str] = set()

        for candidate in candidates:
            normalized_origin = _normalize_origin(candidate)
            if normalized_origin is None or normalized_origin in seen:
                continue
            seen.add(normalized_origin)
            normalized.append(normalized_origin)

        for candidate in tuple(normalized):
            for alias in _derive_loopback_origin_aliases(candidate):
                if alias in seen:
                    continue
                seen.add(alias)
                normalized.append(alias)

        return tuple(normalized)


@lru_cache
def get_settings() -> Settings:
    """캐시된 설정 객체를 반환한다."""
    return Settings()


settings = get_settings()
