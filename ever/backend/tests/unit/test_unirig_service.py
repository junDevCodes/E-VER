"""UniRig auto-rigging 서비스 단위 테스트이다."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.services import unirig as unirig_service


# ── Helpers ──────────────────────────────────────────────────────


def _make_settings(**overrides):
    """get_unirig_runtime_state 테스트용 가짜 설정 객체를 생성한다."""
    defaults = dict(
        unirig_api_url="",
        unirig_api_key="",
        unirig_gradio_url="https://fake.gradio.live",
        unirig_submit_timeout_seconds=30,
        unirig_poll_interval_seconds=10,
        unirig_task_timeout_seconds=900,
        unirig_download_timeout_seconds=900,
        unirig_concurrency_limit=1,
    )
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


# ── Runtime State ────────────────────────────────────────────────


class TestGetUnirigRuntimeState:
    """get_unirig_runtime_state()의 설정 기반 상태 판별을 검증한다."""

    def test_ready_when_url_set(self):
        with patch.object(unirig_service, "get_settings", return_value=_make_settings()):
            assert unirig_service.get_unirig_runtime_state() == "ready"

    def test_ready_when_api_url_set(self):
        with patch.object(
            unirig_service, "get_settings",
            return_value=_make_settings(unirig_api_url="https://api.example.com", unirig_gradio_url=""),
        ):
            assert unirig_service.get_unirig_runtime_state() == "ready"

    def test_disabled_when_both_urls_empty(self):
        with patch.object(
            unirig_service, "get_settings",
            return_value=_make_settings(unirig_api_url="", unirig_gradio_url=""),
        ):
            assert unirig_service.get_unirig_runtime_state() == "disabled"

    def test_disabled_when_url_empty(self):
        with patch.object(
            unirig_service, "get_settings",
            return_value=_make_settings(unirig_gradio_url=""),
        ):
            assert unirig_service.get_unirig_runtime_state() == "disabled"


class TestIsUnirigAvailable:
    """is_unirig_available()가 runtime state를 올바르게 반영하는지 검증한다."""

    def test_available_when_ready(self):
        with patch.object(unirig_service, "get_settings", return_value=_make_settings()):
            assert unirig_service.is_unirig_available() is True

    def test_unavailable_when_url_empty(self):
        with patch.object(
            unirig_service, "get_settings",
            return_value=_make_settings(unirig_gradio_url=""),
        ):
            assert unirig_service.is_unirig_available() is False


# ── Config Validation ────────────────────────────────────────────


class TestConfigValidation:
    """config.py의 UniRig 관련 validator를 검증한다."""

    def test_concurrency_limit_zero_rejected(self):
        from app.core.config import Settings
        with pytest.raises(Exception):
            Settings(unirig_concurrency_limit=0, database_url="sqlite+aiosqlite:///:memory:")

    def test_concurrency_limit_positive_accepted(self):
        from app.core.config import Settings
        s = Settings(unirig_concurrency_limit=3, database_url="sqlite+aiosqlite:///:memory:")
        assert s.unirig_concurrency_limit == 3
