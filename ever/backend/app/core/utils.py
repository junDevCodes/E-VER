"""공통 유틸리티 함수를 제공한다."""

from __future__ import annotations

import inspect
from datetime import datetime, timezone


def utc_now() -> datetime:
    """현재 UTC 시각을 반환한다."""
    return datetime.now(timezone.utc)


def supports_parameter(callable_obj: object, parameter_name: str) -> bool:
    """호출 대상이 특정 파라미터를 받는지 안전하게 확인한다."""
    try:
        return parameter_name in inspect.signature(callable_obj).parameters
    except (TypeError, ValueError):
        return False
