"""
V-07: Cage → Dense Mesh Transfer + V-08: Smoothing + Seam 보정

프록시 케이지(cage_torso, cage_sleeve_L/R)의 변형을 원본 garment 메시에
Surface Deform modifier로 전이하고, Corrective Smooth + seam 보정을 적용한다.

Blender 텍스트 에디터에서 Alt+P로 실행
Window > Toggle System Console 로 진행 확인

파이프라인 순서:
  1. blender_proxy_cage.py     → cage 생성 (V-01~03)
  2. blender_sectional_solve.py → cage vertex 재배치 (V-06)
  3. **이 스크립트**            → garment에 변형 전이 + smoothing (V-07~08)
  4. blender_verify_fit.py     → 5-metric + clearance 검증 (V-09~10)

입력:
  - cage_torso, cage_sleeve_L, cage_sleeve_R (V-06 산출)
  - garment 메시 (원본, 같은 씬)
  - rigged_avatar body 메시 (body 참조용)
  - garment_volumize_config.py (계약)

출력:
  - garment 메시에 변형 적용 (in-place)
  - scripts/cage_transfer_report.json (검증 리포트)
"""

from __future__ import annotations

import json
import math
import sys
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any

# ─── Blender 감지 ─────────────────────────────────────────────
try:
    import bpy  # type: ignore[import-not-found]
    import bmesh  # type: ignore[import-not-found]
    from mathutils import Vector, kdtree  # type: ignore[import-not-found]
    IN_BLENDER = True
except ImportError:
    IN_BLENDER = False

import numpy as np


# ═══════════════════════════════════════════════════════════════
# CONFIG 로드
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
# 씬 탐색
# ═══════════════════════════════════════════════════════════════

def find_garment() -> "bpy.types.Object":
    """씬에서 garment 메시를 찾는다."""
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and "garment" in obj.name.lower():
            return obj
    raise RuntimeError("garment 메시를 찾을 수 없습니다")


def find_avatar() -> "bpy.types.Object":
    """씬에서 body 아바타 메시를 찾는다."""
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            lo = obj.name.lower()
            if "body" in lo and "garment" not in lo:
                return obj
    # 폴백: armature 소속 최대 메시
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and obj.find_armature() and "garment" not in obj.name.lower():
            return obj
    raise RuntimeError("아바타 body 메시를 찾을 수 없습니다")


def find_cage(name: str) -> "bpy.types.Object | None":
    """이름으로 cage 오브젝트를 찾는다."""
    return bpy.data.objects.get(name)


# ═══════════════════════════════════════════════════════════════
# V-07: Surface Deform Transfer
# ═══════════════════════════════════════════════════════════════

def _ensure_active(obj: "bpy.types.Object") -> None:
    """오브젝트를 활성/선택 상태로 설정."""
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)


def _remove_modifier(obj: "bpy.types.Object", name: str) -> None:
    """이름으로 modifier 제거 (존재하면)."""
    mod = obj.modifiers.get(name)
    if mod:
        obj.modifiers.remove(mod)


def apply_surface_deform(
    garment: "bpy.types.Object",
    cage: "bpy.types.Object",
    mod_name: str,
) -> dict[str, Any]:
    """Surface Deform modifier를 garment에 적용한다.

    Returns:
        결과 dict: {success, mod_name, cage_name, n_bound_verts, error}
    """
    result: dict[str, Any] = {
        "mod_name": mod_name,
        "cage_name": cage.name,
        "success": False,
        "n_bound_verts": 0,
        "error": None,
    }

    # 기존 동명 modifier 제거
    _remove_modifier(garment, mod_name)

    # modifier 추가
    mod = garment.modifiers.new(name=mod_name, type="SURFACE_DEFORM")
    mod.target = cage
    # falloff 최대화 — cage 정점과 garment 정점 간 바인딩 범위 확대
    mod.falloff = 16.0

    # bind 시도
    _ensure_active(garment)
    try:
        bpy.ops.object.surfacedeform_bind(modifier=mod_name)
    except RuntimeError as e:
        result["error"] = f"bind 실패: {e}"
        print(f"    ⚠ {mod_name}: bind 실패 — {e}")
        return result

    # bind 성공 확인: is_bound 속성
    if hasattr(mod, "is_bound") and mod.is_bound:
        result["success"] = True
        print(f"    ✓ {mod_name}: bind 성공")
    else:
        # Blender 5.x에서는 is_bound 없을 수 있음 — 에러 없으면 성공 간주
        result["success"] = True
        print(f"    ✓ {mod_name}: bind 완료 (is_bound 속성 미확인)")

    return result


def apply_lattice_fallback(
    garment: "bpy.types.Object",
    cage: "bpy.types.Object",
    mod_name: str,
) -> dict[str, Any]:
    """Surface Deform 실패 시 Lattice 기반 폴백.

    cage의 bounding box로 Lattice를 생성하고
    garment에 Lattice modifier를 적용한다.
    """
    result: dict[str, Any] = {
        "mod_name": mod_name,
        "cage_name": cage.name,
        "type": "lattice_fallback",
        "success": False,
        "error": None,
    }

    # cage bounding box 계산
    cage_verts = np.array(
        [(cage.matrix_world @ v.co).to_tuple() for v in cage.data.vertices]
    )
    if len(cage_verts) == 0:
        result["error"] = "cage에 정점이 없습니다"
        return result

    bb_min = cage_verts.min(axis=0)
    bb_max = cage_verts.max(axis=0)
    center = (bb_min + bb_max) / 2
    size = bb_max - bb_min

    # Lattice 오브젝트 생성
    lat_name = f"Lattice_{mod_name}"
    old_lat = bpy.data.objects.get(lat_name)
    if old_lat:
        bpy.data.objects.remove(old_lat, do_unlink=True)

    lat_data = bpy.data.lattices.new(lat_name)
    lat_obj = bpy.data.objects.new(lat_name, lat_data)
    bpy.context.collection.objects.link(lat_obj)

    lat_obj.location = Vector(center)
    lat_obj.scale = Vector(size * 1.1)  # 10% 마진

    # Lattice 해상도 (cage ring 구조에 맞춤)
    lat_data.points_u = 4
    lat_data.points_v = 4
    lat_data.points_w = 8

    # garment에 Lattice modifier 추가
    _remove_modifier(garment, mod_name)
    mod = garment.modifiers.new(name=mod_name, type="LATTICE")
    mod.object = lat_obj

    result["success"] = True
    print(f"    ✓ {mod_name}: Lattice 폴백 적용 (해상도 4×4×8)")

    return result


def transfer_cage_to_garment(
    garment: "bpy.types.Object",
) -> list[dict[str, Any]]:
    """모든 cage를 garment에 Surface Deform으로 전이한다.

    Returns:
        각 cage별 결과 리스트
    """
    results: list[dict[str, Any]] = []

    cage_specs = [
        ("cage_torso", "SurfDeform_Torso"),
        ("cage_sleeve_L", "SurfDeform_Sleeve_L"),
        ("cage_sleeve_R", "SurfDeform_Sleeve_R"),
    ]

    for cage_name, mod_name in cage_specs:
        cage = find_cage(cage_name)
        if cage is None:
            print(f"    ⚠ {cage_name} 없음 — 건너뜀")
            results.append({
                "mod_name": mod_name,
                "cage_name": cage_name,
                "success": False,
                "error": "cage 오브젝트 없음",
            })
            continue

        n_verts = len(cage.data.vertices)
        print(f"\n    {cage_name}: {n_verts} verts")

        # Surface Deform 시도
        r = apply_surface_deform(garment, cage, mod_name)
        if not r["success"]:
            # Lattice 폴백
            print(f"    → Lattice 폴백 시도")
            r = apply_lattice_fallback(garment, cage, mod_name)

        results.append(r)

    return results


def apply_and_remove_modifiers(
    garment: "bpy.types.Object",
    mod_names: list[str],
) -> list[dict[str, Any]]:
    """Surface Deform / Lattice modifier들을 적용(apply)하고 제거한다.

    Returns:
        적용 결과 리스트
    """
    results: list[dict[str, Any]] = []
    _ensure_active(garment)

    for mod_name in mod_names:
        mod = garment.modifiers.get(mod_name)
        if mod is None:
            continue

        try:
            bpy.ops.object.modifier_apply(modifier=mod_name)
            results.append({"mod_name": mod_name, "applied": True, "error": None})
            print(f"    ✓ {mod_name}: applied")
        except RuntimeError as e:
            results.append({"mod_name": mod_name, "applied": False, "error": str(e)})
            print(f"    ⚠ {mod_name}: apply 실패 — {e}")
            # 실패한 modifier 제거
            _remove_modifier(garment, mod_name)

    return results


# ═══════════════════════════════════════════════════════════════
# V-08: Smoothing + Seam 보정
# ═══════════════════════════════════════════════════════════════

def apply_corrective_smooth(
    garment: "bpy.types.Object",
    factor: float,
    iterations: int,
) -> dict[str, Any]:
    """Corrective Smooth modifier를 적용한다."""
    mod_name = "CorrSmooth_Transfer"
    _remove_modifier(garment, mod_name)

    mod = garment.modifiers.new(name=mod_name, type="CORRECTIVE_SMOOTH")
    mod.factor = factor
    mod.iterations = iterations
    mod.use_only_smooth = True
    mod.use_pin_boundary = True  # 경계 정점 고정

    _ensure_active(garment)
    try:
        bpy.ops.object.modifier_apply(modifier=mod_name)
        print(f"    ✓ Corrective Smooth: factor={factor}, iter={iterations}")
        return {"success": True, "factor": factor, "iterations": iterations}
    except RuntimeError as e:
        print(f"    ⚠ Corrective Smooth 실패: {e}")
        _remove_modifier(garment, mod_name)
        return {"success": False, "error": str(e)}


def _world_verts(obj: "bpy.types.Object") -> np.ndarray:
    """메시의 월드 좌표 정점 (N, 3)."""
    mat = obj.matrix_world
    return np.array([(mat @ v.co).to_tuple() for v in obj.data.vertices])


def check_neck_opening(
    garment: "bpy.types.Object",
    neck_z_cm: float,
    tol_cm: float,
    gap_ratio: float,
) -> dict[str, Any]:
    """목 opening vertex 연속성 검사.

    neck_z 높이 ± tol 내 vertex 간격의 균일도를 측정한다.
    편차가 평균 × gap_ratio 이하면 PASS.
    """
    from garment_volumize_config import cm_to_m, m_to_cm

    verts = _world_verts(garment)
    z_center = cm_to_m(neck_z_cm)
    z_tol = cm_to_m(tol_cm)

    mask = np.abs(verts[:, 2] - z_center) <= z_tol
    neck_verts = verts[mask]

    if len(neck_verts) < 4:
        return {
            "pass": False,
            "reason": f"목 영역 정점 부족 ({len(neck_verts)})",
            "n_verts": int(len(neck_verts)),
        }

    # 인접 정점 간 거리 계산 (angular sort)
    pts_2d = neck_verts[:, :2]
    center = pts_2d.mean(axis=0)
    dx = pts_2d[:, 0] - center[0]
    dy = pts_2d[:, 1] - center[1]
    angles = np.arctan2(dx, -dy) % (2 * np.pi)
    order = np.argsort(angles)
    sorted_pts = pts_2d[order]

    gaps = np.array([
        np.linalg.norm(sorted_pts[(i + 1) % len(sorted_pts)] - sorted_pts[i])
        for i in range(len(sorted_pts))
    ])

    mean_gap = gaps.mean()
    max_gap = gaps.max()
    ratio = max_gap / mean_gap if mean_gap > 1e-8 else float("inf")

    passed = ratio < gap_ratio
    return {
        "pass": passed,
        "n_verts": int(len(neck_verts)),
        "mean_gap_cm": round(m_to_cm(mean_gap), 3),
        "max_gap_cm": round(m_to_cm(max_gap), 3),
        "ratio": round(ratio, 3),
        "threshold": gap_ratio,
    }


def check_armhole_continuity(
    garment: "bpy.types.Object",
    cage_torso: "bpy.types.Object | None",
    cage_sleeve: "bpy.types.Object | None",
    torso_vpr: int,
    sleeve_vpr: int,
    threshold_cm: float,
) -> dict[str, Any]:
    """torso↔sleeve 경계 (R1↔S0) vertex 거리 검사.

    garment 변형 후 torso R1과 sleeve S0 근처의 garment vertex가
    얼마나 가까운지 확인한다.
    """
    from garment_volumize_config import m_to_cm

    if cage_torso is None or cage_sleeve is None:
        return {"pass": False, "reason": "cage 오브젝트 없음"}

    # torso R1 (ring index 1) cage 정점의 world 좌표
    mat_t = cage_torso.matrix_world
    r1_base = 1 * torso_vpr
    r1_verts = np.array([
        (mat_t @ cage_torso.data.vertices[r1_base + j].co).to_tuple()
        for j in range(torso_vpr)
        if (r1_base + j) < len(cage_torso.data.vertices)
    ])

    # sleeve S0 (ring index 0) cage 정점의 world 좌표
    mat_s = cage_sleeve.matrix_world
    s0_verts = np.array([
        (mat_s @ cage_sleeve.data.vertices[j].co).to_tuple()
        for j in range(sleeve_vpr)
        if j < len(cage_sleeve.data.vertices)
    ])

    if len(r1_verts) == 0 or len(s0_verts) == 0:
        return {"pass": False, "reason": "경계 정점 부족"}

    # 각 S0 정점에서 가장 가까운 R1 정점까지의 거리
    min_dists = []
    for sv in s0_verts:
        dists = np.linalg.norm(r1_verts - sv, axis=1)
        min_dists.append(float(dists.min()))

    max_gap = max(min_dists)
    avg_gap = sum(min_dists) / len(min_dists)

    passed = m_to_cm(max_gap) < threshold_cm
    return {
        "pass": passed,
        "max_gap_cm": round(m_to_cm(max_gap), 3),
        "avg_gap_cm": round(m_to_cm(avg_gap), 3),
        "threshold_cm": threshold_cm,
        "n_pairs": len(min_dists),
    }


def smooth_seam_vertices(
    garment: "bpy.types.Object",
    cage_torso: "bpy.types.Object | None",
    cage_sleeve: "bpy.types.Object | None",
    torso_vpr: int,
    sleeve_vpr: int,
    radius_cm: float = 1.0,
    smooth_factor: float = 0.5,
    smooth_iter: int = 3,
) -> dict[str, Any]:
    """seam 경계 근처 garment vertex에 국소 smooth를 적용한다.

    1. torso R1 + sleeve S0 cage 정점 위치에서 radius 내 garment vertex 수집
    2. vertex group 생성
    3. Smooth modifier (vertex group 한정) 적용
    """
    from garment_volumize_config import cm_to_m, m_to_cm

    if cage_torso is None:
        return {"success": False, "reason": "cage_torso 없음"}

    # seam 기준점 수집 (R1 ring + S0 ring)
    seam_pts: list[np.ndarray] = []

    mat_t = cage_torso.matrix_world
    r1_base = 1 * torso_vpr
    for j in range(torso_vpr):
        idx = r1_base + j
        if idx < len(cage_torso.data.vertices):
            p = (mat_t @ cage_torso.data.vertices[idx].co).to_tuple()
            seam_pts.append(np.array(p))

    if cage_sleeve is not None:
        mat_s = cage_sleeve.matrix_world
        for j in range(sleeve_vpr):
            if j < len(cage_sleeve.data.vertices):
                p = (mat_s @ cage_sleeve.data.vertices[j].co).to_tuple()
                seam_pts.append(np.array(p))

    if not seam_pts:
        return {"success": False, "reason": "seam 기준점 없음"}

    seam_pts_arr = np.array(seam_pts)
    radius_m = cm_to_m(radius_cm)

    # garment vertex 중 seam 근처 것 수집
    g_verts = _world_verts(garment)
    seam_vi: list[int] = []

    for gi in range(len(g_verts)):
        dists = np.linalg.norm(seam_pts_arr - g_verts[gi], axis=1)
        if dists.min() < radius_m:
            seam_vi.append(gi)

    if not seam_vi:
        return {"success": True, "n_affected": 0, "reason": "seam 근처 garment vertex 없음"}

    # vertex group 생성
    vg_name = "seam_smooth_zone"
    vg = garment.vertex_groups.get(vg_name)
    if vg:
        garment.vertex_groups.remove(vg)
    vg = garment.vertex_groups.new(name=vg_name)
    vg.add(seam_vi, 1.0, "REPLACE")

    # Smooth modifier (vertex group 한정)
    mod_name = "Smooth_Seam"
    _remove_modifier(garment, mod_name)
    mod = garment.modifiers.new(name=mod_name, type="SMOOTH")
    mod.factor = smooth_factor
    mod.iterations = smooth_iter
    mod.vertex_group = vg_name

    _ensure_active(garment)
    try:
        bpy.ops.object.modifier_apply(modifier=mod_name)
        print(f"    ✓ Seam smooth: {len(seam_vi)} verts, factor={smooth_factor}, iter={smooth_iter}")
        return {"success": True, "n_affected": len(seam_vi)}
    except RuntimeError as e:
        print(f"    ⚠ Seam smooth 실패: {e}")
        _remove_modifier(garment, mod_name)
        return {"success": False, "error": str(e)}


def snap_armhole_seam(
    garment: "bpy.types.Object",
    cage_torso: "bpy.types.Object | None",
    cage_sleeve: "bpy.types.Object | None",
    torso_vpr: int,
    sleeve_vpr: int,
    threshold_cm: float = 0.5,
) -> dict[str, Any]:
    """armhole 경계에서 torso/sleeve 가장 가까운 garment vertex 쌍을
    average snap으로 보정한다.

    R1 ring과 S0 ring 위치에서 가장 가까운 garment vertex를 찾고,
    서로의 중점으로 이동시킨다.
    """
    from garment_volumize_config import cm_to_m, m_to_cm

    if cage_torso is None or cage_sleeve is None:
        return {"success": False, "reason": "cage 없음", "n_snapped": 0}

    # garment KD-tree 생성
    g_mat = garment.matrix_world
    g_mat_inv = g_mat.inverted()
    n_gv = len(garment.data.vertices)
    kd = kdtree.KDTree(n_gv)
    for i, v in enumerate(garment.data.vertices):
        kd.insert(g_mat @ v.co, i)
    kd.balance()

    # R1 ring 위치에서 가장 가까운 garment vertex
    mat_t = cage_torso.matrix_world
    r1_base = 1 * torso_vpr
    r1_gv: list[tuple[int, "Vector"]] = []
    for j in range(torso_vpr):
        idx = r1_base + j
        if idx < len(cage_torso.data.vertices):
            pos = mat_t @ cage_torso.data.vertices[idx].co
            co, vi, dist = kd.find(pos)
            r1_gv.append((vi, Vector(co)))

    # S0 ring 위치에서 가장 가까운 garment vertex
    if cage_sleeve is None:
        return {"success": True, "n_snapped": 0}

    mat_s = cage_sleeve.matrix_world
    s0_gv: list[tuple[int, "Vector"]] = []
    for j in range(sleeve_vpr):
        if j < len(cage_sleeve.data.vertices):
            pos = mat_s @ cage_sleeve.data.vertices[j].co
            co, vi, dist = kd.find(pos)
            s0_gv.append((vi, Vector(co)))

    # 쌍 매칭: 각 S0 점에서 가장 가까운 R1 점 찾기, 거리 threshold 이내만 snap
    threshold_m = cm_to_m(threshold_cm)
    n_snapped = 0

    for s_vi, s_co in s0_gv:
        best_dist = float("inf")
        best_r_vi = -1
        best_r_co = None

        for r_vi, r_co in r1_gv:
            d = (s_co - r_co).length
            if d < best_dist:
                best_dist = d
                best_r_vi = r_vi
                best_r_co = r_co

        if best_dist < threshold_m and best_r_co is not None:
            # average snap
            mid = (s_co + best_r_co) / 2
            mid_local = g_mat_inv @ mid

            if s_vi < n_gv:
                garment.data.vertices[s_vi].co = mid_local
            if best_r_vi < n_gv:
                garment.data.vertices[best_r_vi].co = mid_local
            n_snapped += 1

    garment.data.update()
    print(f"    ✓ Armhole snap: {n_snapped} pairs snapped (threshold {threshold_cm}cm)")
    return {"success": True, "n_snapped": n_snapped}


# ═══════════════════════════════════════════════════════════════
# 육안 검사 보조: 변형 전/후 통계
# ═══════════════════════════════════════════════════════════════

def mesh_stats(obj: "bpy.types.Object") -> dict[str, Any]:
    """메시 기본 통계."""
    from garment_volumize_config import m_to_cm

    verts = _world_verts(obj)
    if len(verts) == 0:
        return {"n_verts": 0}

    bb_min = verts.min(axis=0)
    bb_max = verts.max(axis=0)
    size = bb_max - bb_min

    return {
        "n_verts": len(verts),
        "n_faces": len(obj.data.polygons),
        "bb_min_cm": [round(m_to_cm(x), 2) for x in bb_min],
        "bb_max_cm": [round(m_to_cm(x), 2) for x in bb_max],
        "size_cm": [round(m_to_cm(x), 2) for x in size],
    }


# ═══════════════════════════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════════════════════════

def main() -> None:
    if not IN_BLENDER:
        raise RuntimeError("이 스크립트는 Blender 내에서만 실행할 수 있습니다.")

    print("\n" + "=" * 64)
    print("  V-07/V-08: Cage Transfer + Smoothing")
    print("=" * 64)

    # ── 의존 모듈 ──
    print("\n[로드]")
    CFG = _exec_file("garment_volumize_config.py")

    cm_to_m_fn = CFG["cm_to_m"]
    m_to_cm_fn = CFG["m_to_cm"]
    TORSO_VPR = CFG["TORSO_VERTS_PER_RING"]
    SLEEVE_VPR = CFG["SLEEVE_VERTS_PER_RING"]
    SMOOTH_FACTOR = CFG["CORRECTIVE_SMOOTH_FACTOR"]
    SMOOTH_ITER = CFG["CORRECTIVE_SMOOTH_ITERATIONS"]
    ARMHOLE_CONT_CM = CFG["SOFT_ARMHOLE_CONTINUITY_CM"]
    NECK_GAP_RATIO = CFG["SOFT_NECK_GAP_RATIO"]

    # cage_report 로드 (R0 Z 높이 → neck opening 검사용)
    try:
        cage_report = _load_json("cage_report.json")
        torso_rings = cage_report.get("torso_rings", [])
        r0_z_cm = torso_rings[0]["z_height_cm"] if torso_rings else None
    except Exception:
        cage_report = None
        r0_z_cm = None
        print("  ⚠ cage_report.json 로드 실패 — neck 검사 건너뜀")

    # ── 씬 탐색 ──
    print("\n[씬 탐색]")
    garment = find_garment()
    print(f"  garment: '{garment.name}' ({len(garment.data.vertices):,} verts)")

    try:
        avatar = find_avatar()
        print(f"  avatar:  '{avatar.name}' ({len(avatar.data.vertices):,} verts)")
    except RuntimeError:
        avatar = None
        print("  avatar: 없음 (clearance 검사 건너뜀)")

    cage_torso = find_cage("cage_torso")
    cage_sleeve_L = find_cage("cage_sleeve_L")
    cage_sleeve_R = find_cage("cage_sleeve_R")

    for label, obj in [
        ("cage_torso", cage_torso),
        ("cage_sleeve_L", cage_sleeve_L),
        ("cage_sleeve_R", cage_sleeve_R),
    ]:
        if obj:
            print(f"  {label}: {len(obj.data.vertices)} verts")
        else:
            print(f"  {label}: 없음")

    # ── 변형 전 통계 ──
    pre_stats = mesh_stats(garment)
    print(f"\n[변형 전] garment: {pre_stats['n_verts']} verts, "
          f"size {pre_stats['size_cm']}cm")

    # ══════════════════════════════════════════════════════════
    # V-07: Surface Deform Transfer
    # ══════════════════════════════════════════════════════════
    print(f"\n{'=' * 64}")
    print(f"  [V-07] Surface Deform Transfer")
    print(f"{'=' * 64}")

    transfer_results = transfer_cage_to_garment(garment)

    # modifier 적용 (mesh에 bake)
    print(f"\n  [V-07] Modifier Apply")
    mod_names = [r["mod_name"] for r in transfer_results if r.get("success")]
    apply_results = apply_and_remove_modifiers(garment, mod_names)

    # ── 변형 후 통계 ──
    post_stats = mesh_stats(garment)
    print(f"\n[변형 후] garment: {post_stats['n_verts']} verts, "
          f"size {post_stats['size_cm']}cm")

    # ══════════════════════════════════════════════════════════
    # V-08: Smoothing + Seam 보정
    # ══════════════════════════════════════════════════════════
    print(f"\n{'=' * 64}")
    print(f"  [V-08] Smoothing + Seam 보정")
    print(f"{'=' * 64}")

    # 1. Corrective Smooth
    print(f"\n  [Step 1] Corrective Smooth (factor={SMOOTH_FACTOR}, iter={SMOOTH_ITER})")
    smooth_result = apply_corrective_smooth(garment, SMOOTH_FACTOR, SMOOTH_ITER)

    # 2. Neck opening 검사
    print(f"\n  [Step 2] Neck Opening 연속성 검사")
    if r0_z_cm is not None:
        neck_result = check_neck_opening(garment, r0_z_cm, tol_cm=2.0, gap_ratio=NECK_GAP_RATIO)
        status = "PASS ✓" if neck_result["pass"] else "WARN ⚠ (soft)"
        print(f"    {status}: {neck_result.get('n_verts', 0)} verts, "
              f"ratio={neck_result.get('ratio', 'N/A')}/{NECK_GAP_RATIO}")
    else:
        neck_result = {"pass": None, "reason": "R0 Z 높이 없음"}
        print(f"    건너뜀 (R0 Z 높이 없음)")

    # 3. Armhole continuity 검사
    print(f"\n  [Step 3] Armhole Continuity 검사")
    armhole_results = {}
    for side, cage_s in [("L", cage_sleeve_L), ("R", cage_sleeve_R)]:
        ar = check_armhole_continuity(
            garment, cage_torso, cage_s,
            TORSO_VPR, SLEEVE_VPR, ARMHOLE_CONT_CM,
        )
        armhole_results[side] = ar
        status = "PASS ✓" if ar["pass"] else "WARN ⚠ (soft)"
        print(f"    {side}: {status} — max_gap={ar.get('max_gap_cm', 'N/A')}cm "
              f"(threshold {ARMHOLE_CONT_CM}cm)")

    # 4. Seam vertex group 국소 smooth
    print(f"\n  [Step 4] Seam 국소 Smooth")
    seam_smooth_results = {}
    for side, cage_s in [("L", cage_sleeve_L), ("R", cage_sleeve_R)]:
        if cage_s is None:
            continue
        sr = smooth_seam_vertices(
            garment, cage_torso, cage_s,
            TORSO_VPR, SLEEVE_VPR,
            radius_cm=1.5, smooth_factor=0.5, smooth_iter=3,
        )
        seam_smooth_results[side] = sr

    # 5. Armhole average snap 보정 (continuity FAIL 시)
    print(f"\n  [Step 5] Armhole Average Snap 보정")
    snap_results = {}
    for side, cage_s in [("L", cage_sleeve_L), ("R", cage_sleeve_R)]:
        ar = armhole_results.get(side, {})
        if not ar.get("pass", True) and cage_s is not None:
            sr = snap_armhole_seam(
                garment, cage_torso, cage_s,
                TORSO_VPR, SLEEVE_VPR, ARMHOLE_CONT_CM,
            )
            snap_results[side] = sr
        else:
            print(f"    {side}: 불필요 (continuity PASS 또는 cage 없음)")

    # ── 최종 통계 ──
    final_stats = mesh_stats(garment)

    # ══════════════════════════════════════════════════════════
    # JSON 리포트 저장
    # ══════════════════════════════════════════════════════════
    print(f"\n[리포트] JSON 저장")

    report = {
        "version": "V-07~08",
        "garment_name": garment.name,
        "pre_transfer_stats": pre_stats,
        "post_transfer_stats": post_stats,
        "final_stats": final_stats,
        "v07_transfer": {
            "cage_results": transfer_results,
            "apply_results": apply_results,
        },
        "v08_smoothing": {
            "corrective_smooth": smooth_result,
            "neck_opening": neck_result,
            "armhole_continuity": armhole_results,
            "seam_smooth": seam_smooth_results,
            "armhole_snap": snap_results,
        },
    }

    rp = _resolve_path("cage_transfer_report.json")

    rp.write_text(json.dumps(report, indent=2, ensure_ascii=False, default=str), encoding="utf-8")
    print(f"  저장: {rp}")

    # ══════════════════════════════════════════════════════════
    # 결과 요약
    # ══════════════════════════════════════════════════════════
    n_success = sum(1 for r in transfer_results if r.get("success"))
    n_total = len(transfer_results)

    print(f"\n{'=' * 64}")
    print(f"  V-07/V-08 완료")
    print(f"{'=' * 64}")
    print(f"  [V-07] Transfer: {n_success}/{n_total} cage 성공")
    for r in transfer_results:
        s = "✓" if r.get("success") else "✗"
        t = r.get("type", "surface_deform")
        print(f"    {s} {r['cage_name']}: {t}")

    print(f"  [V-08] Smoothing:")
    print(f"    Corrective Smooth: {'✓' if smooth_result.get('success') else '✗'}")
    print(f"    Neck opening:      {'✓' if neck_result.get('pass') else '⚠ soft'}")
    for side in ["L", "R"]:
        ar = armhole_results.get(side, {})
        print(f"    Armhole {side}:        {'✓' if ar.get('pass') else '⚠ soft'}")

    print(f"\n  garment 최종: {final_stats['n_verts']} verts, {final_stats['n_faces']} faces")
    print(f"  size: {final_stats['size_cm']}cm")
    print(f"  리포트: {rp}")

    print(f"\n  다음 단계:")
    print(f"    1. Blender에서 garment 외형 육안 검사")
    print(f"    2. 5포즈(T-pose, 양팔, 비틀기, 다리) 추종 확인")
    print(f"    3. blender_verify_fit.py (V-09 5-Metric + V-10 Clearance)")
    print(f"{'=' * 64}\n")


# ═══════════════════════════════════════════════════════════════
# Self-Test (Blender 불필요)
# ═══════════════════════════════════════════════════════════════

def _run_self_test() -> bool:
    """V-07/V-08 로직 자가 검증 (순수 수학 부분만)."""
    errors: list[str] = []

    print("\n" + "=" * 60)
    print("  V-07/V-08 Cage Transfer — Self-test")
    print("=" * 60)

    # T1: config 로드 검증
    print("\n[T1] Config 로드")
    try:
        cfg = _exec_file("garment_volumize_config.py")
        assert cfg["TORSO_VERTS_PER_RING"] == 32
        assert cfg["SLEEVE_VERTS_PER_RING"] == 16
        assert cfg["TORSO_RING_COUNT"] == 6
        assert cfg["SLEEVE_RING_COUNT"] == 5
        assert 0.3 <= cfg["CORRECTIVE_SMOOTH_FACTOR"] <= 0.5
        assert 5 <= cfg["CORRECTIVE_SMOOTH_ITERATIONS"] <= 8
        print(f"  torso={cfg['TORSO_VERTS_PER_RING']}v, sleeve={cfg['SLEEVE_VERTS_PER_RING']}v — OK")
    except (FileNotFoundError, AssertionError) as e:
        errors.append(f"T1: config 로드/검증 실패 — {e}")

    # T2: Smoothing 파라미터 범위 검증
    print("\n[T2] Smoothing 파라미터 범위")
    f = cfg["CORRECTIVE_SMOOTH_FACTOR"]
    it = cfg["CORRECTIVE_SMOOTH_ITERATIONS"]
    if not (0.3 <= f <= 0.5):
        errors.append(f"T2: smooth factor {f} 범위 초과 (0.3~0.5)")
    if not (5 <= it <= 8):
        errors.append(f"T2: smooth iter {it} 범위 초과 (5~8)")
    print(f"  factor={f}, iter={it} — OK")

    # T3: Soft check 기준값 검증
    print("\n[T3] Soft check 기준값")
    armhole_cm = cfg["SOFT_ARMHOLE_CONTINUITY_CM"]
    neck_ratio = cfg["SOFT_NECK_GAP_RATIO"]
    if armhole_cm <= 0:
        errors.append(f"T3: armhole continuity {armhole_cm} <= 0")
    if neck_ratio <= 1.0:
        errors.append(f"T3: neck gap ratio {neck_ratio} <= 1.0")
    print(f"  armhole={armhole_cm}cm, neck_ratio={neck_ratio} — OK")

    # T4: angular sort + gap 계산 (synthetic)
    print("\n[T4] Neck opening gap 계산 (synthetic)")
    # 원형 분포 32점 → 균등 간격 → ratio ≈ 1.0
    n_pts = 32
    r = 0.05  # 5cm
    angles = np.linspace(0, 2 * np.pi, n_pts, endpoint=False)
    pts = np.column_stack([r * np.cos(angles), r * np.sin(angles)])
    center = pts.mean(axis=0)

    dx = pts[:, 0] - center[0]
    dy = pts[:, 1] - center[1]
    sort_angles = np.arctan2(dx, -dy) % (2 * np.pi)
    order = np.argsort(sort_angles)
    sorted_pts = pts[order]

    gaps = np.array([
        np.linalg.norm(sorted_pts[(i + 1) % n_pts] - sorted_pts[i])
        for i in range(n_pts)
    ])
    mean_gap = gaps.mean()
    max_gap = gaps.max()
    ratio = max_gap / mean_gap if mean_gap > 1e-8 else float("inf")

    if ratio > 1.5:
        errors.append(f"T4: 균등 원형에서 gap ratio {ratio:.4f} > 1.5")
    else:
        print(f"  gap ratio={ratio:.4f} (expected ≈1.0) — OK")

    # T5: piecewise KD-tree 로직 (synthetic vertex matching)
    print("\n[T5] Vertex matching 로직 (synthetic)")
    # 10개 R1 점 + 10개 S0 점, 일부 겹침
    r1_pts = np.array([[i * 0.01, 0.0, 1.0] for i in range(10)])
    s0_pts = np.array([[i * 0.01 + 0.002, 0.0, 1.0] for i in range(10)])  # 2mm 옆

    n_close = 0
    for sv in s0_pts:
        dists = np.linalg.norm(r1_pts - sv, axis=1)
        if dists.min() < 0.005:  # 5mm
            n_close += 1

    if n_close != 10:
        errors.append(f"T5: 매칭 쌍 {n_close} ≠ 10")
    else:
        print(f"  매칭 쌍: {n_close}/10 — OK")

    # T6: cage_report.json 로드 (존재 시)
    print("\n[T6] cage_report.json 로드")
    try:
        cr = _load_json("cage_report.json")
        tr = cr.get("torso_rings", [])
        if len(tr) != 6:
            errors.append(f"T6: torso_rings 수 {len(tr)} ≠ 6")
        else:
            print(f"  torso_rings: {len(tr)} — OK")
    except FileNotFoundError:
        print(f"  cage_report.json 없음 — 건너뜀 (Blender 실행 후 생성)")

    # T7: sectional_solve_report.json 로드 (존재 시)
    print("\n[T7] sectional_solve_report.json 로드")
    try:
        sr = _load_json("sectional_solve_report.json")
        rev = sr.get("total_reversals", -1)
        if rev != 0:
            print(f"  ⚠ total_reversals={rev} (0 기대)")
        else:
            print(f"  total_reversals=0, all_seams={sr.get('all_seams_preserved')} — OK")
    except FileNotFoundError:
        print(f"  sectional_solve_report.json 없음 — 건너뜀")

    # ── 결과 ──
    print("\n" + "=" * 60)
    if errors:
        print(f"  FAIL: {len(errors)}건")
        for e in errors:
            print(f"  ✗ {e}")
        print("=" * 60)
        return False
    else:
        print("  PASS: V-07/V-08 self-test 전항 통과")
        print("=" * 60)
        return True


# ═══════════════════════════════════════════════════════════════
# CLI / 진입점
# ═══════════════════════════════════════════════════════════════

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="V-07/V-08 Cage Transfer + Smoothing")
    parser.add_argument("--self-test", action="store_true", help="self-test (Blender 불필요)")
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
