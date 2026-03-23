"""애플리케이션 설정과 경로를 관리한다."""

import os
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent.parent
PROJECT_ROOT = BASE_DIR.parent


def _resolve_path_from_env(env_name: str, default: Path) -> Path:
    """환경 변수가 지정되면 해당 경로를, 아니면 기본 경로를 반환한다."""
    raw_path = os.getenv(env_name)
    return Path(raw_path).expanduser() if raw_path else default


UPLOAD_DIR = _resolve_path_from_env("UPLOAD_DIR", BASE_DIR / "uploads")
ASSETS_DIR = _resolve_path_from_env("ASSETS_DIR", PROJECT_ROOT / "assets")
GLB_DIR = ASSETS_DIR / "glb"
RIGGED_DIR = ASSETS_DIR / "rigged"
GARMENTS_ASSETS_DIR = ASSETS_DIR / "garments"
BODY_PRESET_ASSETS_DIR = ASSETS_DIR / "body-presets"
THUMBNAIL_ASSETS_DIR = ASSETS_DIR / "thumbnails"
MEASUREMENT_DIR = PROJECT_ROOT / "measurement"


def ensure_directories() -> None:
    """필요한 디렉토리가 없으면 생성한다. 앱 기동 시 호출한다."""
    for directory in (
        UPLOAD_DIR,
        GLB_DIR,
        RIGGED_DIR,
        GARMENTS_ASSETS_DIR,
        BODY_PRESET_ASSETS_DIR,
        THUMBNAIL_ASSETS_DIR,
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
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 14

    # TRELLIS API 설정 (외부 GPU 서버 Image-to-3D)
    trellis_api_url: str = ""
    trellis_api_key: str = ""
    trellis_timeout_seconds: int = 300
    trellis_poll_interval_seconds: int = 5
    internal_generate_3d_enabled: bool = False

    # 리깅 파이프라인 설정
    blender_path: str = ""
    rigging_scan_interval_seconds: int = 60
    rigging_max_retries: int = 3
    rigging_retry_face_reduction: float = 0.7

    # TRELLIS 재시도 설정
    trellis_max_retries: int = 3
    trellis_retry_backoff_base_seconds: int = 5

    # 전체 파이프라인 최대 재시도 횟수 (백그라운드 스캐너 복구 시)
    pipeline_max_retries: int = 3

    # Colab GPU 서버 설정 (2D 이미지 피팅)
    colab_gpu_url: str = ""
    colab_gpu_api_key: str = ""
    colab_gpu_timeout_seconds: int = 120
    colab_gpu_generate_timeout_seconds: int = 10
    colab_gpu_poll_interval_seconds: int = 3
    colab_gpu_poll_max_seconds: int = 180

    @property
    def max_upload_size_bytes(self) -> int:
        """최대 업로드 허용 바이트 크기를 반환한다."""
        return self.max_upload_size_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    """캐시된 설정 객체를 반환한다."""
    return Settings()


settings = get_settings()
