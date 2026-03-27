"""E2E 테스트용 fixture — mock GPU 서비스를 httpx ASGI transport로 제공한다.

실제 포트를 바인딩하지 않고 httpx AsyncClient의 ASGI transport를 사용하므로
이벤트 루프 충돌 없이 안정적으로 동작한다.
"""

from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch

import pytest

BACKEND_ROOT = Path(__file__).resolve().parent.parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from tests.e2e.mock_gpu_services import (
    API_KEY,
    masking_app,
    trellis_app,
    unirig_app,
    vton_app,
)


@pytest.fixture
def mock_api_key() -> str:
    return API_KEY


@pytest.fixture
def mock_trellis_app():
    return trellis_app


@pytest.fixture
def mock_unirig_app():
    return unirig_app


@pytest.fixture
def mock_masking_app():
    return masking_app


@pytest.fixture
def mock_vton_app():
    return vton_app
