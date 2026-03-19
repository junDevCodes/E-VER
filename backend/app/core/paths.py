"""정적 에셋 경로 변환 유틸리티를 제공한다."""

from __future__ import annotations

from pathlib import Path

from app.core.config import (
    BODY_PRESET_ASSETS_DIR,
    GARMENTS_ASSETS_DIR,
    GLB_DIR,
    RIGGED_DIR,
    THUMBNAIL_ASSETS_DIR,
    UPLOAD_DIR,
)


def resolve_asset_path(asset_url: str) -> Path | None:
    """정적 에셋 URL을 실제 파일 경로로 변환한다."""
    if asset_url.startswith("/assets/body-presets/"):
        return BODY_PRESET_ASSETS_DIR / asset_url.removeprefix("/assets/body-presets/")
    if asset_url.startswith("/assets/thumbnails/"):
        return THUMBNAIL_ASSETS_DIR / asset_url.removeprefix("/assets/thumbnails/")
    if asset_url.startswith("/assets/garments/"):
        return GARMENTS_ASSETS_DIR / asset_url.removeprefix("/assets/garments/")
    if asset_url.startswith("/static/rigged/"):
        return RIGGED_DIR / asset_url.removeprefix("/static/rigged/")
    if asset_url.startswith("/static/glb/"):
        return GLB_DIR / asset_url.removeprefix("/static/glb/")
    if asset_url.startswith("/static/garments/"):
        return GARMENTS_ASSETS_DIR / asset_url.removeprefix("/static/garments/")
    if asset_url.startswith("/static/uploads/"):
        return UPLOAD_DIR / asset_url.removeprefix("/static/uploads/")
    return None


def resolve_mesh_path(mesh_url: str) -> Path | None:
    """정적 GLB URL을 실제 파일 경로로 변환한다."""
    return resolve_asset_path(mesh_url)
