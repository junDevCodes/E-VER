"""시나리오 등록 및 의존성 관리."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

from e2e.context import RunContext, ScenarioResult


@dataclass
class ScenarioMeta:
    """시나리오 메타데이터."""

    id: str
    name: str
    phase: str  # P0, P1, P2, ...
    depends_on: list[str] = field(default_factory=list)
    tags: list[str] = field(default_factory=list)
    fn: Callable[[RunContext], ScenarioResult] | None = None


# 글로벌 시나리오 레지스트리
_REGISTRY: dict[str, ScenarioMeta] = {}

# Phase 실행 순서
PHASE_ORDER = ["P0", "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"]


def scenario(
    *,
    id: str,
    name: str,
    phase: str,
    depends_on: list[str] | None = None,
    tags: list[str] | None = None,
) -> Callable:
    """시나리오 등록 데코레이터."""

    def decorator(fn: Callable[[RunContext], ScenarioResult]) -> Callable:
        meta = ScenarioMeta(
            id=id,
            name=name,
            phase=phase,
            depends_on=depends_on or [],
            tags=tags or [],
            fn=fn,
        )
        _REGISTRY[id] = meta
        return fn

    return decorator


def get_all_scenarios() -> dict[str, ScenarioMeta]:
    return dict(_REGISTRY)


def get_scenarios_by_phase(phase: str) -> list[ScenarioMeta]:
    return [s for s in _REGISTRY.values() if s.phase == phase]


def get_scenario(scenario_id: str) -> ScenarioMeta | None:
    return _REGISTRY.get(scenario_id)


def is_blocked(scenario_id: str, results: list[ScenarioResult]) -> bool:
    """선행 의존성 실패로 blocked 상태인지 확인."""
    meta = _REGISTRY.get(scenario_id)
    if not meta:
        return False

    passed_ids = {r.scenario_id for r in results if r.status.value == "passed"}
    for dep in meta.depends_on:
        if dep not in passed_ids:
            return True
    return False
