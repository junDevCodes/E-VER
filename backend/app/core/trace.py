"""요청 추적 ID를 생성하고 컨텍스트에 보관한다."""

from __future__ import annotations

import uuid
from contextvars import ContextVar

# 요청 스코프의 trace_id를 보관하는 ContextVar
_trace_id_ctx: ContextVar[str] = ContextVar("trace_id", default="")

TRACE_ID_HEADER = "X-Trace-Id"


def generate_trace_id() -> str:
    """UUID v4 기반 trace_id를 생성한다."""
    return uuid.uuid4().hex


def get_trace_id() -> str:
    """현재 요청의 trace_id를 반환한다."""
    return _trace_id_ctx.get()


def set_trace_id(trace_id: str) -> None:
    """현재 요청의 trace_id를 설정한다."""
    _trace_id_ctx.set(trace_id)
