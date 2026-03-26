"""
V-06: Arc-Length 기반 Vertex 재배치 (Sectional Solve)

V-01~03 프록시 케이지 + V-04/05 타원 솔버를 합류하여
cage ring 정점을 목표 타원 위로 arc-length 보존 재배치한다.

알고리즘 요약:
  1. 각 ring의 현재 정점 arc-length 비율 s ∈ [0,1) 계산
  2. seam landmark 4개 (idx 0/8/16/24) → 타원 cardinal point 고정
  3. 4구간 piecewise linear arc-length 재매핑
  4. 타원 LUT에서 θ 역산 → 목표 좌표 이동

Blender 실행: 텍스트 에디터에서 Alt+P
CLI 테스트:   python scripts/blender_sectional_solve.py [--self-test]

입력:
  - cage_torso 메시 (blender_proxy_cage.py 산출)
  - cage_report.json (body 계측 + ring 계측)
  - garment_volumize_config.py (계약)
  - ellipse_section_solver.py (솔버)

출력:
  - cage_torso 정점 이동 (in-place)
  - scripts/sectional_solve_report.json (검증 리포트)
"""

from __future__ import annotations

import json
import math
import sys
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any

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

# ── Blender 텍스트 에디터 경로 문제 해결 ──────────────────────
SCRIPTS_DIR = r"C:\Users\SSAFY\Desktop\workspace\S14P21M104\scripts"
_RESOLVED_DIR: Path | None = None


def _find_scripts_dirs() -> list[Path]:
    """파일이 있을 수 있는 디렉토리 후보 목록."""
    dirs: list[Path] = []
    if _RESOLVED_DIR:
        dirs.append(_RESOLVED_DIR)
    if SCRIPTS_DIR:
        dirs.append(Path(SCRIPTS_DIR))
    try:
        d = Path(__file__).resolve().parent
        if len(d.parts) > 2:
            dirs.append(d)
    except NameError:
        pass
    if IN_BLENDER:
        if bpy.data.filepath:
            blend_dir = Path(bpy.data.filepath).parent
            dirs.append(blend_dir / "scripts")
            dirs.append(blend_dir)
        for txt in bpy.data.texts:
            fp = txt.filepath
            if fp:
                try:
                    txt_dir = Path(bpy.path.abspath(fp)).resolve().parent
                    if len(txt_dir.parts) > 2:
                        dirs.append(txt_dir)
                except Exception:
                    pass
    dirs.append(Path.cwd() / "scripts")
    dirs.append(Path.cwd())
    return dirs


def _resolve_path(filename: str) -> Path:
    """파일 경로를 확정. 존재하면 그 경로, 없으면 캐싱된 디렉토리 기반."""
    global _RESOLVED_DIR
    candidates = [d / filename for d in _find_scripts_dirs()]
    for p in candidates:
        if p.exists():
            _RESOLVED_DIR = p.parent
            return p
    if _RESOLVED_DIR:
        return _RESOLVED_DIR / filename
    if SCRIPTS_DIR:
        return Path(SCRIPTS_DIR) / filename
    raise FileNotFoundError(f"{filename} 를 찾을 수 없습니다. SCRIPTS_DIR 확인.")


def _find_file(filename: str) -> Path | None:
    try:
        return _resolve_path(filename)
    except FileNotFoundError:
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
# 순수 수학 유틸리티 (Blender 불필요)
# ═══════════════════════════════════════════════════════════════

N_ARC_SAMPLES = 4096  # 타원 LUT 해상도


def ellipse_arc_table(a: float, b: float, n: int = N_ARC_SAMPLES):
    """타원의 누적 arc-length LUT.

    매개변수화 (CW from front):
        x(θ) = a sin θ       →  θ=0: front(-Y), θ=π/2: right(+X)
        y(θ) = -b cos θ

    Returns:
        thetas  (n+1,): [0, 2π]
        cum_arc (n+1,): 누적 arc-length [0, total]
    """
    thetas = np.linspace(0, 2 * np.pi, n + 1)
    dt = thetas[1] - thetas[0]
    ds = np.sqrt((a * np.cos(thetas)) ** 2 + (b * np.sin(thetas)) ** 2) * dt
    cum = np.zeros(n + 1)
    cum[1:] = np.cumsum(ds[1:])
    return thetas, cum


def arc_frac_to_theta(
    thetas: np.ndarray, cum_arc: np.ndarray, s: float,
) -> float:
    """arc-length 비율 s ∈ [0,1) → θ. 이분 탐색 + 선형 보간."""
    target = s * cum_arc[-1]
    idx = int(np.searchsorted(cum_arc, target))
    idx = max(1, min(idx, len(cum_arc) - 1))
    a0, a1 = cum_arc[idx - 1], cum_arc[idx]
    t0, t1 = thetas[idx - 1], thetas[idx]
    t = (target - a0) / (a1 - a0) if abs(a1 - a0) > 1e-15 else 0.5
    return t0 + t * (t1 - t0)


def ellipse_pt(a: float, b: float, theta: float, cx: float, cy: float):
    """타원 위 θ → 2D 좌표. (cx + a sinθ, cy - b cosθ)"""
    return np.array([cx + a * math.sin(theta), cy - b * math.cos(theta)])


def seam_arc_fracs(a: float, b: float) -> np.ndarray:
    """타원에서 cardinal seam 4점의 arc-length 비율.

    Returns: [0, s_right, s_back, s_left]
    """
    thetas, cum = ellipse_arc_table(a, b)
    total = cum[-1]
    out = np.zeros(4)
    for i, st in enumerate([0.0, math.pi / 2, math.pi, 3 * math.pi / 2]):
        idx = int(np.searchsorted(thetas, st))
        idx = max(1, min(idx, len(thetas) - 1))
        t0, t1 = thetas[idx - 1], thetas[idx]
        a0, a1 = cum[idx - 1], cum[idx]
        t = (st - t0) / (t1 - t0) if abs(t1 - t0) > 1e-15 else 0.5
        out[i] = (a0 + t * (a1 - a0)) / total if total > 0 else 0.0
    return out


def ring_arc_fracs(ring_2d: np.ndarray) -> np.ndarray:
    """Ring 정점의 누적 arc-length 비율 [0, 1).

    ring_2d: (N, 2), vertex 0 = center_front (s=0)
    """
    n = len(ring_2d)
    seg = np.array([
        np.linalg.norm(ring_2d[(i + 1) % n] - ring_2d[i]) for i in range(n)
    ])
    cum = np.zeros(n)
    for i in range(1, n):
        cum[i] = cum[i - 1] + seg[i - 1]
    total = cum[-1] + seg[-1]
    return cum / total if total > 1e-12 else cum


def piecewise_remap(
    s: float, src: np.ndarray, dst: np.ndarray,
) -> float:
    """4-segment piecewise linear remap.

    src/dst: (4,) — seam arc-fracs [0, s1, s2, s3]
    """
    sc = list(src) + [1.0]
    dc = list(dst) + [1.0]
    for i in range(4):
        lo, hi = sc[i], sc[i + 1]
        if lo <= s < hi or (i == 3 and s >= lo):
            span = hi - lo
            t = (s - lo) / span if span > 1e-12 else 0.0
            return dc[i] + t * (dc[i + 1] - dc[i])
    return 0.0


def check_angular_order(ring_2d: np.ndarray, cx: float, cy: float) -> int:
    """각도 순서 역전 횟수. 0이면 정상."""
    n = len(ring_2d)
    dx = ring_2d[:, 0] - cx
    dy = ring_2d[:, 1] - cy
    angles = np.arctan2(dx, -dy) % (2 * np.pi)

    reversals = 0
    for i in range(n):
        j = (i + 1) % n
        diff = (angles[j] - angles[i]) % (2 * np.pi)
        if diff > np.pi:
            reversals += 1
    return reversals


def ring_perimeter(ring_2d: np.ndarray) -> float:
    """닫힌 ring의 둘레."""
    n = len(ring_2d)
    return sum(
        np.linalg.norm(ring_2d[(i + 1) % n] - ring_2d[i]) for i in range(n)
    )


# ═══════════════════════════════════════════════════════════════
# 단일 Ring 재배치
# ═══════════════════════════════════════════════════════════════

SEAM_THETAS = [0.0, math.pi / 2, math.pi, 3 * math.pi / 2]


@dataclass
class RingResult:
    ring_id: str
    label: str
    a_cm: float
    b_cm: float
    solver_status: str
    old_perimeter_cm: float
    new_perimeter_cm: float
    target_perimeter_cm: float
    seam_preserved: bool
    reversals: int
    max_displacement_cm: float


def relocate_ring(
    current_2d: np.ndarray,   # (N, 2) m
    a_m: float,
    b_m: float,
    cx_m: float,
    cy_m: float,
    n_verts: int,
) -> tuple[np.ndarray, int, bool, float]:
    """Ring 정점을 목표 타원으로 재배치.

    Returns:
        new_2d      (N, 2) m
        reversals   역전 횟수
        seam_ok     seam cardinal 보존 여부
        max_disp_m  최대 이동 거리 (m)
    """
    q = n_verts // 4
    seam_idx = [0, q, 2 * q, 3 * q]

    # 현재 arc-length 비율
    s_cur = ring_arc_fracs(current_2d)
    seam_cur = np.array([s_cur[si] for si in seam_idx])

    # 목표 ellipse seam 비율
    seam_tgt = seam_arc_fracs(a_m, b_m)

    # 목표 ellipse LUT
    lut_t, lut_a = ellipse_arc_table(a_m, b_m)

    new_2d = np.zeros_like(current_2d)

    for j in range(n_verts):
        if j in seam_idx:
            si = seam_idx.index(j)
            new_2d[j] = ellipse_pt(a_m, b_m, SEAM_THETAS[si], cx_m, cy_m)
        else:
            s_t = piecewise_remap(s_cur[j], seam_cur, seam_tgt)
            theta = arc_frac_to_theta(lut_t, lut_a, s_t)
            new_2d[j] = ellipse_pt(a_m, b_m, theta, cx_m, cy_m)

    # 검증
    reversals = check_angular_order(new_2d, cx_m, cy_m)

    seam_ok = True
    for si_idx, vi in enumerate(seam_idx):
        expected = ellipse_pt(a_m, b_m, SEAM_THETAS[si_idx], cx_m, cy_m)
        err = np.linalg.norm(new_2d[vi] - expected)
        if err * 100 > 0.01:  # > 0.01cm
            seam_ok = False

    max_disp = float(np.max(np.linalg.norm(new_2d - current_2d, axis=1)))

    return new_2d, reversals, seam_ok, max_disp


# ═══════════════════════════════════════════════════════════════
# Blender 메인
# ═══════════════════════════════════════════════════════════════

def main() -> None:
    """Blender 내에서 cage_torso 정점을 타원 재배치한다."""
    if not IN_BLENDER:
        raise RuntimeError("이 함수는 Blender 내에서만 실행할 수 있습니다.")

    print("\n" + "=" * 64)
    print("  V-06: Arc-Length 기반 Vertex 재배치")
    print("=" * 64)

    # ── 의존 모듈 로드 ──
    print("\n[로드]")
    CFG = _exec_file("garment_volumize_config.py")
    SOL = _exec_file("ellipse_section_solver.py")
    cage_report = _load_json("cage_report.json")

    cm_to_m_fn = CFG["cm_to_m"]
    m_to_cm_fn = CFG["m_to_cm"]
    TORSO_VPR_L = CFG["TORSO_VERTS_PER_RING"]
    TORSO_RC_L = CFG["TORSO_RING_COUNT"]
    TORSO_RINGS_L = CFG["TORSO_RINGS"]

    SolverClass = SOL["EllipseSectionSolver"]

    # ── cage_torso 확인 ──
    cage_obj = bpy.data.objects.get("cage_torso")
    if cage_obj is None:
        raise RuntimeError("cage_torso 없음 — blender_proxy_cage.py 먼저 실행")

    n_v = len(cage_obj.data.vertices)
    expected_v = TORSO_RC_L * TORSO_VPR_L
    if n_v != expected_v:
        raise RuntimeError(f"cage_torso verts {n_v} ≠ expected {expected_v}")
    print(f"\n  cage_torso: {n_v} verts ({TORSO_RC_L} × {TORSO_VPR_L})")

    # ── Solver 입력 준비 (cage_report에서) ──
    print(f"\n[Step 1] Solver 입력 준비")

    torso_data = cage_report["torso_rings"]
    label_map = {r.ring_id: r.label for r in TORSO_RINGS_L}
    ring_ids = ["R0", "R1", "R2", "R3", "R4", "R5"]

    target_peri: dict[str, float] = {}
    body_meas: dict[str, tuple[float, float]] = {}
    ring_centers: dict[str, tuple[float, float]] = {}
    ring_z: dict[str, float] = {}

    for rd in torso_data:
        rid = rd["ring_id"]
        label = label_map.get(rid, "unknown")
        key = f"{rid}_{label}"

        target_peri[key] = rd["garment_perimeter_cm"]
        bw = rd.get("body_half_width_cm", 0.0)
        bd = rd.get("body_half_depth_cm", 0.0)
        if bw < 1.0 or bd < 1.0:
            print(f"  ⚠ {rid}: body 계측 누락 또는 비정상 (bw={bw:.1f}, bd={bd:.1f}cm)"
                  f" — solver가 body 제약 없이 ratio 해만 사용")
        body_meas[key] = (bw, bd)
        ring_centers[rid] = (
            rd.get("garment_center_x_cm", 0.0),
            rd.get("garment_center_y_cm", 0.0),
        )
        ring_z[rid] = rd["z_height_cm"]

    for k, v in target_peri.items():
        print(f"    {k}: P_target = {v:.1f} cm")

    # ── Ellipse Solve ──
    print(f"\n[Step 2] Ellipse Solve")
    solver = SolverClass("standard")
    result = solver.solve_torso(target_peri, body_meas)
    print(result.summary())

    if not result.all_ok:
        print("  ⚠ IMPOSSIBLE ring 존재 — clamped 값으로 진행")

    # ── Arc-Length 재배치 ──
    print(f"\n[Step 3] Arc-Length 재배치")

    mat = cage_obj.matrix_world
    mat_inv = mat.inverted()

    report_rings: list[dict[str, Any]] = []
    total_reversals = 0

    for ri, rid in enumerate(ring_ids):
        sol = result.rings[ri]
        label = label_map.get(rid, "unknown")

        a_m = cm_to_m_fn(sol.a_cm)
        b_m = cm_to_m_fn(sol.b_cm)
        cx_m = cm_to_m_fn(ring_centers[rid][0])
        cy_m = cm_to_m_fn(ring_centers[rid][1])
        z_m = cm_to_m_fn(ring_z[rid])

        # 현재 ring vertices (world → 2D)
        base = ri * TORSO_VPR_L
        cur_world = np.array([
            (mat @ cage_obj.data.vertices[base + j].co).to_tuple()
            for j in range(TORSO_VPR_L)
        ])
        cur_2d = cur_world[:, :2]
        old_peri = ring_perimeter(cur_2d)

        # 재배치
        new_2d, reversals, seam_ok, max_disp = relocate_ring(
            cur_2d, a_m, b_m, cx_m, cy_m, TORSO_VPR_L,
        )
        new_peri = ring_perimeter(new_2d)
        total_reversals += reversals

        # vertex 이동 (world → local)
        for j in range(TORSO_VPR_L):
            world_pt = Vector((new_2d[j, 0], new_2d[j, 1], z_m))
            local_pt = mat_inv @ world_pt
            cage_obj.data.vertices[base + j].co = local_pt

        status_str = "OK" if reversals == 0 else f"REVERSAL({reversals})"
        seam_str = "PRESERVED" if seam_ok else "DRIFT"

        rr = {
            "ring_id": rid,
            "label": label,
            "solver_status": sol.status,
            "a_cm": round(sol.a_cm, 2),
            "b_cm": round(sol.b_cm, 2),
            "old_perimeter_cm": round(m_to_cm_fn(old_peri), 2),
            "new_perimeter_cm": round(m_to_cm_fn(new_peri), 2),
            "target_perimeter_cm": round(sol.target_perimeter_cm, 2),
            "seam_preserved": seam_ok,
            "reversals": reversals,
            "max_displacement_cm": round(m_to_cm_fn(max_disp), 2),
        }
        report_rings.append(rr)

        print(f"    {rid} ({label:15s}): a={sol.a_cm:6.2f} b={sol.b_cm:6.2f} "
              f"P={m_to_cm_fn(new_peri):7.2f} → {sol.target_perimeter_cm:7.2f} "
              f"| {status_str} {seam_str} disp={m_to_cm_fn(max_disp):.2f}cm")

    # mesh 갱신
    cage_obj.data.update()

    # ── Seam 위치 보존 검증 ──
    print(f"\n[Step 4] Seam 위치 보존 검증")

    seam_verification: dict[str, Any] = {}
    q = TORSO_VPR_L // 4
    seam_names = ["SL_center_front", "SL_side_seam_R", "SL_center_back", "SL_side_seam_L"]

    for ri, rid in enumerate(ring_ids):
        sol = result.rings[ri]
        a_m = cm_to_m_fn(sol.a_cm)
        b_m = cm_to_m_fn(sol.b_cm)
        cx_m = cm_to_m_fn(ring_centers[rid][0])
        cy_m = cm_to_m_fn(ring_centers[rid][1])
        z_m = cm_to_m_fn(ring_z[rid])

        base = ri * TORSO_VPR_L
        seam_checks = {}
        for si, sname in enumerate(seam_names):
            vi = base + si * q
            actual = mat @ cage_obj.data.vertices[vi].co
            expected = ellipse_pt(a_m, b_m, SEAM_THETAS[si], cx_m, cy_m)
            err_cm = math.sqrt(
                (actual.x - expected[0]) ** 2 + (actual.y - expected[1]) ** 2
            ) * 100
            seam_checks[sname] = {
                "actual_x_cm": round(actual.x * 100, 2),
                "actual_y_cm": round(actual.y * 100, 2),
                "expected_x_cm": round(expected[0] * 100, 2),
                "expected_y_cm": round(expected[1] * 100, 2),
                "error_cm": round(err_cm, 4),
                "pass": err_cm < 0.05,
            }

        all_pass = all(c["pass"] for c in seam_checks.values())
        seam_verification[rid] = {"seam_checks": seam_checks, "all_pass": all_pass}
        status = "PASS" if all_pass else "FAIL"
        print(f"    {rid}: {status}")

    # ── 리포트 저장 ──
    print(f"\n[Step 5] 리포트 저장")

    full_report = {
        "version": "V-06",
        "solver_profile": "standard",
        "total_reversals": total_reversals,
        "all_seams_preserved": all(
            sv["all_pass"] for sv in seam_verification.values()
        ),
        "rings": report_rings,
        "seam_verification": seam_verification,
    }

    rp = _resolve_path("sectional_solve_report.json")

    rp.write_text(json.dumps(full_report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"  저장: {rp}")

    # ── 최종 요약 ──
    seam_all_ok = full_report["all_seams_preserved"]
    print(f"\n{'=' * 64}")
    print(f"  V-06 완료")
    print(f"{'=' * 64}")
    print(f"  총 역전: {total_reversals}건 {'✓' if total_reversals == 0 else '✗'}")
    print(f"  Seam 보존: {'ALL PASS ✓' if seam_all_ok else 'FAIL ✗'}")
    for rr in report_rings:
        print(f"    {rr['ring_id']}: P_new={rr['new_perimeter_cm']:.2f} "
              f"P_target={rr['target_perimeter_cm']:.2f} "
              f"Δ={abs(rr['new_perimeter_cm'] - rr['target_perimeter_cm']):.2f}cm "
              f"disp_max={rr['max_displacement_cm']:.2f}cm")
    print(f"\n  다음: V-07 Cage → Dense Mesh Transfer (Surface Deform)")
    print(f"{'=' * 64}\n")


# ═══════════════════════════════════════════════════════════════
# Self-Test (Blender 불필요)
# ═══════════════════════════════════════════════════════════════

def _run_self_test() -> bool:
    """V-06 핵심 수학 자가 검증."""
    errors: list[str] = []

    print("\n" + "=" * 60)
    print("  V-06 Arc-Length Sectional Solve — Self-test")
    print("=" * 60)

    # ── T1: 원(a==b) arc-length LUT 정확성 ──
    print("\n[T1] 원(a=b=0.1m) arc-length LUT")
    r = 0.1  # 10cm
    _, cum = ellipse_arc_table(r, r)
    total = cum[-1]
    expected_total = 2 * math.pi * r
    err_pct = abs(total - expected_total) / expected_total * 100
    if err_pct > 0.01:
        errors.append(f"T1: LUT 총 arc-length {total:.6f} vs 이론 {expected_total:.6f} "
                       f"(err {err_pct:.4f}%)")
    else:
        print(f"  total={total:.6f}, expected={expected_total:.6f}, err={err_pct:.6f}% — OK")

    # ── T2: 원에서 seam arc-fracs = [0, 0.25, 0.5, 0.75] ──
    print("\n[T2] 원 seam fracs = [0, 0.25, 0.5, 0.75]")
    fracs = seam_arc_fracs(r, r)
    expected_fracs = np.array([0.0, 0.25, 0.50, 0.75])
    max_frac_err = np.max(np.abs(fracs - expected_fracs))
    if max_frac_err > 0.001:
        errors.append(f"T2: seam fracs max err {max_frac_err:.6f}")
    else:
        print(f"  fracs={fracs}, max_err={max_frac_err:.6f} — OK")

    # ── T3: 타원(a≠b)에서 seam fracs 합리성 ──
    print("\n[T3] 타원(a=0.2, b=0.1) seam fracs 비대칭 확인")
    a, b = 0.2, 0.1
    fracs_e = seam_arc_fracs(a, b)
    # a > b → right/left 구간이 짧고, front/back 구간이 김
    # s_right < 0.25, s_back ≈ 0.5, s_left > 0.75
    if fracs_e[1] >= 0.25:
        errors.append(f"T3: s_right={fracs_e[1]:.4f} >= 0.25 (비대칭 불충분)")
    else:
        print(f"  fracs={fracs_e} — s_right<0.25 ✓")

    # ── T4: ellipse_pt cardinal 좌표 ──
    print("\n[T4] ellipse_pt cardinal points")
    cx, cy = 0.01, -0.02
    pt_front = ellipse_pt(a, b, 0.0, cx, cy)
    pt_right = ellipse_pt(a, b, math.pi / 2, cx, cy)
    pt_back = ellipse_pt(a, b, math.pi, cx, cy)
    pt_left = ellipse_pt(a, b, 3 * math.pi / 2, cx, cy)

    checks = [
        ("front", pt_front, np.array([cx, cy - b])),
        ("right", pt_right, np.array([cx + a, cy])),
        ("back", pt_back, np.array([cx, cy + b])),
        ("left", pt_left, np.array([cx - a, cy])),
    ]
    for name, actual, exp in checks:
        err = np.linalg.norm(actual - exp)
        if err > 1e-10:
            errors.append(f"T4: {name} err={err:.2e}")
    print(f"  front={pt_front}, right={pt_right} — OK")

    # ── T5: arc_frac_to_theta 왕복 ──
    print("\n[T5] arc_frac_to_theta 왕복 (s → θ → s)")
    thetas_t, arcs_t = ellipse_arc_table(a, b)
    for s_test in [0.0, 0.1, 0.25, 0.5, 0.75, 0.99]:
        theta_out = arc_frac_to_theta(thetas_t, arcs_t, s_test)
        # θ → s 역산
        idx = int(np.searchsorted(thetas_t, theta_out))
        idx = max(1, min(idx, len(thetas_t) - 1))
        t0, t1 = thetas_t[idx - 1], thetas_t[idx]
        a0, a1 = arcs_t[idx - 1], arcs_t[idx]
        t = (theta_out - t0) / (t1 - t0) if abs(t1 - t0) > 1e-15 else 0.5
        arc_val = a0 + t * (a1 - a0)
        s_back = arc_val / arcs_t[-1] if arcs_t[-1] > 0 else 0.0
        if abs(s_back - s_test) > 0.001:
            errors.append(f"T5: s={s_test} → θ={theta_out:.4f} → s={s_back:.4f}")
    print(f"  s→θ→s 왕복 오차 < 0.001 — OK")

    # ── T6: ring_arc_fracs 32-vert 원형 ring ──
    print("\n[T6] ring_arc_fracs on 32-vert circle")
    angles = np.linspace(0, 2 * np.pi, 32, endpoint=False)
    circle_ring = np.column_stack([r * np.sin(angles), -r * np.cos(angles)])
    fracs_ring = ring_arc_fracs(circle_ring)
    expected_ring_fracs = np.arange(32) / 32.0
    max_ring_err = np.max(np.abs(fracs_ring - expected_ring_fracs))
    if max_ring_err > 0.001:
        errors.append(f"T6: ring_arc_fracs max err {max_ring_err:.6f}")
    else:
        print(f"  max err = {max_ring_err:.6f} — OK")

    # ── T7: piecewise_remap identity (원형 → 원형) ──
    print("\n[T7] piecewise_remap identity (src==dst)")
    src_s = np.array([0.0, 0.25, 0.5, 0.75])
    dst_s = np.array([0.0, 0.25, 0.5, 0.75])
    for s_test in [0.0, 0.1, 0.25, 0.5, 0.75, 0.99]:
        out = piecewise_remap(s_test, src_s, dst_s)
        if abs(out - s_test) > 1e-10:
            errors.append(f"T7: identity remap s={s_test} → {out}")
    print(f"  identity remap 오차 < 1e-10 — OK")

    # ── T8: piecewise_remap 비대칭 ──
    print("\n[T8] piecewise_remap with asymmetric seams")
    src8 = np.array([0.0, 0.25, 0.50, 0.75])
    dst8 = np.array([0.0, 0.20, 0.50, 0.80])
    # s=0.125 (midpoint of [0, 0.25]) → midpoint of [0, 0.20] = 0.10
    out8 = piecewise_remap(0.125, src8, dst8)
    if abs(out8 - 0.10) > 0.001:
        errors.append(f"T8: piecewise s=0.125 → {out8:.4f} ≠ 0.10")
    else:
        print(f"  s=0.125 → {out8:.4f} ≈ 0.10 — OK")

    # ── T9: relocate_ring on circle → ellipse (역전 0) ──
    print("\n[T9] relocate_ring: circle(r=10cm) → ellipse(a=15, b=10cm)")
    r_cm = 0.10   # 10cm in m
    a_tgt, b_tgt = 0.15, 0.10
    cx_t, cy_t = 0.0, 0.0
    n = 32

    # 현재 ring: 원형
    angs = np.linspace(0, 2 * np.pi, n, endpoint=False)
    cur = np.column_stack([r_cm * np.sin(angs), -r_cm * np.cos(angs)])

    new_2d, revs, seam_ok, max_d = relocate_ring(cur, a_tgt, b_tgt, cx_t, cy_t, n)
    if revs != 0:
        errors.append(f"T9: {revs} reversals")
    if not seam_ok:
        errors.append("T9: seam not preserved")
    # seam idx 0 should be at (0, -b_tgt) = (0, -0.10)
    err_front = np.linalg.norm(new_2d[0] - np.array([0, -b_tgt]))
    if err_front > 1e-6:
        errors.append(f"T9: front seam err {err_front:.2e}")
    # seam idx 8 should be at (a_tgt, 0) = (0.15, 0)
    err_right = np.linalg.norm(new_2d[8] - np.array([a_tgt, 0]))
    if err_right > 1e-6:
        errors.append(f"T9: right seam err {err_right:.2e}")
    print(f"  reversals={revs}, seam_ok={seam_ok}, "
          f"max_disp={max_d*100:.2f}cm — {'OK' if revs == 0 and seam_ok else 'FAIL'}")

    # ── T10: relocate_ring on ellipse → different ellipse ──
    print("\n[T10] relocate_ring: ellipse(a=12, b=8) → ellipse(a=18, b=12)")
    a1, b1 = 0.12, 0.08
    a2, b2 = 0.18, 0.12
    cur10 = np.column_stack([
        a1 * np.sin(np.linspace(0, 2*np.pi, n, endpoint=False)),
        -b1 * np.cos(np.linspace(0, 2*np.pi, n, endpoint=False)),
    ])
    new10, revs10, seam10, disp10 = relocate_ring(cur10, a2, b2, 0, 0, n)
    if revs10 != 0:
        errors.append(f"T10: {revs10} reversals")
    new_peri = ring_perimeter(new10)
    # Ramanujan 검증
    h = ((a2 - b2) / (a2 + b2)) ** 2
    ram_peri = math.pi * (a2 + b2) * (1 + 3 * h / (10 + math.sqrt(4 - 3 * h)))
    peri_err_pct = abs(new_peri - ram_peri) / ram_peri * 100
    print(f"  reversals={revs10}, P_new={new_peri*100:.2f}cm, "
          f"P_ramanujan={ram_peri*100:.2f}cm, err={peri_err_pct:.2f}% — "
          f"{'OK' if peri_err_pct < 1.0 else 'WARN'}")

    # ── T11: check_angular_order 정상 ring ──
    print("\n[T11] check_angular_order: 정상 ring 역전 0")
    rev11 = check_angular_order(cur, 0.0, 0.0)
    if rev11 != 0:
        errors.append(f"T11: 정상 ring에서 {rev11} reversals")
    else:
        print(f"  reversals={rev11} — OK")

    # ── T12: seam landmark 순서 역전 0건 (원→타원) ──
    print("\n[T12] seam landmark 순서 역전 0건 (T9 결과 재검증)")
    # 4 seam 지점의 각도가 0 < π/2 < π < 3π/2 순서인지
    seam_angles = []
    for si in [0, 8, 16, 24]:
        dx = new_2d[si, 0] - cx_t
        dy = new_2d[si, 1] - cy_t
        ang = math.atan2(dx, -dy) % (2 * math.pi)
        seam_angles.append(ang)
    monotonic = all(seam_angles[i] < seam_angles[i + 1] for i in range(3))
    if not monotonic:
        errors.append(f"T12: seam angles not monotonic: {seam_angles}")
    else:
        print(f"  seam angles: {[f'{a:.4f}' for a in seam_angles]} — monotonic ✓")

    # ── 결과 ──
    print("\n" + "=" * 60)
    if errors:
        print(f"  FAIL: {len(errors)}건")
        for e in errors:
            print(f"  ✗ {e}")
        print("=" * 60)
        return False
    else:
        print("  PASS: V-06 self-test 12항목 전수 통과")
        print("=" * 60)
        return True


# ═══════════════════════════════════════════════════════════════
# CLI / 진입점
# ═══════════════════════════════════════════════════════════════

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="V-06 Arc-Length Sectional Solve")
    parser.add_argument("--self-test", action="store_true", help="수학 self-test (Blender 불필요)")
    args = parser.parse_args()

    if args.self_test:
        ok = _run_self_test()
        sys.exit(0 if ok else 1)
    elif IN_BLENDER:
        main()
    else:
        print("  Blender 외부 — --self-test 옵션을 사용하세요")
        ok = _run_self_test()
        sys.exit(0 if ok else 1)
elif IN_BLENDER:
    main()
