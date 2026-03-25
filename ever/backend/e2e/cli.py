"""E2E 테스트 CLI 진입점.

사용법:
    python -m e2e.cli --mock --base-url http://localhost:8000
    python -m e2e.cli --live --base-url http://localhost:8000
    python -m e2e.cli --mock --only ENV-001 ENV-002
"""

from __future__ import annotations

import argparse
import os
import sys

from e2e.config import E2EConfig
from e2e.reporting import exit_code, print_summary, write_json_report
from e2e.runner import run_all

# 시나리오 등록을 위해 import
import e2e.scenarios  # noqa: F401


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="E2E 통합 테스트 러너")

    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--mock", action="store_const", const="mock", dest="mode", default="mock")
    mode.add_argument("--live", action="store_const", const="live", dest="mode")

    p.add_argument("--email-mode", choices=["bypass", "mailpit"],
                   default=os.getenv("E2E_EMAIL_MODE", "bypass"))
    p.add_argument("--base-url",
                   default=os.getenv("E2E_BASE_URL", "http://localhost:8000"))
    p.add_argument("--db-dsn",
                   default=os.getenv("E2E_DB_DSN", "postgresql://ever:e2e_test_password@localhost:5432/ever_db"))
    p.add_argument("--assets-root",
                   default=os.getenv("E2E_ASSETS_ROOT", "/data"))
    p.add_argument("--results-dir",
                   default=os.getenv("E2E_RESULTS_DIR", "./e2e_results"))

    p.add_argument("--only", nargs="*", default=[])
    p.add_argument("--exclude", nargs="*", default=[])

    p.add_argument("--fail-fast", action="store_true")
    p.add_argument("--json-report", default="")

    p.add_argument("--poll-interval-mock", type=float, default=0.5)
    p.add_argument("--poll-interval-live", type=float, default=2.0)
    p.add_argument("--timeout-mock", type=float, default=300.0)
    p.add_argument("--timeout-live", type=float, default=900.0)

    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    cfg = E2EConfig(
        mode=args.mode,
        email_mode=args.email_mode,
        base_url=args.base_url,
        db_dsn=args.db_dsn,
        assets_root=args.assets_root,
        results_dir=args.results_dir,
        poll_interval_mock=args.poll_interval_mock,
        poll_interval_live=args.poll_interval_live,
        timeout_mock=args.timeout_mock,
        timeout_live=args.timeout_live,
        fail_fast=args.fail_fast,
        json_report=args.json_report,
        only=args.only or [],
        exclude=args.exclude or [],
    )

    ctx = run_all(cfg)

    print_summary(ctx)
    write_json_report(ctx, path=cfg.json_report)

    return exit_code(ctx)


if __name__ == "__main__":
    sys.exit(main())
