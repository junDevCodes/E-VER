"""외부 GPU 서비스 의존성 통합 health 엔드포인트를 제공한다."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from fastapi import APIRouter

from app.core.config import get_settings
from app.services.colab_api import check_health

logger = logging.getLogger(__name__)
router = APIRouter(tags=["internal"])

_SERVICE_DEFS: list[tuple[str, str, str]] = [
    # (service_name, url_setting_attr, key_setting_attr)
    ("vton_flux", "vton_flux_api_url", "vton_flux_api_key"),
    ("trellis", "trellis_api_url", "trellis_api_key"),
    ("unirig", "unirig_api_url", "unirig_api_key"),
    ("masking", "masking_api_url", "masking_api_key"),
]


async def _check_one(name: str, url: str, key: str) -> dict[str, Any]:
    """단일 서비스 health를 확인하고 결과 dict를 반환한다."""
    if not url:
        return {"service": name, "status": "not_configured", "detail": "URL 미설정"}
    try:
        data = await check_health(url, key, timeout_seconds=10)
        return {
            "service": name,
            "status": "ok",
            "model_ready": data.get("model_ready"),
            "gpu": data.get("gpu"),
            "vram_used_gb": data.get("vram_used_gb"),
            "vram_total_gb": data.get("vram_total_gb"),
            "service_instance_id": data.get("service_instance_id"),
        }
    except Exception as exc:
        logger.debug("dependency health check 실패: %s — %s", name, exc)
        return {
            "service": name,
            "status": "unreachable",
            "detail": str(exc)[:200],
        }


@router.get("/api/v1/internal/dependencies/health")
async def dependencies_health() -> dict[str, Any]:
    """모든 외부 GPU 서비스의 통합 health 상태를 반환한다."""
    settings = get_settings()
    tasks = [
        _check_one(name, getattr(settings, url_attr), getattr(settings, key_attr))
        for name, url_attr, key_attr in _SERVICE_DEFS
    ]
    results = await asyncio.gather(*tasks)

    all_ok = all(r["status"] == "ok" for r in results)
    configured = [r for r in results if r["status"] != "not_configured"]
    configured_ok = all(r["status"] == "ok" for r in configured) if configured else False

    return {
        "status": "ok" if all_ok else ("degraded" if configured_ok else "unhealthy"),
        "services": results,
    }
