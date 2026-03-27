"""내부 dependencies health 엔드포인트 유닛 테스트."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.api.internal_health import _check_one


@pytest.mark.asyncio
async def test_check_one_not_configured():
    """URL 미설정 서비스는 not_configured 상태를 반환한다."""
    result = await _check_one("trellis", "", "key")
    assert result["status"] == "not_configured"


@pytest.mark.asyncio
async def test_check_one_success():
    """정상 health 응답은 ok 상태를 반환한다."""
    mock_data = {
        "status": "ok",
        "model_ready": True,
        "gpu": "NVIDIA A100",
        "vram_used_gb": 12.0,
        "vram_total_gb": 40.0,
        "service_instance_id": "test-id",
    }
    with patch("app.api.internal_health.check_health", new_callable=AsyncMock, return_value=mock_data):
        result = await _check_one("trellis", "http://trellis.test", "key")
    assert result["status"] == "ok"
    assert result["model_ready"] is True
    assert result["gpu"] == "NVIDIA A100"


@pytest.mark.asyncio
async def test_check_one_unreachable():
    """서비스 접근 불가 시 unreachable 상태를 반환한다."""
    with patch(
        "app.api.internal_health.check_health",
        new_callable=AsyncMock,
        side_effect=RuntimeError("Connection refused"),
    ):
        result = await _check_one("trellis", "http://trellis.test", "key")
    assert result["status"] == "unreachable"
    assert "Connection refused" in result["detail"]
