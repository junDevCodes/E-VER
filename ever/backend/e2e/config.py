"""E2E 테스트 실행 설정."""

from __future__ import annotations

import os
from dataclasses import dataclass, field


@dataclass
class E2EConfig:
    """E2E 러너 설정. 환경변수 또는 CLI에서 주입."""

    # 모드
    mode: str = "mock"  # "mock" | "live"
    email_mode: str = "bypass"  # "bypass" | "mailpit"

    # 접속 정보
    base_url: str = "http://localhost:8000"
    db_dsn: str = "postgresql://ever:e2e_test_password@localhost:5432/ever_db"
    assets_root: str = "/data"

    # 타임아웃 / 폴링
    poll_interval_mock: float = 0.5
    poll_interval_live: float = 2.0
    timeout_mock: float = 300.0
    timeout_live: float = 900.0

    # 실행 제어
    fail_fast: bool = False
    serial_ai: bool = True

    # 출력
    results_dir: str = "./e2e_results"
    junit_xml: str = ""
    json_report: str = ""

    # 필터
    only: list[str] = field(default_factory=list)
    exclude: list[str] = field(default_factory=list)

    @property
    def poll_interval(self) -> float:
        return self.poll_interval_mock if self.mode == "mock" else self.poll_interval_live

    @property
    def scenario_timeout(self) -> float:
        return self.timeout_mock if self.mode == "mock" else self.timeout_live

    @classmethod
    def from_env(cls) -> E2EConfig:
        """환경변수에서 설정을 로드한다."""
        return cls(
            mode=os.getenv("E2E_MODE", "mock"),
            email_mode=os.getenv("E2E_EMAIL_MODE", "bypass"),
            base_url=os.getenv("E2E_BASE_URL", "http://localhost:8000"),
            db_dsn=os.getenv("E2E_DB_DSN", "postgresql://ever:e2e_test_password@localhost:5432/ever_db"),
            assets_root=os.getenv("E2E_ASSETS_ROOT", "/data"),
            fail_fast=os.getenv("E2E_FAIL_FAST", "").lower() in ("1", "true"),
        )
