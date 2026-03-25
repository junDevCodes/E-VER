"""E2E 런타임 컨텍스트 객체."""

from __future__ import annotations

import random
import string
import time
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path

from e2e.config import E2EConfig


def _short_rand(length: int = 6) -> str:
    return "".join(random.choices(string.ascii_lowercase + string.digits, k=length))


class ScenarioStatus(str, Enum):
    PASSED = "passed"
    FAILED = "failed"
    BLOCKED = "blocked"
    SKIPPED = "skipped"
    KNOWN_GAP = "known_gap"


@dataclass
class ScenarioResult:
    """개별 시나리오 실행 결과."""

    scenario_id: str
    status: ScenarioStatus
    elapsed: float = 0.0
    message: str = ""
    checkpoints: list[str] = field(default_factory=list)
    error: str | None = None

    def add_checkpoint(self, msg: str) -> None:
        self.checkpoints.append(msg)


@dataclass
class UserContext:
    """인증된 유저 컨텍스트."""

    email: str = ""
    password: str = ""
    user_id: str = ""
    token: str = ""
    role: str = "user"
    brand_id: str = ""
    verify_token: str = ""


@dataclass
class GarmentContext:
    """생성된 garment 컨텍스트."""

    garment_id: str = ""
    brand_id: str = ""
    front_image_url: str = ""
    model_url: str = ""


@dataclass
class AvatarContext:
    """생성된 avatar 컨텍스트."""

    row_id: str = ""
    user_id: str = ""
    avatar_url: str = ""
    status: str = ""


@dataclass
class RunContext:
    """전체 E2E 실행 컨텍스트. 시나리오 간 공유."""

    config: E2EConfig
    run_id: str = field(default_factory=lambda: f"{time.strftime('%Y%m%d_%H%M%S')}_{_short_rand()}")

    # 시나리오 간 공유 자원
    admin: UserContext = field(default_factory=UserContext)
    user: UserContext = field(default_factory=UserContext)
    vendor: UserContext = field(default_factory=UserContext)
    garment: GarmentContext = field(default_factory=GarmentContext)
    avatar: AvatarContext = field(default_factory=AvatarContext)

    # 결과 수집
    results: list[ScenarioResult] = field(default_factory=list)

    def make_email(self, label: str) -> str:
        """run-scoped 유니크 이메일 생성."""
        return f"e2e_{self.run_id}_{label}@example.com"

    def make_name(self, label: str) -> str:
        """run-scoped 유니크 이름 생성."""
        return f"E2E {label} {self.run_id}"

    @property
    def results_path(self) -> Path:
        p = Path(self.config.results_dir) / self.run_id
        p.mkdir(parents=True, exist_ok=True)
        return p

    def add_result(self, result: ScenarioResult) -> None:
        self.results.append(result)

    @property
    def has_failure(self) -> bool:
        return any(r.status == ScenarioStatus.FAILED for r in self.results)
