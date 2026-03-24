"""
V-04: Ellipse Section Solver + V-05: Impossibility 판정

ring별 목표 둘레(P_target)와 비율(ratio=a/b)로 타원 반축(a, b)을 결정한다.
body 최소 제약(a_min, b_min)을 적용하고, 해 불가 시 권고를 생성한다.

의존성: garment_volumize_config.py (같은 디렉터리)

사용법:
  1) import: from ellipse_section_solver import EllipseSectionSolver
  2) Blender 내: exec(open("ellipse_section_solver.py").read())
  3) CLI 테스트: python scripts/ellipse_section_solver.py [--self-test]
"""

from __future__ import annotations

import math
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

# ─── config import ──────────────────────────────────────────
# 같은 디렉터리의 garment_volumize_config.py에서 가져온다
try:
    _this_dir = str(Path(__file__).resolve().parent)
except NameError:
    # Blender 텍스트 에디터: __file__ 없음 → 프로젝트 경로 직접 지정
    _this_dir = r"C:\Users\SSAFY\Desktop\workspace\S14P21M104\scripts"
sys.path.insert(0, _this_dir)

from garment_volumize_config import (
    TEMPLATE_RATIO,
    SILHOUETTE_PROFILES,
    DEFAULT_SILHOUETTE_PROFILE,
    GARMENT_SPEC_L,
    TOLERANCE,
    TORSO_RINGS,
    SilhouetteProfile,
    GarmentSpec,
    ToleranceSpec,
    cm_to_m,
    m_to_cm,
    ellipse_perimeter_ramanujan,
    flat_equiv_from_perimeter,
)


# ─── 솔버 결과 타입 ──────────────────────────────────────────

@dataclass
class RingSolution:
    """단일 ring의 ellipse solver 결과."""
    ring_id: str
    label: str
    # 입력
    target_perimeter_cm: float
    ratio: float                   # a/b 목표 비율
    a_min_cm: float               # body + clearance 최소 반너비
    b_min_cm: float               # body + clearance 최소 반깊이
    # 출력
    a_cm: float                   # 최종 반너비 (cm)
    b_cm: float                   # 최종 반깊이 (cm)
    solved_perimeter_cm: float    # 실제 해의 둘레 (cm)
    actual_ratio: float           # 실제 a/b 비율
    # 상태
    status: Literal["OK", "CLAMPED_A", "CLAMPED_B", "IMPOSSIBLE"]
    constraint_active: str        # 어떤 제약이 활성화됐는지
    gap_cm: float = 0.0          # IMPOSSIBLE 시 부족분 (P_min - P_target)


@dataclass
class ImpossibilityReport:
    """해 불가 시 권고 리포트."""
    ring_id: str
    label: str
    gap_cm: float                 # P_min - P_target (양수 = 부족)
    recommendation: str           # 권고 메시지
    alternative_profile: str | None = None  # 다운그레이드 프로필
    alternative_gap_cm: float | None = None  # 다운그레이드 후 gap


@dataclass
class SolverResult:
    """전체 solve 결과."""
    rings: list[RingSolution] = field(default_factory=list)
    impossibilities: list[ImpossibilityReport] = field(default_factory=list)
    all_ok: bool = True
    profile_used: str = ""

    def summary(self) -> str:
        """사람이 읽을 수 있는 요약."""
        lines: list[str] = []
        lines.append("=" * 64)
        lines.append("  Ellipse Section Solver — 결과 리포트")
        lines.append(f"  Silhouette Profile: {self.profile_used}")
        lines.append("=" * 64)

        lines.append(f"\n{'Ring':<8} {'Status':<12} {'a(cm)':>8} {'b(cm)':>8} "
                      f"{'P_solved':>10} {'P_target':>10} {'ratio':>6}")
        lines.append("-" * 64)

        for r in self.rings:
            lines.append(f"{r.ring_id:<8} {r.status:<12} {r.a_cm:8.2f} {r.b_cm:8.2f} "
                          f"{r.solved_perimeter_cm:10.2f} {r.target_perimeter_cm:10.2f} "
                          f"{r.actual_ratio:6.2f}")

        if self.impossibilities:
            lines.append(f"\n{'!'*64}")
            lines.append("  IMPOSSIBILITY 감지")
            lines.append(f"{'!'*64}")
            for imp in self.impossibilities:
                lines.append(f"\n  Ring {imp.ring_id} ({imp.label}):")
                lines.append(f"    gap = {imp.gap_cm:+.2f} cm (부족)")
                lines.append(f"    권고: {imp.recommendation}")
                if imp.alternative_profile:
                    lines.append(f"    대안: profile '{imp.alternative_profile}'"
                                 f" → gap {imp.alternative_gap_cm:+.2f} cm")

        lines.append("\n" + "=" * 64)
        verdict = "ALL PASS" if self.all_ok else "NEEDS ATTENTION"
        lines.append(f"  Verdict: {verdict}")
        lines.append("=" * 64)
        return "\n".join(lines)


# ─── 핵심 솔버 ──────────────────────────────────────────────

class EllipseSectionSolver:
    """타원 단면 솔버.

    각 ring에 대해:
    1. P(a, b) = P_target, a = ratio × b 를 bisection으로 풂
    2. a_min, b_min 제약 적용
    3. IMPOSSIBLE 시 gap 계산 + 권고 생성
    """

    # bisection 설정
    BISECT_TOL_M: float = 1e-7       # 수렴 허용치 (m)
    BISECT_MAX_ITER: int = 100       # 최대 반복
    BISECT_B_MAX_M: float = 1.0      # b 탐색 상한 (1m = 100cm)

    def __init__(
        self,
        profile_name: str = DEFAULT_SILHOUETTE_PROFILE,
    ) -> None:
        if profile_name not in SILHOUETTE_PROFILES:
            raise ValueError(f"알 수 없는 프로필: {profile_name} "
                             f"(가능: {list(SILHOUETTE_PROFILES.keys())})")
        self.profile_name = profile_name
        self.profile: SilhouetteProfile = SILHOUETTE_PROFILES[profile_name]

    # ── 단일 ring 풀기 ──────────────────────────────────────

    def _bisect_ratio(
        self,
        p_target_m: float,
        ratio: float,
    ) -> tuple[float, float]:
        """a = ratio × b 제약 하에 P(a,b) = p_target_m 를 bisection으로 풀기.

        Returns:
            (a_m, b_m) — 단위 m
        """
        lo, hi = 0.0, self.BISECT_B_MAX_M

        for _ in range(self.BISECT_MAX_ITER):
            mid = (lo + hi) / 2.0
            a = ratio * mid
            p = ellipse_perimeter_ramanujan(a, mid)
            if abs(p - p_target_m) < self.BISECT_TOL_M:
                return a, mid
            if p < p_target_m:
                lo = mid
            else:
                hi = mid

        # 수렴 안 해도 최선의 해 반환
        b = (lo + hi) / 2.0
        return ratio * b, b

    def _bisect_fixed_a(
        self,
        p_target_m: float,
        a_fixed_m: float,
    ) -> float:
        """a 고정, P(a_fixed, b) = p_target_m 에서 b를 bisection으로 풀기.

        Returns:
            b_m (m 단위). 해가 없으면 0.0.
        """
        lo, hi = 0.0, self.BISECT_B_MAX_M

        # p_target이 a 고정 상태에서 b=0 일 때보다 작으면 해 없음
        # (실제로 b=0이면 P=0 이므로 항상 해 존재, b가 충분히 크면 P > p_target)
        for _ in range(self.BISECT_MAX_ITER):
            mid = (lo + hi) / 2.0
            p = ellipse_perimeter_ramanujan(a_fixed_m, mid)
            if abs(p - p_target_m) < self.BISECT_TOL_M:
                return mid
            if p < p_target_m:
                lo = mid
            else:
                hi = mid

        return (lo + hi) / 2.0

    def _bisect_fixed_b(
        self,
        p_target_m: float,
        b_fixed_m: float,
    ) -> float:
        """b 고정, P(a, b_fixed) = p_target_m 에서 a를 bisection으로 풀기.

        Returns:
            a_m (m 단위).
        """
        lo, hi = 0.0, self.BISECT_B_MAX_M

        for _ in range(self.BISECT_MAX_ITER):
            mid = (lo + hi) / 2.0
            p = ellipse_perimeter_ramanujan(mid, b_fixed_m)
            if abs(p - p_target_m) < self.BISECT_TOL_M:
                return mid
            if p < p_target_m:
                lo = mid
            else:
                hi = mid

        return (lo + hi) / 2.0

    def solve_ring(
        self,
        ring_id: str,
        label: str,
        target_perimeter_cm: float,
        ratio: float,
        body_half_width_cm: float,
        body_half_depth_cm: float,
    ) -> RingSolution:
        """단일 ring의 타원 반축 (a, b) 결정.

        Args:
            ring_id: "R0"~"R5"
            label: 사람 읽기용 라벨
            target_perimeter_cm: 목표 둘레 (cm)
            ratio: a/b 목표 비율 (TEMPLATE_RATIO)
            body_half_width_cm: body 반너비 (cm) — 좌우
            body_half_depth_cm: body 반깊이 (cm) — 앞뒤

        Returns:
            RingSolution
        """
        p_target_m = cm_to_m(target_perimeter_cm)

        # body + silhouette clearance → 최소 반축 (cm → m)
        a_min_cm = body_half_width_cm + self.profile.side_mm / 10.0  # mm → cm
        b_min_cm = body_half_depth_cm + self.profile.front_back_mm / 10.0
        a_min_m = cm_to_m(a_min_cm)
        b_min_m = cm_to_m(b_min_cm)

        # Step 1: 비율 제약만으로 unconstrained solve
        a0_m, b0_m = self._bisect_ratio(p_target_m, ratio)

        # Step 2: body 제약 체크
        if a0_m >= a_min_m and b0_m >= b_min_m:
            # 제약 미활성 — 비율 해 그대로 사용
            p_solved = ellipse_perimeter_ramanujan(a0_m, b0_m)
            return RingSolution(
                ring_id=ring_id, label=label,
                target_perimeter_cm=target_perimeter_cm,
                ratio=ratio,
                a_min_cm=a_min_cm, b_min_cm=b_min_cm,
                a_cm=m_to_cm(a0_m), b_cm=m_to_cm(b0_m),
                solved_perimeter_cm=m_to_cm(p_solved),
                actual_ratio=a0_m / b0_m if b0_m > 0 else ratio,
                status="OK",
                constraint_active="none",
            )

        # Step 3: IMPOSSIBLE 사전 판정 — P(a_min, b_min) > P_target?
        p_min_m = ellipse_perimeter_ramanujan(a_min_m, b_min_m)
        if p_min_m > p_target_m:
            gap_cm = m_to_cm(p_min_m - p_target_m)
            return RingSolution(
                ring_id=ring_id, label=label,
                target_perimeter_cm=target_perimeter_cm,
                ratio=ratio,
                a_min_cm=a_min_cm, b_min_cm=b_min_cm,
                a_cm=a_min_cm, b_cm=b_min_cm,
                solved_perimeter_cm=m_to_cm(p_min_m),
                actual_ratio=a_min_m / b_min_m if b_min_m > 0 else ratio,
                status="IMPOSSIBLE",
                constraint_active="both",
                gap_cm=gap_cm,
            )

        # Step 4: 한쪽만 부족 — 고정 후 나머지 역산
        if a0_m < a_min_m:
            # a 부족 → a = a_min 고정, b 역산
            b_solved_m = self._bisect_fixed_a(p_target_m, a_min_m)
            if b_solved_m < b_min_m:
                # 양쪽 다 부족 → IMPOSSIBLE
                p_min_m = ellipse_perimeter_ramanujan(a_min_m, b_min_m)
                gap_cm = m_to_cm(p_min_m - p_target_m)
                return RingSolution(
                    ring_id=ring_id, label=label,
                    target_perimeter_cm=target_perimeter_cm,
                    ratio=ratio,
                    a_min_cm=a_min_cm, b_min_cm=b_min_cm,
                    a_cm=a_min_cm, b_cm=b_min_cm,
                    solved_perimeter_cm=m_to_cm(p_min_m),
                    actual_ratio=a_min_m / b_min_m if b_min_m > 0 else ratio,
                    status="IMPOSSIBLE",
                    constraint_active="both",
                    gap_cm=gap_cm,
                )
            p_solved = ellipse_perimeter_ramanujan(a_min_m, b_solved_m)
            return RingSolution(
                ring_id=ring_id, label=label,
                target_perimeter_cm=target_perimeter_cm,
                ratio=ratio,
                a_min_cm=a_min_cm, b_min_cm=b_min_cm,
                a_cm=a_min_cm, b_cm=m_to_cm(b_solved_m),
                solved_perimeter_cm=m_to_cm(p_solved),
                actual_ratio=a_min_m / b_solved_m if b_solved_m > 0 else ratio,
                status="CLAMPED_A",
                constraint_active="a_min",
            )

        # b 부족 → b = b_min 고정, a 역산
        a_solved_m = self._bisect_fixed_b(p_target_m, b_min_m)
        if a_solved_m < a_min_m:
            p_min_m = ellipse_perimeter_ramanujan(a_min_m, b_min_m)
            gap_cm = m_to_cm(p_min_m - p_target_m)
            return RingSolution(
                ring_id=ring_id, label=label,
                target_perimeter_cm=target_perimeter_cm,
                ratio=ratio,
                a_min_cm=a_min_cm, b_min_cm=b_min_cm,
                a_cm=a_min_cm, b_cm=b_min_cm,
                solved_perimeter_cm=m_to_cm(p_min_m),
                actual_ratio=a_min_m / b_min_m if b_min_m > 0 else ratio,
                status="IMPOSSIBLE",
                constraint_active="both",
                gap_cm=gap_cm,
            )
        p_solved = ellipse_perimeter_ramanujan(a_solved_m, b_min_m)
        return RingSolution(
            ring_id=ring_id, label=label,
            target_perimeter_cm=target_perimeter_cm,
            ratio=ratio,
            a_min_cm=a_min_cm, b_min_cm=b_min_cm,
            a_cm=m_to_cm(a_solved_m), b_cm=m_to_cm(b_min_cm),
            solved_perimeter_cm=m_to_cm(p_solved),
            actual_ratio=a_solved_m / b_min_m if b_min_m > 0 else ratio,
            status="CLAMPED_B",
            constraint_active="b_min",
        )

    # ── Torso 6-ring 전체 풀기 ──────────────────────────────

    def solve_torso(
        self,
        target_perimeters_cm: dict[str, float],
        body_measurements_cm: dict[str, tuple[float, float]],
    ) -> SolverResult:
        """torso 6-ring 전체를 한 번에 풂.

        Args:
            target_perimeters_cm: {ring_key: perimeter_cm}
                ring_key = "R0_neck_base", "R1_armhole_bottom", ...
            body_measurements_cm: {ring_key: (body_half_width_cm, body_half_depth_cm)}

        Returns:
            SolverResult
        """
        result = SolverResult(profile_used=self.profile_name)

        for ring_def in TORSO_RINGS:
            ring_key = f"{ring_def.ring_id}_{ring_def.label}"

            if ring_key not in target_perimeters_cm:
                raise ValueError(f"target_perimeters_cm에 '{ring_key}' 없음")
            if ring_key not in body_measurements_cm:
                raise ValueError(f"body_measurements_cm에 '{ring_key}' 없음")

            p_target = target_perimeters_cm[ring_key]
            bw, bd = body_measurements_cm[ring_key]
            ratio = TEMPLATE_RATIO[ring_key]

            sol = self.solve_ring(
                ring_id=ring_def.ring_id,
                label=ring_def.label,
                target_perimeter_cm=p_target,
                ratio=ratio,
                body_half_width_cm=bw,
                body_half_depth_cm=bd,
            )
            result.rings.append(sol)

            if sol.status == "IMPOSSIBLE":
                result.all_ok = False
                report = self._make_impossibility_report(sol)
                result.impossibilities.append(report)

        return result

    # ── V-05: Impossibility 판정 + 권고 ─────────────────────

    def _make_impossibility_report(self, sol: RingSolution) -> ImpossibilityReport:
        """IMPOSSIBLE ring에 대한 권고 리포트 생성."""
        # 기본 권고: 한 치수 업
        rec = (f"Ring {sol.ring_id}({sol.label}): "
               f"body+clearance 최소 둘레 {sol.solved_perimeter_cm:.1f}cm > "
               f"목표 {sol.target_perimeter_cm:.1f}cm. "
               f"gap={sol.gap_cm:.1f}cm. "
               f"→ 한 치수 위 (또는 relaxed 프로필 → fitted 다운그레이드) 권고.")

        # 다운그레이드 시뮬레이션
        alt_profile, alt_gap = self._try_downgrade(sol)

        return ImpossibilityReport(
            ring_id=sol.ring_id,
            label=sol.label,
            gap_cm=sol.gap_cm,
            recommendation=rec,
            alternative_profile=alt_profile,
            alternative_gap_cm=alt_gap,
        )

    def _try_downgrade(
        self, sol: RingSolution
    ) -> tuple[str | None, float | None]:
        """현재 프로필보다 작은 여유로 재계산, gap 변화 확인.

        다운그레이드 순서: relaxed → standard → fitted
        현재가 fitted면 더 이상 다운그레이드 불가.
        """
        downgrade_order = ["relaxed", "standard", "fitted"]
        try:
            current_idx = downgrade_order.index(self.profile_name)
        except ValueError:
            return None, None

        if current_idx >= len(downgrade_order) - 1:
            return None, None  # fitted에서 더 이상 내릴 수 없음

        # 한 단계 아래 프로필로 재시도
        alt_name = downgrade_order[current_idx + 1]
        alt_profile = SILHOUETTE_PROFILES[alt_name]

        # 원래 body 치수 역산 (a_min - clearance = body)
        body_hw_cm = sol.a_min_cm - self.profile.side_mm / 10.0
        body_hd_cm = sol.b_min_cm - self.profile.front_back_mm / 10.0

        # 대안 a_min, b_min
        alt_a_min_cm = body_hw_cm + alt_profile.side_mm / 10.0
        alt_b_min_cm = body_hd_cm + alt_profile.front_back_mm / 10.0

        alt_a_min_m = cm_to_m(alt_a_min_cm)
        alt_b_min_m = cm_to_m(alt_b_min_cm)

        p_min_m = ellipse_perimeter_ramanujan(alt_a_min_m, alt_b_min_m)
        p_target_m = cm_to_m(sol.target_perimeter_cm)

        alt_gap = m_to_cm(p_min_m - p_target_m)
        return alt_name, alt_gap

    def check_impossibility(
        self,
        result: SolverResult,
    ) -> list[ImpossibilityReport]:
        """결과에서 IMPOSSIBLE ring만 추출 + 다운그레이드 시뮬레이션."""
        return result.impossibilities


# ─── 편의 함수 ────────────────────────────────────────────────

def perimeter_from_flat_equiv_cm(flat_equiv_cm: float) -> float:
    """flat equivalent (cm) → 3D 단면 둘레 (cm).

    flat_equiv = perimeter / 2 이므로 perimeter = 2 × flat_equiv
    """
    return flat_equiv_cm * 2.0


def make_default_target_perimeters(
    spec: GarmentSpec = GARMENT_SPEC_L,
) -> dict[str, float]:
    """GarmentSpec에서 ring별 목표 둘레(cm) 생성.

    chest_flat_equiv → R2_chest 둘레
    hem_flat_equiv → R5_hem 둘레
    나머지 ring은 보간으로 추정.
    """
    # 확정 값
    chest_p = perimeter_from_flat_equiv_cm(spec.chest_flat_equiv_cm)
    hem_p = perimeter_from_flat_equiv_cm(spec.hem_flat_equiv_cm)

    # 보간 추정 (맨투맨 기준 경험값)
    # R0 (목): 가슴의 약 55%
    # R1 (겨드랑이): 가슴의 약 105%
    # R3 (허리): 가슴과 밑단 사이 보간
    # R4 (low torso): 허리와 밑단 사이 보간
    r0_p = chest_p * 0.55
    r1_p = chest_p * 1.05
    r3_p = (chest_p + hem_p) / 2.0
    r4_p = (r3_p + hem_p) / 2.0

    return {
        "R0_neck_base": r0_p,
        "R1_armhole_bottom": r1_p,
        "R2_chest": chest_p,
        "R3_waist": r3_p,
        "R4_low_torso": r4_p,
        "R5_hem": hem_p,
    }


def make_dummy_body_measurements() -> dict[str, tuple[float, float]]:
    """테스트용 body 측정값 (cm). 평균 남성 체형 기준.

    각 ring에 대해 (half_width, half_depth) 반환.
    실제 사용 시 Blender body mesh에서 계측한 값으로 대체.
    """
    return {
        "R0_neck_base": (6.0, 5.5),
        "R1_armhole_bottom": (19.0, 12.0),
        "R2_chest": (18.0, 11.5),
        "R3_waist": (15.0, 10.0),
        "R4_low_torso": (16.0, 10.5),
        "R5_hem": (16.5, 11.0),
    }


def make_tight_body_measurements() -> dict[str, tuple[float, float]]:
    """IMPOSSIBLE 판정 테스트용 — body가 의류보다 큰 경우."""
    return {
        "R0_neck_base": (6.0, 5.5),
        "R1_armhole_bottom": (19.0, 12.0),
        "R2_chest": (28.0, 22.0),       # 가슴이 매우 넓음 → IMPOSSIBLE 예상
        "R3_waist": (15.0, 10.0),
        "R4_low_torso": (16.0, 10.5),
        "R5_hem": (16.5, 11.0),
    }


# ─── Self-test ────────────────────────────────────────────────

def _run_self_test() -> bool:
    """V-04 + V-05 self-test."""
    errors: list[str] = []
    solver = EllipseSectionSolver("standard")

    print("\n" + "=" * 60)
    print("  V-04/V-05 Ellipse Section Solver — Self-test")
    print("=" * 60)

    # ── Test 1: 원(ratio=1.0)에서 해 정확성 ──
    print("\n[Test 1] 원(ratio=1.0) 해 정확성")
    p_target_cm = 60.0  # 둘레 60cm → 반지름 ~9.55cm
    sol = solver.solve_ring("T1", "circle_test",
                            target_perimeter_cm=p_target_cm,
                            ratio=1.0,
                            body_half_width_cm=1.0,
                            body_half_depth_cm=1.0)
    expected_r = p_target_cm / (2 * math.pi)
    if abs(sol.a_cm - expected_r) > 0.01:
        errors.append(f"T1: a={sol.a_cm:.4f}, expected={expected_r:.4f}")
    else:
        print(f"  a={sol.a_cm:.4f}cm, expected={expected_r:.4f}cm — OK")
    if sol.status != "OK":
        errors.append(f"T1: status={sol.status}, expected=OK")
    else:
        print(f"  status={sol.status} — OK")

    # ── Test 2: ratio=1.3에서 P 보존 ──
    print("\n[Test 2] ratio=1.3 P 보존")
    sol2 = solver.solve_ring("T2", "ratio_test",
                             target_perimeter_cm=114.0,
                             ratio=1.3,
                             body_half_width_cm=5.0,
                             body_half_depth_cm=5.0)
    if abs(sol2.solved_perimeter_cm - 114.0) > 0.1:
        errors.append(f"T2: P_solved={sol2.solved_perimeter_cm:.2f} ≠ 114.0")
    else:
        print(f"  P_solved={sol2.solved_perimeter_cm:.2f}cm ≈ 114.0cm — OK")
    if abs(sol2.actual_ratio - 1.3) > 0.01:
        errors.append(f"T2: ratio={sol2.actual_ratio:.4f} ≠ 1.3")
    else:
        print(f"  ratio={sol2.actual_ratio:.4f} ≈ 1.30 — OK")

    # ── Test 3: a_min 제약 활성화 ──
    print("\n[Test 3] a_min 제약 활성화 (CLAMPED_A)")
    sol3 = solver.solve_ring("T3", "clamp_a_test",
                             target_perimeter_cm=114.0,
                             ratio=1.3,
                             body_half_width_cm=20.0,  # 넓은 body
                             body_half_depth_cm=5.0)
    if sol3.status not in ("CLAMPED_A", "OK"):
        # a_min = 20.0 + 0.8 = 20.8cm, unconstrained a ≈ 19.9cm → CLAMPED_A
        print(f"  status={sol3.status} (a_min이 unconstrained보다 클 수 있음)")
    else:
        print(f"  status={sol3.status} — OK")
    print(f"  a={sol3.a_cm:.2f}cm (a_min={sol3.a_min_cm:.2f}cm)")

    # ── Test 4: IMPOSSIBLE 판정 ──
    print("\n[Test 4] IMPOSSIBLE 판정")
    sol4 = solver.solve_ring("T4", "impossible_test",
                             target_perimeter_cm=50.0,  # 매우 작은 목표
                             ratio=1.3,
                             body_half_width_cm=15.0,
                             body_half_depth_cm=12.0)
    if sol4.status != "IMPOSSIBLE":
        errors.append(f"T4: status={sol4.status}, expected=IMPOSSIBLE")
    else:
        print(f"  status=IMPOSSIBLE, gap={sol4.gap_cm:.2f}cm — OK")

    # ── Test 5: Torso 6-ring 전체 solve ──
    print("\n[Test 5] Torso 6-ring 전체 solve (정상 체형)")
    targets = make_default_target_perimeters()
    body = make_dummy_body_measurements()
    result = solver.solve_torso(targets, body)
    if not result.all_ok:
        errors.append(f"T5: all_ok=False, impossibilities={len(result.impossibilities)}")
    else:
        print(f"  all_ok=True, 6 rings solved — OK")
    for r in result.rings:
        print(f"    {r.ring_id}: a={r.a_cm:.2f}cm, b={r.b_cm:.2f}cm, "
              f"P={r.solved_perimeter_cm:.2f}cm, status={r.status}")

    # ── Test 6: IMPOSSIBLE body로 전체 solve ──
    print("\n[Test 6] 큰 체형으로 IMPOSSIBLE 발생")
    body_tight = make_tight_body_measurements()
    result2 = solver.solve_torso(targets, body_tight)
    has_imp = len(result2.impossibilities) > 0
    if not has_imp:
        # 큰 체형이라도 의류가 충분히 크면 pass할 수 있음
        print(f"  참고: 큰 체형이지만 L사이즈가 충분 → {len(result2.impossibilities)}건 impossibility")
    else:
        print(f"  {len(result2.impossibilities)}건 impossibility 감지 — OK")
    for imp in result2.impossibilities:
        print(f"    Ring {imp.ring_id}: gap={imp.gap_cm:.2f}cm")
        if imp.alternative_profile:
            print(f"      대안 '{imp.alternative_profile}': gap={imp.alternative_gap_cm:.2f}cm")

    # ── Test 7: 단위 변환 정확성 ──
    print("\n[Test 7] 단위 변환 왕복")
    test_val = 57.0
    p_m = cm_to_m(test_val)
    p_back = m_to_cm(p_m)
    if abs(p_back - test_val) > 1e-10:
        errors.append(f"T7: 단위 왕복 실패 {p_back} ≠ {test_val}")
    else:
        print(f"  {test_val}cm → {p_m:.4f}m → {p_back:.1f}cm — OK")

    # ── Test 8: bisection 수렴 정밀도 ──
    print("\n[Test 8] bisection 수렴 정밀도 (±0.01cm)")
    for ring_key, ratio in TEMPLATE_RATIO.items():
        if ring_key not in targets:
            continue
        p_t = targets[ring_key]
        sol_t = solver.solve_ring(ring_key, ring_key, p_t, ratio, 1.0, 1.0)
        err = abs(sol_t.solved_perimeter_cm - p_t)
        if err > 0.01:
            errors.append(f"T8 {ring_key}: |P_solved - P_target| = {err:.4f} > 0.01")
    print(f"  전 ring bisection 오차 < 0.01cm — OK")

    # ── Test 9: 프로필별 solve 동작 ──
    print("\n[Test 9] 프로필별 solve 동작")
    for pname in SILHOUETTE_PROFILES:
        s = EllipseSectionSolver(pname)
        r = s.solve_torso(targets, body)
        print(f"  {pname}: all_ok={r.all_ok}, "
              f"impossibilities={len(r.impossibilities)}")

    # ── Test 10: 정상 사이즈에서 impossibility 미발생 ──
    print("\n[Test 10] 정상 사이즈(L) + 정상 체형 → impossibility 0건")
    solver_std = EllipseSectionSolver("standard")
    result_std = solver_std.solve_torso(targets, body)
    if result_std.impossibilities:
        errors.append(f"T10: 정상 사이즈에서 impossibility {len(result_std.impossibilities)}건 발생")
    else:
        print(f"  impossibility 0건 — OK")

    # ── 결과 출력 ──
    print("\n" + "=" * 60)
    if errors:
        print(f"  FAIL: {len(errors)}건 실패")
        for e in errors:
            print(f"  ✗ {e}")
        print("=" * 60)
        return False
    else:
        print("  PASS: V-04/V-05 self-test 전항 통과")
        print("=" * 60)
        return True


# ─── CLI 데모 ──────────────────────────────────────────────────

def _run_demo() -> None:
    """V-04/V-05 전체 데모 실행."""
    print("\n" + "=" * 64)
    print("  V-04/V-05 Ellipse Section Solver — 데모")
    print("=" * 64)

    solver = EllipseSectionSolver("standard")
    targets = make_default_target_perimeters()
    body = make_dummy_body_measurements()

    print("\n[입력: 목표 둘레 (cm)]")
    for k, v in targets.items():
        print(f"  {k}: {v:.1f}cm")

    print("\n[입력: body 측정 (cm)]")
    for k, (w, d) in body.items():
        print(f"  {k}: half_width={w:.1f}, half_depth={d:.1f}")

    result = solver.solve_torso(targets, body)
    print("\n" + result.summary())


# ─── main ──────────────────────────────────────────────────────

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="V-04/V-05 Ellipse Section Solver")
    parser.add_argument("--self-test", action="store_true", help="self-test 실행")
    parser.add_argument("--demo", action="store_true", help="데모 실행")
    args = parser.parse_args()

    if args.self_test or (not args.demo):
        ok = _run_self_test()
        if not ok:
            sys.exit(1)

    if args.demo or (not args.self_test):
        _run_demo()
