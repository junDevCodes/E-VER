"""
V-10: Clearance Ray Test (Body ↔ Garment 관통/밀착 검증)

Solidify 적용 후 garment inner surface 기준으로
body vertex → garment 최소 거리를 계산하고 관통/밀착을 판정한다.

검증 항목:
  1. 관통 (음수 거리) = 0건
  2. very tight (< 0.3cm) < 5% body vertices
  3. 최소/평균/최대 clearance 리포트

Blender 실행: 텍스트 에디터에서 Alt+P
CLI 테스트:   python scripts/blender_verify_fit.py [--self-test]

입력:
  - Blender: rigged_avatar (body), garment 메시
  - garment_volumize_config.py (계약)

출력:
  - scripts/clearance_report.json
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


# ═══════════════════════════════════════════════════════════════
# Config 로드
# ═══════════════════════════════════════════════════════════════

_cfg_path = _find_file("garment_volumize_config.py")
if _cfg_path:
    sys.path.insert(0, str(_cfg_path.parent))
    from garment_volumize_config import (
        CLEARANCE_MIN_CM,
        CLEARANCE_VERY_TIGHT_CM,
        CLEARANCE_VERY_TIGHT_MAX_PCT,
        SOLIDIFY_THICKNESS_MM,
        SOLIDIFY_OFFSET,
        cm_to_m,
        m_to_cm,
    )
else:
    raise FileNotFoundError("garment_volumize_config.py를 찾을 수 없습니다")


# ═══════════════════════════════════════════════════════════════
# 결과 타입
# ═══════════════════════════════════════════════════════════════

@dataclass
class ClearanceResult:
    """Clearance Ray Test 결과."""
    total_body_verts: int
    tested_verts: int              # torso 영역 내 body verts
    penetration_count: int         # 음수 거리 (body가 garment 안에 있음)
    very_tight_count: int          # 0 < distance < VERY_TIGHT_CM
    very_tight_pct: float          # very_tight / tested * 100
    min_clearance_cm: float        # 최소 (음수=관통)
    max_clearance_cm: float
    avg_clearance_cm: float
    median_clearance_cm: float
    # 판정
    penetration_pass: bool         # penetration_count == 0
    very_tight_pass: bool          # very_tight_pct < MAX_PCT
    verdict: Literal["PASS", "FAIL"]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class ClearanceReport:
    """전체 리포트 (본체 + 소매)."""
    torso: ClearanceResult
    sleeve_L: ClearanceResult | None
    sleeve_R: ClearanceResult | None
    overall_verdict: Literal["PASS", "FAIL"]
    config: dict[str, float]

    def to_dict(self) -> dict[str, Any]:
        return {
            "torso": self.torso.to_dict(),
            "sleeve_L": self.sleeve_L.to_dict() if self.sleeve_L else None,
            "sleeve_R": self.sleeve_R.to_dict() if self.sleeve_R else None,
            "overall_verdict": self.overall_verdict,
            "config": self.config,
        }


# ═══════════════════════════════════════════════════════════════
# 핵심 알고리즘: Signed Distance 계산
# ═══════════════════════════════════════════════════════════════

def compute_signed_distances(
    body_verts: np.ndarray,
    garment_verts: np.ndarray,
    garment_normals: np.ndarray,
) -> np.ndarray:
    """Body vertex → garment 최근접점 signed distance 계산.

    Args:
        body_verts:      (N, 3) body vertex 좌표
        garment_verts:   (M, 3) garment vertex 좌표
        garment_normals: (M, 3) garment vertex 법선 (외향)

    Returns:
        (N,) signed distances (m). 양수 = body 바깥(정상), 음수 = 관통.
    """
    from scipy.spatial import cKDTree  # type: ignore[import-untyped]

    tree = cKDTree(garment_verts)
    dists, indices = tree.query(body_verts, k=1)

    # 부호 규약 (garment 법선 = 외향):
    #   body가 garment 안쪽 (정상) → diff · normal < 0 → 부호 반전 → 양수
    #   body가 garment 바깥 (관통) → diff · normal > 0 → 부호 반전 → 음수
    closest_pts = garment_verts[indices]
    closest_normals = garment_normals[indices]
    diff = body_verts - closest_pts
    dots = np.sum(diff * closest_normals, axis=1)
    signs = -np.sign(dots)  # 반전: 안쪽=양수, 바깥=음수

    # sign이 0인 경우 (정확히 표면 위) → 양수 처리
    signs[signs == 0] = 1.0

    return dists * signs


def compute_signed_distances_simple(
    body_verts: np.ndarray,
    garment_verts: np.ndarray,
    garment_normals: np.ndarray,
) -> np.ndarray:
    """scipy 없이 brute-force 최근접 거리 (소규모 데이터용, self-test).

    O(N*M) — 대규모 데이터에는 사용 금지.
    """
    n = len(body_verts)
    signed = np.zeros(n)

    for i in range(n):
        diffs = garment_verts - body_verts[i]
        dists_sq = np.sum(diffs ** 2, axis=1)
        j = np.argmin(dists_sq)

        dist = math.sqrt(dists_sq[j])
        diff_vec = body_verts[i] - garment_verts[j]
        dot = np.dot(diff_vec, garment_normals[j])
        sign = -1.0 if dot >= 0 else 1.0  # 반전: 안쪽=양수, 바깥=음수
        signed[i] = dist * sign

    return signed


def analyze_clearance(
    signed_dists_m: np.ndarray,
    total_body_verts: int,
    very_tight_cm: float = CLEARANCE_VERY_TIGHT_CM,
    very_tight_max_pct: float = CLEARANCE_VERY_TIGHT_MAX_PCT,
) -> ClearanceResult:
    """Signed distance 배열에서 clearance 통계 및 판정."""
    n = len(signed_dists_m)
    if n == 0:
        return ClearanceResult(
            total_body_verts, 0, 0, 0, 0.0,
            0.0, 0.0, 0.0, 0.0, True, True, "PASS",
        )

    dists_cm = signed_dists_m * 100.0  # m → cm

    penetration = int(np.sum(dists_cm < 0))
    very_tight = int(np.sum((dists_cm >= 0) & (dists_cm < very_tight_cm)))
    very_tight_pct = very_tight / n * 100.0 if n > 0 else 0.0

    pen_pass = penetration == 0
    vt_pass = very_tight_pct < very_tight_max_pct
    verdict: Literal["PASS", "FAIL"] = "PASS" if (pen_pass and vt_pass) else "FAIL"

    return ClearanceResult(
        total_body_verts=total_body_verts,
        tested_verts=n,
        penetration_count=penetration,
        very_tight_count=very_tight,
        very_tight_pct=round(very_tight_pct, 2),
        min_clearance_cm=round(float(dists_cm.min()), 4),
        max_clearance_cm=round(float(dists_cm.max()), 4),
        avg_clearance_cm=round(float(dists_cm.mean()), 4),
        median_clearance_cm=round(float(np.median(dists_cm)), 4),
        penetration_pass=pen_pass,
        very_tight_pass=vt_pass,
        verdict=verdict,
    )


# ═══════════════════════════════════════════════════════════════
# Blender 모드
# ═══════════════════════════════════════════════════════════════

def _find_scene_objects():
    """씬에서 아바타 body + garment를 탐색."""
    avatar = garment = None
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        lo = obj.name.lower()
        if "garment" in lo:
            garment = obj
        elif "body" in lo and "garment" not in lo:
            avatar = obj

    # 폴백: armature 소속 가장 큰 메시 = 아바타
    if not avatar:
        for obj in bpy.context.scene.objects:
            if obj.type == "MESH" and obj.find_armature() and "garment" not in obj.name.lower():
                if avatar is None or len(obj.data.vertices) > len(avatar.data.vertices):
                    avatar = obj

    return avatar, garment


def _apply_solidify(garment) -> None:
    """Solidify modifier 적용 (이미 있으면 건너뜀)."""
    for mod in garment.modifiers:
        if mod.type == "SOLIDIFY":
            print(f"  [SKIP] Solidify 이미 존재: '{mod.name}'")
            return

    mod = garment.modifiers.new(name="Solidify_Clearance", type="SOLIDIFY")
    mod.thickness = SOLIDIFY_THICKNESS_MM / 1000.0  # mm → m
    mod.offset = SOLIDIFY_OFFSET
    mod.use_even_offset = True
    mod.use_quality_normals = True
    print(f"  [OK] Solidify 적용: thickness={SOLIDIFY_THICKNESS_MM}mm, offset={SOLIDIFY_OFFSET}")


def _get_world_verts(obj) -> np.ndarray:
    """메시 월드 좌표 추출 (modifier 적용 후)."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    mesh = eval_obj.to_mesh()

    mat = obj.matrix_world
    verts = np.array([
        (mat @ v.co).to_tuple() for v in mesh.vertices
    ])

    eval_obj.to_mesh_clear()
    return verts


def _get_world_normals(obj) -> np.ndarray:
    """메시 월드 법선 추출 (modifier 적용 후)."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    mesh = eval_obj.to_mesh()

    mat = obj.matrix_world.to_3x3().normalized()
    normals = np.array([
        (mat @ v.normal).to_tuple() for v in mesh.vertices
    ])
    # 정규화
    norms = np.linalg.norm(normals, axis=1, keepdims=True)
    norms[norms < 1e-10] = 1.0
    normals = normals / norms

    eval_obj.to_mesh_clear()
    return normals


def _filter_torso_region(
    verts: np.ndarray, z_min: float, z_max: float, x_range: float,
) -> tuple[np.ndarray, np.ndarray]:
    """Body vertex 중 torso 영역만 필터링.

    Returns:
        (filtered_verts, mask)
    """
    mask = (
        (verts[:, 2] >= z_min) &
        (verts[:, 2] <= z_max) &
        (np.abs(verts[:, 0]) < x_range)
    )
    return verts[mask], mask


def measure_clearance_blender() -> ClearanceReport:
    """Blender 씬에서 clearance 측정."""
    if not IN_BLENDER:
        raise RuntimeError("Blender 내에서만 호출 가능")

    print("\n" + "=" * 64)
    print("  V-10: Clearance Ray Test")
    print("=" * 64)

    # ── 씬 탐색 ──
    print("\n[Step 1] 씬 탐색")
    avatar, garment = _find_scene_objects()
    if not avatar:
        raise RuntimeError("아바타 body mesh를 찾을 수 없습니다")
    if not garment:
        raise RuntimeError("garment mesh를 찾을 수 없습니다")

    print(f"  Avatar: '{avatar.name}' ({len(avatar.data.vertices):,} verts)")
    print(f"  Garment: '{garment.name}' ({len(garment.data.vertices):,} verts)")

    # ── Solidify 적용 ──
    print("\n[Step 2] Solidify 적용")
    _apply_solidify(garment)

    # ── 월드 좌표 추출 ──
    print("\n[Step 3] 월드 좌표 추출 (modifier 반영)")
    body_verts = _get_world_verts(avatar)
    garment_verts = _get_world_verts(garment)
    garment_normals = _get_world_normals(garment)

    print(f"  Body: {len(body_verts):,} verts")
    print(f"  Garment (solidified): {len(garment_verts):,} verts")

    # ── Torso 영역 필터링 ──
    # garment 바운딩 박스 기반 Z 범위
    g_z_min = garment_verts[:, 2].min()
    g_z_max = garment_verts[:, 2].max()
    g_x_max = np.abs(garment_verts[:, 0]).max()

    torso_body, _ = _filter_torso_region(
        body_verts,
        z_min=g_z_min - 0.02,  # 2cm 마진
        z_max=g_z_max + 0.02,
        x_range=g_x_max + 0.05,  # 5cm 마진
    )
    print(f"  Torso body verts: {len(torso_body):,} / {len(body_verts):,}")

    # ── Signed Distance 계산 ──
    print("\n[Step 4] Signed Distance 계산")
    try:
        signed = compute_signed_distances(torso_body, garment_verts, garment_normals)
    except ImportError:
        print("  [WARN] scipy 없음 — brute-force 방식 사용 (느림)")
        signed = compute_signed_distances_simple(torso_body, garment_verts, garment_normals)

    # ── 분석 ──
    print("\n[Step 5] Clearance 분석")
    torso_result = analyze_clearance(signed, len(body_verts))

    _print_result("Torso", torso_result)

    # ── 리포트 ──
    config = {
        "clearance_min_cm": CLEARANCE_MIN_CM,
        "very_tight_cm": CLEARANCE_VERY_TIGHT_CM,
        "very_tight_max_pct": CLEARANCE_VERY_TIGHT_MAX_PCT,
        "solidify_thickness_mm": SOLIDIFY_THICKNESS_MM,
        "solidify_offset": SOLIDIFY_OFFSET,
    }

    overall = "PASS" if torso_result.verdict == "PASS" else "FAIL"

    report = ClearanceReport(torso_result, None, None, overall, config)

    print(f"\n{'=' * 64}")
    print(f"  OVERALL VERDICT: {overall}")
    print(f"{'=' * 64}")

    _save_report(report)

    return report


def _print_result(label: str, r: ClearanceResult) -> None:
    """Clearance 결과를 콘솔에 출력."""
    pen_s = "PASS" if r.penetration_pass else "FAIL"
    vt_s = "PASS" if r.very_tight_pass else "FAIL"

    print(f"\n  [{r.verdict}] {label}:")
    print(f"    tested:       {r.tested_verts:,} / {r.total_body_verts:,} verts")
    print(f"    penetration:  {r.penetration_count} ({pen_s})")
    print(f"    very tight:   {r.very_tight_count} ({r.very_tight_pct:.1f}%) ({vt_s})")
    print(f"    clearance:    min={r.min_clearance_cm:.3f} avg={r.avg_clearance_cm:.3f} "
          f"max={r.max_clearance_cm:.3f} median={r.median_clearance_cm:.3f} cm")


def _save_report(report: ClearanceReport) -> None:
    """리포트를 JSON으로 저장."""
    candidates: list[Path] = []
    try:
        candidates.append(Path(__file__).resolve().parent / "clearance_report.json")
    except NameError:
        pass
    candidates.append(Path.cwd() / "scripts" / "clearance_report.json")
    candidates.append(Path.cwd() / "clearance_report.json")

    out = candidates[0]
    for p in candidates:
        if p.parent.exists():
            out = p
            break

    out.write_text(json.dumps(report.to_dict(), indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\n  [OK] 리포트 저장: {out}")


# ═══════════════════════════════════════════════════════════════
# Self-test (Blender 불요)
# ═══════════════════════════════════════════════════════════════

def _make_sphere(n: int, radius: float, center: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """균일 분포 구체 생성 (테스트용).

    Returns:
        (verts, normals): 각 (n, 3)
    """
    # 피보나치 격자
    indices = np.arange(n, dtype=float)
    phi = math.pi * (3.0 - math.sqrt(5.0))
    y = 1 - 2.0 * indices / (n - 1)
    r_plane = np.sqrt(1 - y ** 2)
    theta = phi * indices
    x = r_plane * np.cos(theta)
    z = r_plane * np.sin(theta)

    verts = np.column_stack([x, y, z]) * radius + center
    normals = np.column_stack([x, y, z])  # 단위 구 → 법선 = 방향
    norms = np.linalg.norm(normals, axis=1, keepdims=True)
    norms[norms < 1e-10] = 1.0
    normals = normals / norms

    return verts, normals


def _run_self_test() -> bool:
    """합성 데이터로 전체 파이프라인 self-test."""
    print("\n" + "=" * 64)
    print("  V-10 Self-Test: Clearance Ray Test 로직")
    print("=" * 64)

    errors: list[str] = []
    test_num = 0

    # ── T1: 구체 내부 body (양수 clearance) ──
    test_num += 1
    # garment: 반지름 0.20m 구, body: 반지름 0.15m 구 (같은 중심)
    center = np.array([0.0, 0.0, 1.0])
    g_verts, g_normals = _make_sphere(200, 0.20, center)
    b_verts, _ = _make_sphere(100, 0.15, center)

    signed = compute_signed_distances_simple(b_verts, g_verts, g_normals)
    n_neg = int(np.sum(signed < 0))
    min_d = float(signed.min())

    if n_neg > 0:
        errors.append(f"T{test_num}: 내부 body에서 관통 {n_neg}건 (expected 0)")
    elif min_d < 0:
        errors.append(f"T{test_num}: min distance {min_d} < 0")
    else:
        print(f"  T{test_num} PASS: 구체 내부 body — 관통 0건, min_d={m_to_cm(min_d):.3f}cm")

    # ── T2: 구체 외부 body (관통) ──
    test_num += 1
    b_outer, _ = _make_sphere(100, 0.25, center)  # body가 garment보다 큼
    signed2 = compute_signed_distances_simple(b_outer, g_verts, g_normals)
    n_neg2 = int(np.sum(signed2 < 0))

    if n_neg2 == 0:
        errors.append(f"T{test_num}: 관통 body인데 관통 감지 못함")
    else:
        print(f"  T{test_num} PASS: 구체 외부 body — 관통 {n_neg2}건 감지")

    # ── T3: analyze_clearance 정상 케이스 ──
    test_num += 1
    result = analyze_clearance(signed, 100)
    if not result.penetration_pass:
        errors.append(f"T{test_num}: 정상 케이스 penetration FAIL")
    elif result.verdict != "PASS":
        errors.append(f"T{test_num}: 정상 케이스 verdict {result.verdict} ≠ PASS")
    else:
        print(f"  T{test_num} PASS: analyze 정상 — {result.verdict}, "
              f"min={result.min_clearance_cm:.3f}cm")

    # ── T4: analyze_clearance 관통 케이스 ──
    test_num += 1
    result2 = analyze_clearance(signed2, 100)
    if result2.penetration_pass:
        errors.append(f"T{test_num}: 관통 케이스인데 penetration PASS")
    elif result2.verdict != "FAIL":
        errors.append(f"T{test_num}: 관통 케이스 verdict {result2.verdict} ≠ FAIL")
    else:
        print(f"  T{test_num} PASS: analyze 관통 — {result2.verdict}, "
              f"penetration={result2.penetration_count}")

    # ── T5: very tight 판정 ──
    test_num += 1
    # 모든 거리가 0.1cm (very tight)
    tight_dists = np.full(100, cm_to_m(0.1))  # 0.1cm = 0.001m
    result3 = analyze_clearance(tight_dists, 100)
    if result3.very_tight_pass:
        errors.append(f"T{test_num}: 100% very tight인데 PASS")
    elif result3.very_tight_pct < 99:
        errors.append(f"T{test_num}: very tight pct {result3.very_tight_pct} < 99%")
    else:
        print(f"  T{test_num} PASS: very tight 100% → FAIL (pct={result3.very_tight_pct}%)")

    # ── T6: very tight 4% (PASS) ──
    test_num += 1
    mixed = np.full(100, cm_to_m(1.0))   # 96개 = 1cm (OK)
    mixed[:4] = cm_to_m(0.1)              # 4개 = 0.1cm (very tight)
    result4 = analyze_clearance(mixed, 100)
    if not result4.very_tight_pass:
        errors.append(f"T{test_num}: 4% very tight인데 FAIL (pct={result4.very_tight_pct})")
    else:
        print(f"  T{test_num} PASS: very tight 4% → PASS (threshold {CLEARANCE_VERY_TIGHT_MAX_PCT}%)")

    # ── T7: very tight 6% (FAIL) ──
    test_num += 1
    mixed2 = np.full(100, cm_to_m(1.0))
    mixed2[:6] = cm_to_m(0.1)
    result5 = analyze_clearance(mixed2, 100)
    if result5.very_tight_pass:
        errors.append(f"T{test_num}: 6% very tight인데 PASS (pct={result5.very_tight_pct})")
    else:
        print(f"  T{test_num} PASS: very tight 6% → FAIL (pct={result5.very_tight_pct}%)")

    # ── T8: 빈 입력 ──
    test_num += 1
    result6 = analyze_clearance(np.array([]), 0)
    if result6.verdict != "PASS":
        errors.append(f"T{test_num}: 빈 입력 verdict {result6.verdict} ≠ PASS")
    else:
        print(f"  T{test_num} PASS: 빈 입력 → PASS (edge case)")

    # ── T9: ClearanceResult to_dict 직렬화 ──
    test_num += 1
    d = result.to_dict()
    j = json.dumps(d, ensure_ascii=False)
    if "penetration_count" not in j or "verdict" not in j:
        errors.append(f"T{test_num}: JSON 직렬화 실패")
    else:
        print(f"  T{test_num} PASS: to_dict() → JSON ({len(j)} bytes)")

    # ── T10: ClearanceReport 전체 직렬화 ──
    test_num += 1
    report = ClearanceReport(
        result, None, None, "PASS",
        {"clearance_min_cm": CLEARANCE_MIN_CM},
    )
    rd = report.to_dict()
    rj = json.dumps(rd, ensure_ascii=False)
    if "torso" not in rj or "overall_verdict" not in rj:
        errors.append(f"T{test_num}: ClearanceReport JSON 실패")
    else:
        print(f"  T{test_num} PASS: ClearanceReport → JSON ({len(rj)} bytes)")

    # ── T11: config 값 일관성 ──
    test_num += 1
    if CLEARANCE_MIN_CM <= 0:
        errors.append(f"T{test_num}: CLEARANCE_MIN_CM={CLEARANCE_MIN_CM} <= 0")
    elif CLEARANCE_VERY_TIGHT_MAX_PCT <= 0:
        errors.append(f"T{test_num}: VERY_TIGHT_MAX_PCT={CLEARANCE_VERY_TIGHT_MAX_PCT} <= 0")
    elif SOLIDIFY_THICKNESS_MM <= 0:
        errors.append(f"T{test_num}: SOLIDIFY_THICKNESS_MM={SOLIDIFY_THICKNESS_MM} <= 0")
    else:
        print(f"  T{test_num} PASS: config 값 정상 (min={CLEARANCE_MIN_CM}cm, "
              f"tight_max={CLEARANCE_VERY_TIGHT_MAX_PCT}%, solidify={SOLIDIFY_THICKNESS_MM}mm)")

    # ── T12: signed distance 부호 검증 ──
    test_num += 1
    # 간단한 1D 케이스: garment at x=0.2 (normal +x 외향), body at x=0.1 (inside)
    g_v = np.array([[0.2, 0.0, 0.0]])
    g_n = np.array([[1.0, 0.0, 0.0]])  # 외향
    b_inside = np.array([[0.1, 0.0, 0.0]])   # garment 안쪽 → 양수 (정상)
    b_outside = np.array([[0.3, 0.0, 0.0]])   # garment 바깥 → 음수 (관통)

    sd_in = compute_signed_distances_simple(b_inside, g_v, g_n)
    sd_out = compute_signed_distances_simple(b_outside, g_v, g_n)

    if sd_in[0] <= 0:
        errors.append(f"T{test_num}: 내부 body 음수 ({sd_in[0]}) — 부호 반전")
    elif sd_out[0] >= 0:
        errors.append(f"T{test_num}: 외부 body 양수 ({sd_out[0]}) — 관통 감지 실패")
    else:
        print(f"  T{test_num} PASS: signed distance 부호 정상 "
              f"(inside=+{m_to_cm(sd_in[0]):.1f}cm, outside={m_to_cm(sd_out[0]):.1f}cm)")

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


# ═══════════════════════════════════════════════════════════════
# Blender main
# ═══════════════════════════════════════════════════════════════

if IN_BLENDER:
    try:
        report = measure_clearance_blender()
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
        description="V-10: Clearance Ray Test"
    )
    parser.add_argument("--self-test", action="store_true",
                        help="합성 데이터로 로직 self-test")
    args = parser.parse_args()

    ok = _run_self_test()
    sys.exit(0 if ok else 1)
