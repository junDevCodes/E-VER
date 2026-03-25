"""E2E 테스트 러너 — Phase 오케스트레이션."""

from __future__ import annotations

import time
import traceback

from e2e.config import E2EConfig
from e2e.context import RunContext, ScenarioResult, ScenarioStatus
from e2e.registry import PHASE_ORDER, get_scenarios_by_phase, is_blocked


def _should_run(scenario_id: str, cfg: E2EConfig) -> bool:
    """--only / --exclude 필터 적용."""
    if cfg.only and scenario_id not in cfg.only:
        # tag 기반 매칭도 지원
        return False
    if cfg.exclude and scenario_id in cfg.exclude:
        return False
    return True


def run_all(cfg: E2EConfig) -> RunContext:
    """전체 E2E 실행."""
    ctx = RunContext(config=cfg)
    print(f"[runner] run_id={ctx.run_id}, mode={cfg.mode}")
    print(f"[runner] base_url={cfg.base_url}")
    print()

    for phase in PHASE_ORDER:
        scenarios = get_scenarios_by_phase(phase)
        if not scenarios:
            continue

        print(f"── Phase {phase} ({len(scenarios)} scenarios) ──")

        for meta in scenarios:
            # 필터 체크
            if not _should_run(meta.id, cfg):
                ctx.add_result(ScenarioResult(
                    scenario_id=meta.id,
                    status=ScenarioStatus.SKIPPED,
                    message="filtered out",
                ))
                continue

            # 의존성 체크
            if is_blocked(meta.id, ctx.results):
                result = ScenarioResult(
                    scenario_id=meta.id,
                    status=ScenarioStatus.BLOCKED,
                    message=f"blocked by: {meta.depends_on}",
                )
                ctx.add_result(result)
                print(f"  [BLCK] {meta.id}: {result.message}")
                continue

            # 실행
            print(f"  [....] {meta.id}: {meta.name} ...", end="", flush=True)
            t0 = time.time()
            try:
                result = meta.fn(ctx)
                result.elapsed = time.time() - t0
            except Exception as exc:
                result = ScenarioResult(
                    scenario_id=meta.id,
                    status=ScenarioStatus.FAILED,
                    elapsed=time.time() - t0,
                    message=str(exc),
                    error=traceback.format_exc(),
                )

            ctx.add_result(result)

            icon = {
                ScenarioStatus.PASSED: "PASS",
                ScenarioStatus.FAILED: "FAIL",
                ScenarioStatus.KNOWN_GAP: "KGAP",
            }.get(result.status, "????")
            print(f"\r  [{icon}] {meta.id}: {meta.name} ({result.elapsed:.1f}s)")

            if result.error:
                # 에러 상세는 결과 디렉토리에 저장
                err_path = ctx.results_path / f"{meta.id}_error.txt"
                err_path.write_text(result.error)

            # fail-fast
            if cfg.fail_fast and result.status == ScenarioStatus.FAILED:
                print(f"\n  [STOP] fail-fast: {meta.id}")
                return ctx

        print()

    return ctx
