"""E2E 테스트 결과 리포팅."""

from __future__ import annotations

import json
import time
from pathlib import Path

from e2e.context import RunContext, ScenarioResult, ScenarioStatus


def print_summary(ctx: RunContext) -> None:
    """콘솔 요약 출력."""
    print()
    print("=" * 64)
    print(f"  E2E 결과 요약  (run_id: {ctx.run_id})")
    print(f"  모드: {ctx.config.mode}")
    print("=" * 64)

    for r in ctx.results:
        icon = {
            ScenarioStatus.PASSED: "[PASS]",
            ScenarioStatus.FAILED: "[FAIL]",
            ScenarioStatus.BLOCKED: "[BLCK]",
            ScenarioStatus.SKIPPED: "[SKIP]",
            ScenarioStatus.KNOWN_GAP: "[KGAP]",
        }.get(r.status, "[????]")
        line = f"  {icon} {r.scenario_id:<16} {r.elapsed:>6.1f}s"
        if r.message:
            line += f"  {r.message}"
        print(line)

    total = len(ctx.results)
    passed = sum(1 for r in ctx.results if r.status == ScenarioStatus.PASSED)
    failed = sum(1 for r in ctx.results if r.status == ScenarioStatus.FAILED)
    blocked = sum(1 for r in ctx.results if r.status == ScenarioStatus.BLOCKED)

    print()
    print(f"  {passed}/{total} passed, {failed} failed, {blocked} blocked")
    print(f"  산출물: {ctx.results_path}")
    print()


def write_json_report(ctx: RunContext, path: str = "") -> None:
    """JSON 리포트 저장."""
    dest = Path(path) if path else ctx.results_path / "summary.json"
    report = {
        "run_id": ctx.run_id,
        "mode": ctx.config.mode,
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "scenarios": [
            {
                "id": r.scenario_id,
                "status": r.status.value,
                "elapsed": round(r.elapsed, 2),
                "message": r.message,
                "checkpoints": r.checkpoints,
                "error": r.error,
            }
            for r in ctx.results
        ],
        "summary": {
            "total": len(ctx.results),
            "passed": sum(1 for r in ctx.results if r.status == ScenarioStatus.PASSED),
            "failed": sum(1 for r in ctx.results if r.status == ScenarioStatus.FAILED),
            "blocked": sum(1 for r in ctx.results if r.status == ScenarioStatus.BLOCKED),
        },
    }
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(report, indent=2, ensure_ascii=False))


def exit_code(ctx: RunContext) -> int:
    """프로세스 종료 코드."""
    if any(r.status == ScenarioStatus.FAILED for r in ctx.results):
        return 1
    if any(r.status == ScenarioStatus.BLOCKED for r in ctx.results):
        return 0  # blocked는 선행 실패 때문, 별도 실패 아님
    return 0
