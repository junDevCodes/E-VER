"""애플리케이션 설정과 경로를 관리한다."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent.parent
PROJECT_ROOT = BASE_DIR.parent
UPLOAD_DIR = BASE_DIR / "uploads"
ASSETS_DIR = PROJECT_ROOT / "assets"
GLB_DIR = ASSETS_DIR / "glb"
RIGGED_DIR = ASSETS_DIR / "rigged"
MEASUREMENT_DIR = PROJECT_ROOT / "measurement"

for directory in (UPLOAD_DIR, GLB_DIR, RIGGED_DIR):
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
    database_url: str = "sqlite+aiosqlite:///./autofit.db"
    secret_key: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    @property
    def max_upload_size_bytes(self) -> int:
        """최대 업로드 허용 바이트 크기를 반환한다."""
        return self.max_upload_size_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    """캐시된 설정 객체를 반환한다."""
    return Settings()


settings = get_settings()
