"""정적 에셋 경로 변환 유틸리티를 제공한다."""

from __future__ import annotations

import logging
from pathlib import Path

from app.core.config import (
    BODY_PRESET_ASSETS_DIR,
    GARMENTS_ASSETS_DIR,
    GLB_DIR,
    RIGGED_DIR,
    THUMBNAIL_ASSETS_DIR,
    UPLOAD_DIR,
)

logger = logging.getLogger(__name__)

def _is_within_allowed_root(path: Path) -> bool:
    """resolve() 된 경로가 허용된 에셋 루트 디렉토리 내에 있는지 확인한다.

    모듈 전역 변수를 함수 호출 시점에 읽어 테스트 monkeypatch와 호환한다.
    """
    import sys
    mod = sys.modules[__name__]
    allowed = (
        mod.BODY_PRESET_ASSETS_DIR,
        mod.THUMBNAIL_ASSETS_DIR,
        mod.GARMENTS_ASSETS_DIR,
        mod.RIGGED_DIR,
        mod.GLB_DIR,
        mod.UPLOAD_DIR,
    )
    try:
        resolved = path.resolve()
        return any(resolved.is_relative_to(root.resolve()) for root in allowed)
    except (OSError, ValueError):
        return False


def resolve_asset_path(asset_url: str) -> Path | None:
    """정적 에셋 URL을 실제 파일 경로로 변환한다."""
    result: Path | None = None
    if asset_url.startswith("/assets/body-presets/"):
        result = BODY_PRESET_ASSETS_DIR / asset_url.removeprefix("/assets/body-presets/")
    elif asset_url.startswith("/assets/thumbnails/"):
        result = THUMBNAIL_ASSETS_DIR / asset_url.removeprefix("/assets/thumbnails/")
    elif asset_url.startswith("/assets/garments/"):
        result = GARMENTS_ASSETS_DIR / asset_url.removeprefix("/assets/garments/")
    elif asset_url.startswith("/static/rigged/"):
        result = RIGGED_DIR / asset_url.removeprefix("/static/rigged/")
    elif asset_url.startswith("/static/glb/"):
        result = GLB_DIR / asset_url.removeprefix("/static/glb/")
    elif asset_url.startswith("/static/garments/"):
        result = GARMENTS_ASSETS_DIR / asset_url.removeprefix("/static/garments/")
    elif asset_url.startswith("/static/uploads/"):
        result = UPLOAD_DIR / asset_url.removeprefix("/static/uploads/")

    if result is None:
        return None

    # 경로 순회 공격 방지: resolve() 후 허용된 에셋 루트 내에 있는지 확인
    if not _is_within_allowed_root(result):
        logger.warning("에셋 경로가 허용 범위를 벗어납니다: %s", asset_url)
        return None

    return result


def resolve_mesh_path(mesh_url: str) -> Path | None:
    """정적 GLB URL을 실제 파일 경로로 변환한다."""
    return resolve_asset_path(mesh_url)
