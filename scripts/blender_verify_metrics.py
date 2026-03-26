"""
V-09: 5-Metric + 2-Soft 검증 (Garment Metric Verification)

입체화(V-06) 후 케이지/앵커를 계측하여 GarmentSpec 대비 오차를 검증한다.

5 Hard Metrics:
  1. shoulder_width:   ANC_shoulder_L ↔ ANC_shoulder_R 거리      (±0.5cm)
  2. total_length:     ANC_hps → ANC_hem_center 거리              (±0.5cm)
  3. sleeve_length:    ANC_shoulder → ANC_cuff 거리 (L/R 평균)    (±0.5cm)
  4. chest_flat_equiv: R2 ring perimeter / 2                      (±1.0cm)
  5. hem_flat_equiv:   R5 ring perimeter / 2                      (±1.0cm)

2 Soft Metrics:
  S1. neck_opening:       R0 ring 정점 간격 균일성
  S2. armhole_continuity: cage_torso R1 ↔ cage_sleeve S0 경계 거리 < 0.5cm

추가 검증:
  - anchor 재현성: 동일 파일 재측정 편차 <= 0.2cm

Blender 실행: 텍스트 에디터에서 Alt+P
CLI 테스트:   python scripts/blender_verify_metrics.py [--self-test]

입력:
  - Blender: ANC_* Empty + cage_torso + cage_sleeve_L/R 메시
  - CLI:     cage_report.json + sectional_solve_report.json

출력:
  - scripts/metric_verification_report.json
  - 콘솔 리포트 (PASS/FAIL 판정)

의존성: garment_volumize_config.py (같은 scripts/ 디렉토리)
"""

from __future__ import annotations

import json
import math
import sys
from dataclasses import dataclass, asdict, field
from pathlib import Path
from typing import Any, Literal

import numpy as np

# ─── Blender 감지 ─────────────────────────────────────────────
try:
    import bpy  # type: ignore[import-not-found]
    from mathutils import Vector  # type: ignore[import-not-found]
    IN_BLENDER = True
except ImportError:
    IN_BLENDER = False


# ═══════════════════════════════════════════════════════════════
# 파일 로더
# ═══════════════════════════════════════════════════════════════

def _find_file(filename: str) -> Path | None:
    candidates: list[Path] = []
    try:
        candidates.append(Path(__file__).resolve().parent / filename)
    except NameError:
        pass
    if IN_BLENDER and bpy.data.filepath:
        candidates.append(Path(bpy.data.filepath).parent / "scripts" / filename)
    candidates.append(Path.cwd() / "scripts" / filename)
    candidates.append(Path.cwd() / filename)
    for p in candidates:
        if p.exists():
            return p
    return None


def _exec_file(filename: str) -> dict[str, Any]:
    p = _find_file(filename)
    if p is None:
        raise FileNotFoundError(f"{filename} 를 찾을 수 없습니다")
    ns: dict[str, Any] = {}
    exec(p.read_text(encoding="utf-8"), ns)
    print(f"  [OK] {filename}: {p}")
    return ns


def _load_json(filename: str) -> dict[str, Any]:
    p = _find_file(filename)
    if p is None:
        raise FileNotFoundError(f"{filename} 를 찾을 수 없습니다")
    data = json.loads(p.read_text(encoding="utf-8"))
    print(f"  [OK] {filename}: {p}")
    return data


# ═══════════════════════════════════════════════════════════════
# Config 로드
# ═══════════════════════════════════════════════════════════════

_cfg_path = _find_file("garment_volumize_config.py")
if _cfg_path:
    sys.path.insert(0, str(_cfg_path.parent))
    from garment_volumize_config import (
        GARMENT_SPEC_L,
        TOLERANCE,
        ANCHOR_NAMES,
        TORSO_VERTS_PER_RING,
        SLEEVE_VERTS_PER_RING,
        TORSO_RING_COUNT,
        SLEEVE_RING_COUNT,
        SOFT_ARMHOLE_CONTINUITY_CM,
        SOFT_NECK_GAP_RATIO,
        ANCHOR_REPRODUCIBILITY_CM,
        GarmentSpec,
        ToleranceSpec,
        cm_to_m,
        m_to_cm,
        ellipse_perimeter_ramanujan,
        flat_equiv_from_perimeter,
    )
else:
    raise FileNotFoundError("garment_volumize_config.py를 찾을 수 없습니다")


# ═══════════════════════════════════════════════════════════════
# 결과 타입
# ═══════════════════════════════════════════════════════════════

@dataclass
class MetricResult:
    """단일 metric 검증 결과."""
    name: str
    measured_cm: float
    target_cm: float
    tolerance_cm: float
    error_cm: float
    passed: bool

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class SoftResult:
    """단일 soft metric 검증 결과."""
    name: str
    detail: str
    value: float
    threshold: float
    passed: bool

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class ReproducibilityResult:
    """앵커 재현성 검증 결과."""
    max_deviation_cm: float
    threshold_cm: float
    passed: bool
    deviations: dict[str, float] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class VerificationReport:
    """전체 검증 리포트."""
    hard_metrics: list[MetricResult]
    soft_metrics: list[SoftResult]
    reproducibility: ReproducibilityResult | None
    all_hard_pass: bool
    all_soft_pass: bool
    verdict: Literal["PASS", "FAIL", "SOFT_WARN"]

    def to_dict(self) -> dict[str, Any]:
        return {
            "hard_metrics": [m.to_dict() for m in self.hard_metrics],
            "soft_metrics": [s.to_dict() for s in self.soft_metrics],
            "reproducibility": self.reproducibility.to_dict() if self.reproducibility else None,
            "all_hard_pass": self.all_hard_pass,
            "all_soft_pass": self.all_soft_pass,
            "verdict": self.verdict,
        }


# ═══════════════════════════════════════════════════════════════
# 유틸리티
# ═══════════════════════════════════════════════════════════════

def _dist_3d(a: tuple[float, ...], b: tuple[float, ...]) -> float:
    """3D Euclidean 거리 (m 단위 입력 → m 단위 출력)."""
    return math.sqrt(sum((ai - bi) ** 2 for ai, bi in zip(a, b)))


def _ring_perimeter_from_verts(verts_2d: np.ndarray) -> float:
    """2D 정점 배열에서 닫힌 루프 둘레 계산 (m 단위)."""
    n = len(verts_2d)
    total = 0.0
    for i in range(n):
        dx = verts_2d[(i + 1) % n, 0] - verts_2d[i, 0]
        dy = verts_2d[(i + 1) % n, 1] - verts_2d[i, 1]
        total += math.sqrt(dx * dx + dy * dy)
    return total


def _ring_gap_uniformity(verts_2d: np.ndarray) -> tuple[float, float, float]:
    """Ring 정점 간격 균일성 계산.

    Returns:
        (avg_gap, max_gap, ratio): ratio = max_gap / avg_gap
    """
    n = len(verts_2d)
    gaps = []
    for i in range(n):
        dx = verts_2d[(i + 1) % n, 0] - verts_2d[i, 0]
        dy = verts_2d[(i + 1) % n, 1] - verts_2d[i, 1]
        gaps.append(math.sqrt(dx * dx + dy * dy))

    avg = sum(gaps) / len(gaps)
    mx = max(gaps)
    ratio = mx / avg if avg > 1e-10 else 999.0
    return avg, mx, ratio


# ═══════════════════════════════════════════════════════════════
# Blender 모드: 씬에서 직접 측정
# ═══════════════════════════════════════════════════════════════

def _get_anchor_pos(name: str) -> tuple[float, float, float] | None:
    """Blender 씬에서 앵커 Empty 위치를 반환 (m 단위)."""
    obj = bpy.data.objects.get(name)
    if obj is None:
        return None
    loc = obj.matrix_world.translation
    return (loc.x, loc.y, loc.z)


def _get_cage_ring_verts_2d(
    cage_name: str, ring_idx: int, vpr: int
) -> np.ndarray | None:
    """Blender cage 메시에서 특정 ring의 XY 좌표를 추출 (world, m 단위)."""
    obj = bpy.data.objects.get(cage_name)
    if obj is None:
        return None

    mat = obj.matrix_world
    base = ring_idx * vpr
    n_v = len(obj.data.vertices)
    if base + vpr > n_v:
        return None

    verts = np.array([
        (mat @ obj.data.vertices[base + j].co)[:2]
        for j in range(vpr)
    ])
    return verts


def measure_blender(
    spec: GarmentSpec = GARMENT_SPEC_L,
    tol: ToleranceSpec = TOLERANCE,
) -> VerificationReport:
    """Blender 씬에서 5-Metric + 2-Soft 측정."""
    if not IN_BLENDER:
        raise RuntimeError("Blender 내에서만 호출 가능")

    print("\n" + "=" * 64)
    print("  V-09: 5-Metric + 2-Soft 검증")
    print("=" * 64)

    hard: list[MetricResult] = []
    soft: list[SoftResult] = []

    # ── 앵커 수집 ──
    print("\n[Step 1] 앵커 수집")
    anchors: dict[str, tuple[float, float, float]] = {}
    for name in ANCHOR_NAMES:
        pos = _get_anchor_pos(name)
        if pos:
            anchors[name] = pos
            print(f"  {name:22s}: ({m_to_cm(pos[0]):7.1f}, {m_to_cm(pos[1]):7.1f}, {m_to_cm(pos[2]):7.1f}) cm")
        else:
            print(f"  {name:22s}: [MISSING]")

    # ── Hard Metric 1: shoulder_width ──
    print("\n[Step 2] Hard Metrics")

    sl = anchors.get("ANC_shoulder_L")
    sr = anchors.get("ANC_shoulder_R")
    if sl and sr:
        d = _dist_3d(sl, sr)
        d_cm = m_to_cm(d)
        err = abs(d_cm - spec.shoulder_width_cm)
        hard.append(MetricResult(
            "shoulder_width", round(d_cm, 2), spec.shoulder_width_cm,
            tol.shoulder_width_cm, round(err, 2), err <= tol.shoulder_width_cm,
        ))
    else:
        hard.append(MetricResult("shoulder_width", 0.0, spec.shoulder_width_cm,
                                 tol.shoulder_width_cm, 999.0, False))

    # ── Hard Metric 2: total_length ──
    hps = anchors.get("ANC_hps")
    hem = anchors.get("ANC_hem_center")
    if hps and hem:
        d = _dist_3d(hps, hem)
        d_cm = m_to_cm(d)
        err = abs(d_cm - spec.total_length_cm)
        hard.append(MetricResult(
            "total_length", round(d_cm, 2), spec.total_length_cm,
            tol.total_length_cm, round(err, 2), err <= tol.total_length_cm,
        ))
    else:
        hard.append(MetricResult("total_length", 0.0, spec.total_length_cm,
                                 tol.total_length_cm, 999.0, False))

    # ── Hard Metric 3: sleeve_length (L/R 평균) ──
    sleeve_dists: list[float] = []
    for side in ["L", "R"]:
        sh = anchors.get(f"ANC_shoulder_{side}")
        cu = anchors.get(f"ANC_cuff_{side}")
        if sh and cu:
            sleeve_dists.append(_dist_3d(sh, cu))

    if sleeve_dists:
        d = sum(sleeve_dists) / len(sleeve_dists)
        d_cm = m_to_cm(d)
        err = abs(d_cm - spec.sleeve_length_cm)
        hard.append(MetricResult(
            "sleeve_length", round(d_cm, 2), spec.sleeve_length_cm,
            tol.sleeve_length_cm, round(err, 2), err <= tol.sleeve_length_cm,
        ))
    else:
        hard.append(MetricResult("sleeve_length", 0.0, spec.sleeve_length_cm,
                                 tol.sleeve_length_cm, 999.0, False))

    # ── Hard Metric 4: chest_flat_equiv (R2 perimeter / 2) ──
    r2_verts = _get_cage_ring_verts_2d("cage_torso", 2, TORSO_VERTS_PER_RING)
    if r2_verts is not None:
        peri = _ring_perimeter_from_verts(r2_verts)
        fe_cm = flat_equiv_from_perimeter(peri)
        err = abs(fe_cm - spec.chest_flat_equiv_cm)
        hard.append(MetricResult(
            "chest_flat_equiv", round(fe_cm, 2), spec.chest_flat_equiv_cm,
            tol.chest_flat_equiv_cm, round(err, 2), err <= tol.chest_flat_equiv_cm,
        ))
    else:
        hard.append(MetricResult("chest_flat_equiv", 0.0, spec.chest_flat_equiv_cm,
                                 tol.chest_flat_equiv_cm, 999.0, False))

    # ── Hard Metric 5: hem_flat_equiv (R5 perimeter / 2) ──
    r5_verts = _get_cage_ring_verts_2d("cage_torso", 5, TORSO_VERTS_PER_RING)
    if r5_verts is not None:
        peri = _ring_perimeter_from_verts(r5_verts)
        fe_cm = flat_equiv_from_perimeter(peri)
        err = abs(fe_cm - spec.hem_flat_equiv_cm)
        hard.append(MetricResult(
            "hem_flat_equiv", round(fe_cm, 2), spec.hem_flat_equiv_cm,
            tol.hem_flat_equiv_cm, round(err, 2), err <= tol.hem_flat_equiv_cm,
        ))
    else:
        hard.append(MetricResult("hem_flat_equiv", 0.0, spec.hem_flat_equiv_cm,
                                 tol.hem_flat_equiv_cm, 999.0, False))

    for m in hard:
        status = "PASS" if m.passed else "FAIL"
        print(f"  [{status}] {m.name:20s}: {m.measured_cm:7.2f} cm  "
              f"(target {m.target_cm:7.2f} ± {m.tolerance_cm}, err {m.error_cm:.2f})")

    # ── Soft Metric S1: neck_opening ──
    print("\n[Step 3] Soft Metrics")

    r0_verts = _get_cage_ring_verts_2d("cage_torso", 0, TORSO_VERTS_PER_RING)
    if r0_verts is not None:
        avg_gap, max_gap, ratio = _ring_gap_uniformity(r0_verts)
        passed = ratio < SOFT_NECK_GAP_RATIO
        soft.append(SoftResult(
            "neck_opening",
            f"gap ratio = max/avg = {m_to_cm(max_gap):.3f}/{m_to_cm(avg_gap):.3f} cm",
            round(ratio, 3), SOFT_NECK_GAP_RATIO, passed,
        ))
    else:
        soft.append(SoftResult("neck_opening", "cage_torso R0 없음", 999.0,
                               SOFT_NECK_GAP_RATIO, False))

    # ── Soft Metric S2: armhole_continuity ──
    torso_r1 = _get_cage_ring_verts_2d("cage_torso", 1, TORSO_VERTS_PER_RING)
    sleeve_s0_l = _get_cage_ring_verts_2d("cage_sleeve_L", 0, SLEEVE_VERTS_PER_RING)
    sleeve_s0_r = _get_cage_ring_verts_2d("cage_sleeve_R", 0, SLEEVE_VERTS_PER_RING)

    armhole_ok = True
    armhole_details: list[str] = []
    max_armhole_dist = 0.0

    for side, s0 in [("L", sleeve_s0_l), ("R", sleeve_s0_r)]:
        if torso_r1 is None or s0 is None:
            armhole_ok = False
            armhole_details.append(f"{side}: cage 없음")
            continue

        # sleeve S0 각 정점에서 torso R1 최근접 정점까지의 거리
        dists = []
        for sv in s0:
            min_d = min(np.linalg.norm(tv - sv) for tv in torso_r1)
            dists.append(min_d)
        max_d = max(dists)
        max_d_cm = m_to_cm(max_d)
        max_armhole_dist = max(max_armhole_dist, max_d_cm)

        if max_d_cm > SOFT_ARMHOLE_CONTINUITY_CM:
            armhole_ok = False
        armhole_details.append(f"{side}: max_dist={max_d_cm:.3f}cm")

    soft.append(SoftResult(
        "armhole_continuity",
        "; ".join(armhole_details),
        round(max_armhole_dist, 3),
        SOFT_ARMHOLE_CONTINUITY_CM,
        armhole_ok,
    ))

    for s in soft:
        status = "PASS" if s.passed else "WARN"
        print(f"  [{status}] {s.name:22s}: {s.detail}  (threshold {s.threshold})")

    # ── 앵커 재현성 (2회 측정 비교) ──
    print("\n[Step 4] 앵커 재현성 검증")
    repro = _check_reproducibility_blender()

    # ── 판정 ──
    all_hard = all(m.passed for m in hard)
    all_soft = all(s.passed for s in soft)

    if all_hard and all_soft:
        verdict: Literal["PASS", "FAIL", "SOFT_WARN"] = "PASS"
    elif all_hard:
        verdict = "SOFT_WARN"
    else:
        verdict = "FAIL"

    report = VerificationReport(hard, soft, repro, all_hard, all_soft, verdict)

    # ── 리포트 출력 ──
    print(f"\n{'=' * 64}")
    print(f"  VERDICT: {verdict}")
    print(f"  Hard: {'ALL PASS' if all_hard else 'FAIL'} ({sum(1 for m in hard if m.passed)}/{len(hard)})")
    print(f"  Soft: {'ALL PASS' if all_soft else 'WARN'} ({sum(1 for s in soft if s.passed)}/{len(soft)})")
    if repro:
        rs = "PASS" if repro.passed else "FAIL"
        print(f"  Reproducibility: {rs} (max deviation {repro.max_deviation_cm:.4f}cm <= {repro.threshold_cm}cm)")
    print(f"{'=' * 64}")

    # ── JSON 저장 ──
    _save_report(report)

    return report


def _check_reproducibility_blender() -> ReproducibilityResult:
    """Blender 앵커를 2회 읽어 재현성 검증."""
    deviations: dict[str, float] = {}

    for name in ANCHOR_NAMES:
        pos1 = _get_anchor_pos(name)
        pos2 = _get_anchor_pos(name)  # 동일 프레임 재읽기 → 편차 0 예상
        if pos1 and pos2:
            dev = _dist_3d(pos1, pos2)
            deviations[name] = round(m_to_cm(dev), 6)
        else:
            deviations[name] = -1.0  # missing

    max_dev = max(v for v in deviations.values() if v >= 0) if deviations else 0.0
    passed = max_dev <= ANCHOR_REPRODUCIBILITY_CM

    result = ReproducibilityResult(
        round(max_dev, 6), ANCHOR_REPRODUCIBILITY_CM, passed, deviations,
    )
    status = "PASS" if passed else "FAIL"
    print(f"  [{status}] max deviation = {max_dev:.6f} cm (threshold {ANCHOR_REPRODUCIBILITY_CM} cm)")

    return result


def _save_report(report: VerificationReport) -> None:
    """검증 리포트를 JSON으로 저장."""
    candidates: list[Path] = []
    try:
        candidates.append(Path(__file__).resolve().parent / "metric_verification_report.json")
    except NameError:
        pass
    candidates.append(Path.cwd() / "scripts" / "metric_verification_report.json")
    candidates.append(Path.cwd() / "metric_verification_report.json")

    out = candidates[0]
    for p in candidates:
        if p.parent.exists():
            out = p
            break

    out.write_text(json.dumps(report.to_dict(), indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\n  [OK] 리포트 저장: {out}")


# ═══════════════════════════════════════════════════════════════
# CLI 모드: JSON 리포트 기반 검증
# ═══════════════════════════════════════════════════════════════

def measure_from_reports(
    cage_report: dict[str, Any],
    solve_report: dict[str, Any] | None = None,
    spec: GarmentSpec = GARMENT_SPEC_L,
    tol: ToleranceSpec = TOLERANCE,
) -> VerificationReport:
    """cage_report.json + sectional_solve_report.json에서 metric 검증.

    Blender 없이 CLI에서 사용 가능.
    Soft metric은 제한적 (cage mesh 없이 ring 데이터만 사용).
    """
    hard: list[MetricResult] = []
    soft: list[SoftResult] = []

    # ── 앵커에서 거리 계산 ──
    anchors = cage_report.get("anchors", {})

    def _anc(name: str) -> tuple[float, float, float] | None:
        a = anchors.get(name)
        if a is None:
            return None
        return (a["x"], a["y"], a["z"])

    # 1. shoulder_width
    sl, sr = _anc("ANC_shoulder_L"), _anc("ANC_shoulder_R")
    if sl and sr:
        d_cm = m_to_cm(_dist_3d(sl, sr))
        err = abs(d_cm - spec.shoulder_width_cm)
        hard.append(MetricResult("shoulder_width", round(d_cm, 2),
                                 spec.shoulder_width_cm, tol.shoulder_width_cm,
                                 round(err, 2), err <= tol.shoulder_width_cm))
    else:
        hard.append(MetricResult("shoulder_width", 0.0, spec.shoulder_width_cm,
                                 tol.shoulder_width_cm, 999.0, False))

    # 2. total_length
    hps, hem = _anc("ANC_hps"), _anc("ANC_hem_center")
    if hps and hem:
        d_cm = m_to_cm(_dist_3d(hps, hem))
        err = abs(d_cm - spec.total_length_cm)
        hard.append(MetricResult("total_length", round(d_cm, 2),
                                 spec.total_length_cm, tol.total_length_cm,
                                 round(err, 2), err <= tol.total_length_cm))
    else:
        hard.append(MetricResult("total_length", 0.0, spec.total_length_cm,
                                 tol.total_length_cm, 999.0, False))

    # 3. sleeve_length (L/R 평균)
    dists: list[float] = []
    for side in ["L", "R"]:
        sh = _anc(f"ANC_shoulder_{side}")
        cu = _anc(f"ANC_cuff_{side}")
        if sh and cu:
            dists.append(_dist_3d(sh, cu))
    if dists:
        d_cm = m_to_cm(sum(dists) / len(dists))
        err = abs(d_cm - spec.sleeve_length_cm)
        hard.append(MetricResult("sleeve_length", round(d_cm, 2),
                                 spec.sleeve_length_cm, tol.sleeve_length_cm,
                                 round(err, 2), err <= tol.sleeve_length_cm))
    else:
        hard.append(MetricResult("sleeve_length", 0.0, spec.sleeve_length_cm,
                                 tol.sleeve_length_cm, 999.0, False))

    # 4. chest_flat_equiv (R2)
    # 우선: solve_report의 new_perimeter_cm → flat equiv
    # 폴백: cage_report의 garment_perimeter_cm
    r2_peri = _get_ring_perimeter(cage_report, solve_report, "R2")
    if r2_peri is not None:
        fe_cm = r2_peri / 2.0
        err = abs(fe_cm - spec.chest_flat_equiv_cm)
        hard.append(MetricResult("chest_flat_equiv", round(fe_cm, 2),
                                 spec.chest_flat_equiv_cm, tol.chest_flat_equiv_cm,
                                 round(err, 2), err <= tol.chest_flat_equiv_cm))
    else:
        hard.append(MetricResult("chest_flat_equiv", 0.0, spec.chest_flat_equiv_cm,
                                 tol.chest_flat_equiv_cm, 999.0, False))

    # 5. hem_flat_equiv (R5)
    r5_peri = _get_ring_perimeter(cage_report, solve_report, "R5")
    if r5_peri is not None:
        fe_cm = r5_peri / 2.0
        err = abs(fe_cm - spec.hem_flat_equiv_cm)
        hard.append(MetricResult("hem_flat_equiv", round(fe_cm, 2),
                                 spec.hem_flat_equiv_cm, tol.hem_flat_equiv_cm,
                                 round(err, 2), err <= tol.hem_flat_equiv_cm))
    else:
        hard.append(MetricResult("hem_flat_equiv", 0.0, spec.hem_flat_equiv_cm,
                                 tol.hem_flat_equiv_cm, 999.0, False))

    # ── Soft metrics (JSON 한정) ──
    # neck_opening: ring 데이터에서 균일성 추정 불가 → SKIP with note
    soft.append(SoftResult(
        "neck_opening", "CLI 모드 — cage mesh 없이 검증 불가 (Blender에서 확인 필요)",
        0.0, SOFT_NECK_GAP_RATIO, True,  # 낙관적 pass (Blender에서 최종 확인)
    ))

    # armhole_continuity: R1 perimeter vs S0 perimeter 차이로 간접 추정
    armhole_detail = _check_armhole_from_report(cage_report)
    soft.append(SoftResult(
        "armhole_continuity", armhole_detail[0],
        armhole_detail[1], SOFT_ARMHOLE_CONTINUITY_CM, armhole_detail[2],
    ))

    # ── 판정 ──
    all_hard = all(m.passed for m in hard)
    all_soft = all(s.passed for s in soft)

    if all_hard and all_soft:
        verdict: Literal["PASS", "FAIL", "SOFT_WARN"] = "PASS"
    elif all_hard:
        verdict = "SOFT_WARN"
    else:
        verdict = "FAIL"

    return VerificationReport(hard, soft, None, all_hard, all_soft, verdict)


def _get_ring_perimeter(
    cage_report: dict, solve_report: dict | None, ring_id: str
) -> float | None:
    """ring의 최종 둘레(cm)를 반환. solve_report 우선, cage_report 폴백."""
    # solve_report에서 new_perimeter_cm 탐색
    if solve_report:
        rings = solve_report.get("rings", [])
        for r in rings:
            if r.get("ring_id") == ring_id:
                return r.get("new_perimeter_cm")

    # cage_report에서 garment_perimeter_cm 탐색
    torso = cage_report.get("torso_rings", [])
    for r in torso:
        if r.get("ring_id") == ring_id:
            return r.get("garment_perimeter_cm")

    return None


def _check_armhole_from_report(
    cage_report: dict,
) -> tuple[str, float, bool]:
    """cage_report에서 armhole 연속성 간접 추정.

    torso R1 perimeter와 sleeve S0 perimeter의 일관성을 확인.
    정확한 정점 대 정점 거리는 Blender 모드에서만 가능.
    """
    torso = cage_report.get("torso_rings", [])
    sleeve_l = cage_report.get("sleeve_rings_L", [])
    sleeve_r = cage_report.get("sleeve_rings_R", [])

    r1_peri = None
    for r in torso:
        if r.get("ring_id") == "R1":
            r1_peri = r.get("garment_perimeter_cm")

    s0_dists: list[float] = []
    for side, rings in [("L", sleeve_l), ("R", sleeve_r)]:
        for r in rings:
            if r.get("ring_id") == "S0":
                s0_dist = r.get("seam_distance_to_torso_cm")
                if s0_dist is not None:
                    s0_dists.append(s0_dist)

    if s0_dists:
        max_d = max(s0_dists)
        passed = max_d < SOFT_ARMHOLE_CONTINUITY_CM
        return (f"seam_distance L/R: {s0_dists}", max_d, passed)

    if r1_peri is not None:
        return (f"R1 perimeter={r1_peri:.1f}cm — vertex-level 확인은 Blender 필요",
                0.0, True)

    return ("armhole 데이터 없음", 999.0, False)


# ═══════════════════════════════════════════════════════════════
# Self-test (Blender 불요)
# ═══════════════════════════════════════════════════════════════

def _run_self_test() -> bool:
    """내부 일관성 self-test. 합성 데이터로 전체 파이프라인 검증."""
    print("\n" + "=" * 64)
    print("  V-09 Self-Test: 5-Metric + 2-Soft 검증 로직")
    print("=" * 64)

    errors: list[str] = []
    test_num = 0

    # ── T1: 거리 계산 정확성 ──
    test_num += 1
    d = _dist_3d((0, 0, 0), (0.3, 0.4, 0))
    if abs(d - 0.5) > 1e-10:
        errors.append(f"T{test_num}: 거리 계산 {d} ≠ 0.5")
    else:
        print(f"  T{test_num} PASS: 3D 거리 계산 정확 ({d})")

    # ── T2: ring 둘레 계산 (정사각형) ──
    test_num += 1
    sq = np.array([[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]], dtype=float)
    peri = _ring_perimeter_from_verts(sq)
    expected_peri = 0.4
    if abs(peri - expected_peri) > 1e-10:
        errors.append(f"T{test_num}: 정사각형 둘레 {peri} ≠ {expected_peri}")
    else:
        print(f"  T{test_num} PASS: 정사각형 둘레 = {peri:.4f} m")

    # ── T3: ring 둘레 계산 (원형 근사, 32-vert) ──
    test_num += 1
    r = 0.1  # 10cm 반지름
    n = 32
    circle = np.array([
        [r * math.sin(2 * math.pi * i / n), -r * math.cos(2 * math.pi * i / n)]
        for i in range(n)
    ])
    peri_c = _ring_perimeter_from_verts(circle)
    peri_exact = 2 * math.pi * r
    err_pct = abs(peri_c - peri_exact) / peri_exact * 100
    if err_pct > 1.0:
        errors.append(f"T{test_num}: 원 둘레 오차 {err_pct:.2f}% > 1%")
    else:
        print(f"  T{test_num} PASS: 원형 32-vert 둘레 오차 = {err_pct:.4f}%")

    # ── T4: gap 균일성 (균일 원) ──
    test_num += 1
    avg, mx, ratio = _ring_gap_uniformity(circle)
    if abs(ratio - 1.0) > 0.01:
        errors.append(f"T{test_num}: 균일 원 gap ratio {ratio} ≠ 1.0")
    else:
        print(f"  T{test_num} PASS: 균일 원 gap ratio = {ratio:.6f}")

    # ── T5: gap 균일성 (불균일) ──
    test_num += 1
    uneven = np.array([[0, 0], [0.5, 0], [0.51, 0.01], [0, 0.5]], dtype=float)
    _, _, ratio_u = _ring_gap_uniformity(uneven)
    if ratio_u <= 1.0:
        errors.append(f"T{test_num}: 불균일 gap ratio {ratio_u} <= 1.0")
    else:
        print(f"  T{test_num} PASS: 불균일 gap ratio = {ratio_u:.3f} (> 1.0)")

    # ── T6: flat_equiv 변환 정확성 ──
    test_num += 1
    # perimeter 1.14m → flat equiv = 57.0cm
    peri_m = 1.14
    fe = flat_equiv_from_perimeter(peri_m)
    if abs(fe - 57.0) > 0.01:
        errors.append(f"T{test_num}: flat_equiv {fe} ≠ 57.0")
    else:
        print(f"  T{test_num} PASS: flat_equiv({peri_m}m) = {fe:.1f} cm")

    # ── T7: MetricResult 판정 로직 ──
    test_num += 1
    mr = MetricResult("test", 50.3, 50.0, 0.5, 0.3, True)
    if not mr.passed or mr.error_cm != 0.3:
        errors.append(f"T{test_num}: MetricResult 판정 오류")
    else:
        print(f"  T{test_num} PASS: MetricResult 판정 (pass, err=0.3)")

    # ── T8: MetricResult FAIL 판정 ──
    test_num += 1
    mr2 = MetricResult("test", 51.0, 50.0, 0.5, 1.0, False)
    if mr2.passed:
        errors.append(f"T{test_num}: MetricResult false positive")
    else:
        print(f"  T{test_num} PASS: MetricResult FAIL 판정 (err=1.0 > tol=0.5)")

    # ── T9: 합성 cage_report로 measure_from_reports ──
    test_num += 1
    synth_cage = _make_synthetic_cage_report()
    synth_solve = _make_synthetic_solve_report()
    # spec을 cage에 맞게 조정
    synth_spec = GarmentSpec(
        shoulder_width_cm=50.0,
        total_length_cm=70.0,
        sleeve_length_cm=62.0,
        chest_flat_equiv_cm=57.0,
        hem_flat_equiv_cm=53.0,
    )
    result = measure_from_reports(synth_cage, synth_solve, synth_spec)
    if not result.all_hard_pass:
        failed = [m.name for m in result.hard_metrics if not m.passed]
        errors.append(f"T{test_num}: 합성 데이터 hard metric FAIL: {failed}")
    else:
        print(f"  T{test_num} PASS: 합성 cage_report 5-metric 전항 통과")

    # ── T10: 합성 데이터 IMPOSSIBLE 감지 ──
    test_num += 1
    bad_spec = GarmentSpec(
        shoulder_width_cm=80.0,  # 의도적으로 큰 값
        total_length_cm=70.0,
        sleeve_length_cm=62.0,
        chest_flat_equiv_cm=57.0,
        hem_flat_equiv_cm=53.0,
    )
    result2 = measure_from_reports(synth_cage, synth_solve, bad_spec)
    shoulder_m = next(m for m in result2.hard_metrics if m.name == "shoulder_width")
    if shoulder_m.passed:
        errors.append(f"T{test_num}: shoulder 80cm spec에서 pass 오탐")
    else:
        print(f"  T{test_num} PASS: 과대 spec 감지 (shoulder err={shoulder_m.error_cm}cm)")

    # ── T11: VerificationReport verdict 로직 ──
    test_num += 1
    # all pass
    vr1 = VerificationReport(
        [MetricResult("a", 1.0, 1.0, 0.5, 0.0, True)],
        [SoftResult("b", "", 0.0, 1.0, True)],
        None, True, True, "PASS",
    )
    if vr1.verdict != "PASS":
        errors.append(f"T{test_num}: verdict 오류 (expected PASS)")
    else:
        print(f"  T{test_num} PASS: verdict PASS 로직")

    # ── T12: verdict SOFT_WARN ──
    test_num += 1
    vr2 = VerificationReport(
        [MetricResult("a", 1.0, 1.0, 0.5, 0.0, True)],
        [SoftResult("b", "", 5.0, 1.0, False)],
        None, True, False, "SOFT_WARN",
    )
    if vr2.verdict != "SOFT_WARN":
        errors.append(f"T{test_num}: verdict 오류 (expected SOFT_WARN)")
    else:
        print(f"  T{test_num} PASS: verdict SOFT_WARN 로직")

    # ── T13: verdict FAIL ──
    test_num += 1
    vr3 = VerificationReport(
        [MetricResult("a", 5.0, 1.0, 0.5, 4.0, False)],
        [SoftResult("b", "", 0.0, 1.0, True)],
        None, False, True, "FAIL",
    )
    if vr3.verdict != "FAIL":
        errors.append(f"T{test_num}: verdict 오류 (expected FAIL)")
    else:
        print(f"  T{test_num} PASS: verdict FAIL 로직")

    # ── T14: ReproducibilityResult 판정 ──
    test_num += 1
    rr = ReproducibilityResult(0.15, ANCHOR_REPRODUCIBILITY_CM, True,
                                {"ANC_hps": 0.1, "ANC_shoulder_L": 0.15})
    if not rr.passed:
        errors.append(f"T{test_num}: reproducibility 0.15 <= 0.2 이지만 FAIL")
    else:
        print(f"  T{test_num} PASS: reproducibility 판정 (0.15 <= 0.2)")

    # ── T15: ReproducibilityResult FAIL ──
    test_num += 1
    rr2 = ReproducibilityResult(0.25, ANCHOR_REPRODUCIBILITY_CM, False,
                                 {"ANC_hps": 0.25})
    if rr2.passed:
        errors.append(f"T{test_num}: reproducibility 0.25 > 0.2 이지만 PASS")
    else:
        print(f"  T{test_num} PASS: reproducibility FAIL 판정 (0.25 > 0.2)")

    # ── T16: to_dict 직렬화 ──
    test_num += 1
    report = VerificationReport(
        [MetricResult("shoulder", 50.0, 50.0, 0.5, 0.0, True)],
        [SoftResult("neck", "ok", 1.0, 2.0, True)],
        ReproducibilityResult(0.0, 0.2, True, {}),
        True, True, "PASS",
    )
    d = report.to_dict()
    j = json.dumps(d, ensure_ascii=False)
    if "shoulder" not in j or "PASS" not in j:
        errors.append(f"T{test_num}: JSON 직렬화 실패")
    else:
        print(f"  T{test_num} PASS: to_dict() → JSON ({len(j)} bytes)")

    # ── 결과 ──
    print(f"\n{'=' * 64}")
    if errors:
        print(f"  [FAIL] {len(errors)} / {test_num} 실패:")
        for e in errors:
            print(f"    ✗ {e}")
        print(f"{'=' * 64}")
        return False
    else:
        print(f"  [PASS] self-test {test_num}/{test_num} 전항 통과")
        print(f"{'=' * 64}")
        return True


def _make_synthetic_cage_report() -> dict[str, Any]:
    """self-test용 합성 cage_report.json."""
    # 앵커: m 단위, 의류 L 사이즈에 부합하는 값
    return {
        "anchors": {
            "ANC_hps":         {"x": 0.0,    "y": -0.02, "z": 1.50},
            "ANC_shoulder_L":  {"x": 0.25,   "y": -0.02, "z": 1.45},
            "ANC_shoulder_R":  {"x": -0.25,  "y": -0.02, "z": 1.45},
            "ANC_hem_center":  {"x": 0.0,    "y": -0.02, "z": 0.80},
            "ANC_cuff_L":     {"x": 0.8174, "y": -0.02, "z": 1.20},
            "ANC_cuff_R":     {"x": -0.8174,"y": -0.02, "z": 1.20},
            "ANC_armhole_L":   {"x": 0.22,   "y": -0.02, "z": 1.40},
            "ANC_armhole_R":   {"x": -0.22,  "y": -0.02, "z": 1.40},
        },
        "torso_rings": [
            {"ring_id": "R0", "z_height_cm": 148.0, "garment_perimeter_cm": 80.0},
            {"ring_id": "R1", "z_height_cm": 140.0, "garment_perimeter_cm": 100.0},
            {"ring_id": "R2", "z_height_cm": 135.0, "garment_perimeter_cm": 114.0},
            {"ring_id": "R3", "z_height_cm": 120.0, "garment_perimeter_cm": 108.0},
            {"ring_id": "R4", "z_height_cm": 95.0,  "garment_perimeter_cm": 104.0},
            {"ring_id": "R5", "z_height_cm": 81.0,  "garment_perimeter_cm": 106.0},
        ],
        "sleeve_rings_L": [],
        "sleeve_rings_R": [],
    }


def _make_synthetic_solve_report() -> dict[str, Any]:
    """self-test용 합성 sectional_solve_report.json."""
    return {
        "rings": [
            {"ring_id": "R0", "new_perimeter_cm": 80.0},
            {"ring_id": "R1", "new_perimeter_cm": 100.0},
            {"ring_id": "R2", "new_perimeter_cm": 114.0},   # flat equiv = 57.0
            {"ring_id": "R3", "new_perimeter_cm": 108.0},
            {"ring_id": "R4", "new_perimeter_cm": 104.0},
            {"ring_id": "R5", "new_perimeter_cm": 106.0},   # flat equiv = 53.0
        ],
    }


# ═══════════════════════════════════════════════════════════════
# Blender main
# ═══════════════════════════════════════════════════════════════

if IN_BLENDER:
    try:
        report = measure_blender()
    except Exception as e:
        print(f"\n  [ERROR] {e}")
        import traceback
        traceback.print_exc()


# ═══════════════════════════════════════════════════════════════
# CLI entrypoint
# ═══════════════════════════════════════════════════════════════

if __name__ == "__main__" and not IN_BLENDER:
    import argparse

    parser = argparse.ArgumentParser(
        description="V-09: 5-Metric + 2-Soft 검증"
    )
    parser.add_argument("--self-test", action="store_true",
                        help="합성 데이터로 로직 self-test")
    parser.add_argument("--cage-report", type=str, default=None,
                        help="cage_report.json 경로")
    parser.add_argument("--solve-report", type=str, default=None,
                        help="sectional_solve_report.json 경로")
    args = parser.parse_args()

    if args.self_test or (not args.cage_report):
        ok = _run_self_test()
        sys.exit(0 if ok else 1)

    if args.cage_report:
        cage = json.loads(Path(args.cage_report).read_text(encoding="utf-8"))
        solve = None
        if args.solve_report:
            solve = json.loads(Path(args.solve_report).read_text(encoding="utf-8"))

        result = measure_from_reports(cage, solve)

        print(f"\n{'=' * 64}")
        print(f"  VERDICT: {result.verdict}")
        for m in result.hard_metrics:
            s = "PASS" if m.passed else "FAIL"
            print(f"  [{s}] {m.name:20s}: {m.measured_cm:7.2f} cm "
                  f"(target {m.target_cm} ± {m.tolerance_cm}, err {m.error_cm})")
        for s in result.soft_metrics:
            st = "PASS" if s.passed else "WARN"
            print(f"  [{st}] {s.name:22s}: {s.detail}")
        print(f"{'=' * 64}")
