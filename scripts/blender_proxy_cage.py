"""
Proxy Cage Builder — V-01 + V-02 + V-03

Torso 6-Ring (32v) + Sleeve 5-Ring (16v) × 2 프록시 케이지를 생성하고
Body 단면을 계측하여 JSON 리포트를 출력한다.

Blender 텍스트 에디터에서 Alt+P로 실행
Window > Toggle System Console 로 진행 확인

입력:
  - rigged_avatar.glb (body_mesh + body_world Armature, 씬에 로드됨)
  - garment_*_* 메시 (body에서 추출된 의류, 같은 씬)
  - ANC_* / SL_* Empty (선택 — 없으면 Armature 본에서 자동 추정)

출력:
  - cage_torso 메시 (6 ring × 32 verts = 192 verts)
  - cage_sleeve_L, cage_sleeve_R 메시 (5 ring × 16 verts × 2 = 160 verts)
  - scripts/cage_report.json (ring 위치 + body 계측 + seam landmark)

의존성: garment_volumize_config.py (같은 scripts/ 디렉토리)
"""

import bpy
import bmesh
import json
import math
import sys
import os
import numpy as np
from mathutils import Vector
from pathlib import Path


# ═══════════════════════════════════════════════════════════════
# CONFIG 로드
# ═══════════════════════════════════════════════════════════════

# ── Blender 텍스트 에디터 경로 문제 해결 ──────────────────────
# Blender 텍스트 에디터에서는 __file__, cwd 모두 Blender 설치 경로를 가리킴.
# 아래 SCRIPTS_DIR에 프로젝트 scripts/ 절대 경로를 설정하면 확실히 동작합니다.
SCRIPTS_DIR = r"C:\Users\SSAFY\Desktop\workspace\S14P21M104\scripts"

# ── 확정된 scripts 디렉토리 (config 로드 성공 시 자동 캐싱) ──
_RESOLVED_DIR: Path | None = None


def _find_scripts_dirs() -> list[Path]:
    """파일이 있을 수 있는 디렉토리 후보 목록."""
    dirs: list[Path] = []

    # 0. 이미 확정된 경로
    if _RESOLVED_DIR:
        dirs.append(_RESOLVED_DIR)

    # 1. 사용자 명시 경로
    if SCRIPTS_DIR:
        dirs.append(Path(SCRIPTS_DIR))

    # 2. __file__ 기반 (CLI / 외부 실행)
    try:
        d = Path(__file__).resolve().parent
        if len(d.parts) > 2:  # C:\ 같은 루트 제외
            dirs.append(d)
    except NameError:
        pass

    # 3. Blend 파일 저장 경로 기반
    if bpy.data.filepath:
        blend_dir = Path(bpy.data.filepath).parent
        dirs.append(blend_dir / "scripts")
        dirs.append(blend_dir)

    # 4. Blender 텍스트 블록의 외부 파일 경로
    for txt in bpy.data.texts:
        fp = txt.filepath
        if fp:
            try:
                txt_dir = Path(bpy.path.abspath(fp)).resolve().parent
                if len(txt_dir.parts) > 2:
                    dirs.append(txt_dir)
            except Exception:
                pass

    # 5. CWD 기반
    dirs.append(Path.cwd() / "scripts")
    dirs.append(Path.cwd())

    return dirs


def _resolve_path(filename: str) -> Path:
    """파일 경로를 확정한다. 존재하는 파일이면 그 경로, 없으면 _RESOLVED_DIR 기반."""
    global _RESOLVED_DIR
    candidates = [d / filename for d in _find_scripts_dirs()]
    for p in candidates:
        if p.exists():
            _RESOLVED_DIR = p.parent  # 성공 경로 캐싱
            return p
    # 못 찾은 경우 — _RESOLVED_DIR 또는 SCRIPTS_DIR 기반 리턴 (쓰기용)
    if _RESOLVED_DIR:
        return _RESOLVED_DIR / filename
    if SCRIPTS_DIR:
        return Path(SCRIPTS_DIR) / filename
    raise FileNotFoundError(
        f"{filename}를 찾을 수 없습니다.\n"
        f"후보: {candidates}\n"
        f"해결: 스크립트 상단 SCRIPTS_DIR 변수를 확인하세요."
    )


def _load_config():
    """garment_volumize_config.py를 로드하여 네임스페이스로 반환."""
    p = _resolve_path("garment_volumize_config.py")
    if not p.exists():
        raise FileNotFoundError(
            f"garment_volumize_config.py를 찾을 수 없습니다: {p}\n"
            f"해결: SCRIPTS_DIR = r\"{p.parent}\" 을 확인하세요."
        )
    ns = {}
    exec(p.read_text(encoding="utf-8"), ns)
    print(f"  [OK] Config 로드: {p}")
    return ns


CFG = _load_config()

cm_to_m = CFG["cm_to_m"]
m_to_cm = CFG["m_to_cm"]
ellipse_perimeter_ramanujan = CFG["ellipse_perimeter_ramanujan"]
TORSO_VPR = CFG["TORSO_VERTS_PER_RING"]      # 32
SLEEVE_VPR = CFG["SLEEVE_VERTS_PER_RING"]     # 16
TORSO_RC = CFG["TORSO_RING_COUNT"]             # 6
SLEEVE_RC = CFG["SLEEVE_RING_COUNT"]           # 5
RING_Z_TOL_CM = CFG["RING_Z_TOLERANCE_CM"]     # 1.0
TORSO_RINGS = CFG["TORSO_RINGS"]
SLEEVE_RINGS = CFG["SLEEVE_RINGS"]
SILHOUETTE_PROFILES = CFG["SILHOUETTE_PROFILES"]
DEFAULT_PROFILE = CFG["DEFAULT_SILHOUETTE_PROFILE"]
TEMPLATE_RATIO = CFG["TEMPLATE_RATIO"]
ANCHOR_NAMES = CFG["ANCHOR_NAMES"]
SEAM_LANDMARK_NAMES = CFG["SEAM_LANDMARK_NAMES"]

# ─── 프로필 상수 미리 추출 (V-03 a_min/b_min용) ──────────
_profile = SILHOUETTE_PROFILES[DEFAULT_PROFILE]
CLEAR_SIDE_M = _profile.side_m()
CLEAR_FB_M = _profile.front_back_m()
CLEAR_SLEEVE_M = _profile.sleeve_m()


# ═══════════════════════════════════════════════════════════════
# Phase 0: 씬 탐색
# ═══════════════════════════════════════════════════════════════

def find_scene_objects():
    """씬에서 아바타, 의류, Armature를 찾는다."""
    avatar = garment = armature = None

    for obj in bpy.context.scene.objects:
        if obj.type == "ARMATURE":
            armature = obj
        elif obj.type == "MESH":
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
                    if not armature:
                        armature = obj.find_armature()

    return avatar, garment, armature


# ═══════════════════════════════════════════════════════════════
# Phase 1: 앵커 추정
# ═══════════════════════════════════════════════════════════════

def _bone_world(armature, bone_name, endpoint="head"):
    """Armature 본의 world 위치 반환. endpoint='head' 또는 'tail'."""
    bone = armature.data.bones.get(bone_name)
    if bone is None:
        return None
    pos = bone.head_local if endpoint == "head" else bone.tail_local
    return armature.matrix_world @ pos


def estimate_anchors(armature, garment):
    """Armature 본 위치에서 앵커를 추정한다."""
    anc = {}

    # ANC_hps — c_neck head
    p = _bone_world(armature, "c_neck", "head")
    if p:
        anc["ANC_hps"] = Vector(p)

    # ANC_shoulder_L/R — l_uparm/r_uparm head
    for side, prefix in [("L", "l_"), ("R", "r_")]:
        p = _bone_world(armature, f"{prefix}uparm", "head")
        if p:
            anc[f"ANC_shoulder_{side}"] = Vector(p)

    # ANC_armhole_L/R — shoulder에서 Z 5cm 아래
    for side in ["L", "R"]:
        sh = anc.get(f"ANC_shoulder_{side}")
        if sh:
            ah = sh.copy()
            ah.z -= cm_to_m(5)
            anc[f"ANC_armhole_{side}"] = ah

    # ANC_cuff_L/R — l_wrist/r_wrist tail
    for side, prefix in [("L", "l_"), ("R", "r_")]:
        p = _bone_world(armature, f"{prefix}wrist", "tail")
        if p:
            anc[f"ANC_cuff_{side}"] = Vector(p)

    # ANC_hem_center — 의류 최저 Z 근처 중앙 (|X| < 15cm)
    if garment:
        g_mat = garment.matrix_world
        verts = [(g_mat @ v.co) for v in garment.data.vertices]
        z_min = min(v.z for v in verts)
        bot = [v for v in verts if v.z < z_min + cm_to_m(2) and abs(v.x) < cm_to_m(15)]
        if bot:
            cx = sum(v.x for v in bot) / len(bot)
            cy = sum(v.y for v in bot) / len(bot)
            cz = sum(v.z for v in bot) / len(bot)
            anc["ANC_hem_center"] = Vector((cx, cy, cz))

    return anc


def get_anchors(armature, garment):
    """ANC_* Empty 우선, 없으면 Armature 추정."""
    anc = {}

    # Empty에서 수집
    for name in ANCHOR_NAMES:
        obj = bpy.data.objects.get(name)
        if obj:
            anc[name] = Vector(obj.matrix_world.translation)

    if len(anc) >= 6:
        print(f"  앵커 {len(anc)}개 Empty에서 수집")
        return anc

    # 보완 추정
    print(f"  Empty 앵커 {len(anc)}개 → Armature에서 보완")
    estimated = estimate_anchors(armature, garment)
    for name, pos in estimated.items():
        if name not in anc:
            anc[name] = pos

    return anc


def create_anchor_empties(anchors):
    """추정된 앵커 위치에 Empty를 생성 (없는 것만)."""
    created = 0
    for name, pos in anchors.items():
        if bpy.data.objects.get(name):
            continue
        empty = bpy.data.objects.new(name, None)
        empty.empty_display_type = "SINGLE_ARROW"
        empty.empty_display_size = 0.02
        empty.location = pos
        bpy.context.collection.objects.link(empty)
        created += 1
    if created:
        print(f"  앵커 Empty {created}개 생성")


# ═══════════════════════════════════════════════════════════════
# Torso Ring Z 높이 계산
# ═══════════════════════════════════════════════════════════════

def compute_torso_ring_z(anc):
    """앵커에서 torso ring 6개의 Z 높이를 계산한다."""
    rz = {}

    # R5 hem (선행 — R3, R4가 참조)
    rz["R5"] = anc["ANC_hem_center"].z + cm_to_m(1)

    # R0 neck_base
    rz["R0"] = anc["ANC_hps"].z - cm_to_m(2)

    # R1 armhole_bottom
    rz["R1"] = (anc["ANC_armhole_L"].z + anc["ANC_armhole_R"].z) / 2

    # R2 chest
    rz["R2"] = rz["R1"] - cm_to_m(5)

    # R3 waist (midpoint R2-R5)
    rz["R3"] = (rz["R2"] + rz["R5"]) / 2

    # R4 low_torso
    rz["R4"] = rz["R5"] + cm_to_m(7)

    return rz


# ═══════════════════════════════════════════════════════════════
# 단면 샘플링 유틸리티
# ═══════════════════════════════════════════════════════════════

def _world_verts(mesh_obj):
    """메시의 모든 월드 좌표 정점을 (N, 3) ndarray로 반환."""
    mat = mesh_obj.matrix_world
    return np.array([(mat @ v.co).to_tuple() for v in mesh_obj.data.vertices])


def sample_z_slice(world_verts, z, tol, x_range=None):
    """Z 높이 ± tol 내 정점을 추출한다.

    Args:
        world_verts: (N, 3) ndarray
        z: 중심 Z (m)
        tol: 허용 오차 (m)
        x_range: (x_min, x_max) 또는 None

    Returns:
        (M, 3) ndarray — 필터된 정점
    """
    mask = np.abs(world_verts[:, 2] - z) <= tol
    if x_range is not None:
        mask &= (world_verts[:, 0] >= x_range[0]) & (world_verts[:, 0] <= x_range[1])
    return world_verts[mask]


def angular_resample(verts_2d, center, n_verts):
    """2D 단면 정점을 각도 균등 n_verts개로 리샘플링.

    각도 기준: θ=0 → -Y 방향(정면), θ 증가 → clockwise from above
    (front → +X/right → +Y/back → -X/left)

    Returns:
        (n_verts, 2) ndarray 또는 None (정점 부족 시)
    """
    if len(verts_2d) < 4:
        return None

    dx = verts_2d[:, 0] - center[0]
    dy = verts_2d[:, 1] - center[1]
    # atan2(dx, -dy): front(-Y)=0, right(+X)=π/2, back(+Y)=π, left(-X)=3π/2
    angles = np.arctan2(dx, -dy) % (2 * np.pi)

    order = np.argsort(angles)
    s_ang = angles[order]
    s_pts = verts_2d[order]

    # 닫힌 루프
    s_ang = np.append(s_ang, s_ang[0] + 2 * np.pi)
    s_pts = np.vstack([s_pts, s_pts[0:1]])

    target = np.linspace(0, 2 * np.pi, n_verts, endpoint=False)
    out = np.zeros((n_verts, 2))

    for i, ta in enumerate(target):
        idx = np.searchsorted(s_ang, ta)
        idx = max(1, min(idx, len(s_ang) - 1))
        a0, a1 = s_ang[idx - 1], s_ang[idx]
        t = (ta - a0) / (a1 - a0) if abs(a1 - a0) > 1e-12 else 0.5
        out[i] = s_pts[idx - 1] + t * (s_pts[idx] - s_pts[idx - 1])

    return out


def find_seam_landmarks(resampled_2d):
    """리샘플된 ring에서 seam landmark 4개의 인덱스를 찾는다.

    32-vert ring 기준:
      index 0  → center_front (θ=0, -Y)
      index 8  → side_seam_R  (θ=π/2, +X)
      index 16 → center_back  (θ=π, +Y)
      index 24 → side_seam_L  (θ=3π/2, -X)

    Returns:
        dict {name: {'index': int, 'x': float, 'y': float}}
    """
    n = len(resampled_2d)
    q = n // 4
    mapping = {
        "SL_center_front": 0,
        "SL_side_seam_R":  q,
        "SL_center_back":  2 * q,
        "SL_side_seam_L":  3 * q,
    }
    result = {}
    for name, idx in mapping.items():
        result[name] = {
            "index": idx,
            "x": float(resampled_2d[idx, 0]),
            "y": float(resampled_2d[idx, 1]),
        }
    return result


# ═══════════════════════════════════════════════════════════════
# Sleeve 축 & 단면
# ═══════════════════════════════════════════════════════════════

def get_arm_axis(armature, side="L"):
    """Armature에서 팔 축 (shoulder → wrist)을 추출한다.

    Returns:
        origin (Vector), direction (Vector, normalized), length (float, m)
    """
    prefix = "l_" if side == "L" else "r_"
    origin = _bone_world(armature, f"{prefix}uparm", "head")
    end = _bone_world(armature, f"{prefix}wrist", "tail")
    if origin is None or end is None:
        raise ValueError(f"팔 본 없음: {prefix}uparm / {prefix}wrist")

    d = end - origin
    length = d.length
    d.normalize()
    return Vector(origin), d, length


def _perpendicular_basis(axis_dir):
    """축 방향에 수직인 2개 기저벡터 (u, v) 반환."""
    up = Vector((0, 0, 1))
    u = axis_dir.cross(up)
    if u.length < 0.01:
        up = Vector((0, 1, 0))
        u = axis_dir.cross(up)
    u.normalize()
    v = axis_dir.cross(u)
    v.normalize()
    return u, v


def sample_sleeve_section(world_verts, arm_origin, arm_dir, dist, tol):
    """팔 축 위 dist 지점의 수직 평면에서 정점을 추출하고 2D 투영한다.

    Returns:
        verts_3d: (N, 3) 원본 3D 좌표
        verts_2d: (N, 2) 평면 내 u, v 좌표
    """
    center_3d = arm_origin + arm_dir * dist
    u, v = _perpendicular_basis(arm_dir)

    diffs = world_verts - np.array(arm_origin)
    proj = diffs @ np.array(arm_dir)           # 축 위 투영 거리
    mask = np.abs(proj - dist) < tol

    # 축에서 수직 거리 < 25cm (팔 반경 상한)
    perp = diffs - np.outer(proj, np.array(arm_dir))
    perp_dist = np.linalg.norm(perp, axis=1)
    mask &= perp_dist < cm_to_m(25)

    filtered = world_verts[mask]
    if len(filtered) == 0:
        return np.empty((0, 3)), np.empty((0, 2))

    # 2D 투영
    center_np = np.array(center_3d)
    rel = filtered - center_np
    u_np, v_np = np.array(u), np.array(v)
    pts_2d = np.column_stack([rel @ u_np, rel @ v_np])

    return filtered, pts_2d


def reconstruct_sleeve_3d(resampled_2d, arm_origin, arm_dir, dist):
    """2D 리샘플 결과를 3D로 복원한다."""
    center_3d = arm_origin + arm_dir * dist
    u, v = _perpendicular_basis(arm_dir)

    ring_3d = np.zeros((len(resampled_2d), 3))
    for i in range(len(resampled_2d)):
        p = center_3d + u * resampled_2d[i, 0] + v * resampled_2d[i, 1]
        ring_3d[i] = (p.x, p.y, p.z)

    return ring_3d


# ═══════════════════════════════════════════════════════════════
# Body 단면 계측 (V-03)
# ═══════════════════════════════════════════════════════════════

def measure_body_torso(avatar_verts, z, tol, x_range):
    """아바타 body torso 단면을 계측한다.

    Returns:
        dict {body_half_width, body_half_depth, body_center_x, body_center_y} (m)
        또는 None
    """
    sec = sample_z_slice(avatar_verts, z, tol, x_range)
    if len(sec) < 10:
        return None

    x, y = sec[:, 0], sec[:, 1]
    return {
        "body_half_width": float((x.max() - x.min()) / 2),
        "body_half_depth": float((y.max() - y.min()) / 2),
        "body_center_x":  float(x.mean()),
        "body_center_y":  float(y.mean()),
        "n_samples":       int(len(sec)),
    }


def measure_body_arm(avatar_verts, arm_origin, arm_dir, dist, tol):
    """아바타 body 팔 단면의 반지름을 계측한다.

    Returns:
        float (arm body radius, m) 또는 None
    """
    _, pts_2d = sample_sleeve_section(avatar_verts, arm_origin, arm_dir, dist, tol)
    if len(pts_2d) < 4:
        return None

    center = pts_2d.mean(axis=0)
    dists = np.linalg.norm(pts_2d - center, axis=1)

    # 외곽 80% 이상의 평균 → 피부 표면 반지름
    threshold = np.percentile(dists, 80)
    outer = dists[dists >= threshold]
    return float(outer.mean()) if len(outer) > 0 else float(dists.max())


# ═══════════════════════════════════════════════════════════════
# Blender Cage 메시 생성
# ═══════════════════════════════════════════════════════════════

def create_cage_mesh(name, rings_3d, vpr):
    """Blender 메시 오브젝트로 cage를 생성한다.

    Args:
        name:     메시 이름
        rings_3d: list of (vpr, 3) ndarray
        vpr:      verts per ring
    """
    # 기존 삭제
    old = bpy.data.objects.get(name)
    if old:
        bpy.data.objects.remove(old, do_unlink=True)

    me = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()

    # 정점
    bm_rings = []
    for ring in rings_3d:
        row = [bm.verts.new(Vector(v)) for v in ring]
        bm_rings.append(row)
    bm.verts.ensure_lookup_table()

    # Ring 내 닫힌 루프 엣지
    for row in bm_rings:
        for i in range(vpr):
            bm.edges.new((row[i], row[(i + 1) % vpr]))

    # Ring 간 quad face
    for ri in range(len(bm_rings) - 1):
        r0, r1 = bm_rings[ri], bm_rings[ri + 1]
        for i in range(vpr):
            j = (i + 1) % vpr
            try:
                bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            except ValueError:
                pass

    bm.to_mesh(me)
    bm.free()
    me.update()

    obj.display_type = "WIRE"
    return obj


# ═══════════════════════════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════════════════════════

def main():
    print("\n" + "=" * 64)
    print("  Proxy Cage Builder — V-01 / V-02 / V-03")
    print("=" * 64)

    # ── 씬 탐색 ──────────────────────────────────────────────
    avatar, garment, armature = find_scene_objects()

    for label, obj in [("아바타", avatar), ("의류", garment), ("Armature", armature)]:
        if obj is None:
            raise RuntimeError(f"{label}를 찾을 수 없습니다")
        if label != "Armature":
            print(f"  {label}: '{obj.name}' ({len(obj.data.vertices):,} verts)")
        else:
            print(f"  {label}: '{obj.name}' ({len(obj.data.bones)} bones)")

    # 월드 정점 캐시 (반복 연산 방지)
    av_verts = _world_verts(avatar)
    gm_verts = _world_verts(garment)

    # ── 앵커 ─────────────────────────────────────────────────
    print(f"\n[Phase 1] 앵커 수집")
    anc = get_anchors(armature, garment)
    create_anchor_empties(anc)

    print(f"\n  앵커 위치 (cm):")
    for name in sorted(anc):
        p = anc[name]
        print(f"    {name:22s}: ({m_to_cm(p.x):7.1f}, {m_to_cm(p.y):7.1f}, {m_to_cm(p.z):7.1f})")

    # ── Torso Ring Z ─────────────────────────────────────────
    print(f"\n[Phase 2] Torso Ring Z 높이 계산")
    ring_z = compute_torso_ring_z(anc)

    labels = {r.ring_id: r.label for r in TORSO_RINGS}
    ring_ids = ["R0", "R1", "R2", "R3", "R4", "R5"]
    for rid in ring_ids:
        print(f"    {rid} ({labels[rid]:15s}): Z = {m_to_cm(ring_z[rid]):7.1f} cm")

    # ── Torso X 범위 (소매 영역 제외) ─────────────────────
    ah_lx = anc["ANC_armhole_L"].x
    ah_rx = anc["ANC_armhole_R"].x
    torso_xmin = min(ah_lx, ah_rx) - cm_to_m(3)
    torso_xmax = max(ah_lx, ah_rx) + cm_to_m(3)

    # ══════════════════════════════════════════════════════════
    # V-01: Torso 6-Ring + Canonical Cage
    # ══════════════════════════════════════════════════════════
    print(f"\n[V-01] Torso Cage 생성 ({TORSO_RC} rings × {TORSO_VPR} verts)")

    tol_m = cm_to_m(RING_Z_TOL_CM)
    torso_rings_3d = []
    torso_report = []
    seam_lm_all = {}

    for rid in ring_ids:
        z = ring_z[rid]
        x_range = (torso_xmin, torso_xmax)

        # 의류 단면 추출
        g_sec = sample_z_slice(gm_verts, z, tol_m, x_range)
        if len(g_sec) < 8:
            g_sec = sample_z_slice(gm_verts, z, tol_m * 2, x_range)
        if len(g_sec) < 4:
            print(f"    {rid}: ❌ 정점 부족 ({len(g_sec)}) — 더미 ring")
            torso_rings_3d.append(np.zeros((TORSO_VPR, 3)))
            continue

        pts_2d = g_sec[:, :2]
        center = pts_2d.mean(axis=0)

        # seam landmark
        resampled = angular_resample(pts_2d, center, TORSO_VPR)
        if resampled is None:
            torso_rings_3d.append(np.zeros((TORSO_VPR, 3)))
            continue

        seam_lm_all[rid] = find_seam_landmarks(resampled)

        # 2D → 3D (Z 복원)
        ring_3d = np.column_stack([resampled, np.full(TORSO_VPR, z)])
        torso_rings_3d.append(ring_3d)

        # 의류 계측
        g_hw = (pts_2d[:, 0].max() - pts_2d[:, 0].min()) / 2
        g_hd = (pts_2d[:, 1].max() - pts_2d[:, 1].min()) / 2

        # 리샘플된 cage의 정확한 둘레 (arc-length 합산)
        peri_m = 0.0
        for i in range(TORSO_VPR):
            j = (i + 1) % TORSO_VPR
            peri_m += np.linalg.norm(resampled[j] - resampled[i])

        # V-03: body 계측
        body = measure_body_torso(av_verts, z, tol_m, x_range)

        info = {
            "ring_id": rid,
            "label": labels[rid],
            "z_height_cm": round(m_to_cm(z), 2),
            "garment_n_samples": int(len(g_sec)),
            "garment_half_width_cm": round(m_to_cm(g_hw), 2),
            "garment_half_depth_cm": round(m_to_cm(g_hd), 2),
            "garment_perimeter_cm": round(m_to_cm(peri_m), 2),
            "garment_center_x_cm": round(m_to_cm(center[0]), 2),
            "garment_center_y_cm": round(m_to_cm(center[1]), 2),
        }

        if body:
            hw, hd = body["body_half_width"], body["body_half_depth"]
            info["body_half_width_cm"] = round(m_to_cm(hw), 2)
            info["body_half_depth_cm"] = round(m_to_cm(hd), 2)
            info["body_center_x_cm"] = round(m_to_cm(body["body_center_x"]), 2)
            info["body_center_y_cm"] = round(m_to_cm(body["body_center_y"]), 2)
            info["body_n_samples"] = body["n_samples"]
            # a_min / b_min = body 반치수 + silhouette clearance
            info["a_min_cm"] = round(m_to_cm(hw + CLEAR_SIDE_M), 2)
            info["b_min_cm"] = round(m_to_cm(hd + CLEAR_FB_M), 2)

        torso_report.append(info)

        body_str = ""
        if body:
            body_str = f", body {m_to_cm(body['body_half_width'])*2:.1f}×{m_to_cm(body['body_half_depth'])*2:.1f}cm"
        print(f"    {rid} ({labels[rid]:15s}): {len(g_sec):4d} verts, "
              f"garment {m_to_cm(g_hw)*2:.1f}×{m_to_cm(g_hd)*2:.1f}cm, "
              f"P={m_to_cm(peri_m):.1f}cm{body_str}")

    # Cage 메시 생성
    torso_cage = create_cage_mesh("cage_torso", torso_rings_3d, TORSO_VPR)
    n_v = len(torso_cage.data.vertices)
    n_f = len(torso_cage.data.polygons)
    print(f"\n  cage_torso 생성: {n_v} verts, {n_f} faces")

    # ══════════════════════════════════════════════════════════
    # V-02: Sleeve 5-Ring + Canonical Cage
    # ══════════════════════════════════════════════════════════
    print(f"\n[V-02] Sleeve Cage 생성 ({SLEEVE_RC} rings × {SLEEVE_VPR} verts × 2)")

    sleeve_report = {}

    for side in ["L", "R"]:
        print(f"\n  {side} 소매:")

        try:
            arm_orig, arm_dir, arm_len = get_arm_axis(armature, side)
        except ValueError as e:
            print(f"    ❌ {e}")
            continue

        print(f"    팔 축 길이: {m_to_cm(arm_len):.1f} cm")

        # Ring 거리 (arm axis 비율)
        distances = {
            "S0": 0.0,
            "S1": arm_len * 0.20,
            "S2": arm_len * 0.50,
            "S3": arm_len * 0.75,
            "S4": arm_len * 0.95,
        }
        # ANC_cuff로 S4 보정
        cuff = anc.get(f"ANC_cuff_{side}")
        if cuff:
            cuff_dist = (Vector(cuff) - arm_orig).dot(arm_dir)
            if cuff_dist > 0:
                distances["S4"] = cuff_dist

        sleeve_rings_3d = []
        sleeve_data = []
        sleeve_tol = cm_to_m(RING_Z_TOL_CM * 2)

        for srid in ["S0", "S1", "S2", "S3", "S4"]:
            dist = distances[srid]

            # 의류 소매 단면
            _, pts_2d = sample_sleeve_section(gm_verts, arm_orig, arm_dir, dist, sleeve_tol)

            if len(pts_2d) < 4:
                # 허용치 확대 재시도
                _, pts_2d = sample_sleeve_section(gm_verts, arm_orig, arm_dir, dist, sleeve_tol * 2)

            if len(pts_2d) < 4:
                print(f"      {srid}: ❌ 정점 부족 ({len(pts_2d)}) — 더미 ring")
                sleeve_rings_3d.append(np.zeros((SLEEVE_VPR, 3)))
                continue

            center_2d = pts_2d.mean(axis=0)

            # 원형 리샘플 (sleeve는 방향 무관, θ=0 = -v 방향)
            resampled = angular_resample(pts_2d, center_2d, SLEEVE_VPR)
            if resampled is None:
                sleeve_rings_3d.append(np.zeros((SLEEVE_VPR, 3)))
                continue

            # 3D 복원
            ring_3d = reconstruct_sleeve_3d(resampled, arm_orig, arm_dir, dist)
            sleeve_rings_3d.append(ring_3d)

            # 단면 크기
            radius = np.max(np.linalg.norm(pts_2d - center_2d, axis=1))

            # sleeve 둘레
            peri_m = 0.0
            for i in range(SLEEVE_VPR):
                j = (i + 1) % SLEEVE_VPR
                peri_m += np.linalg.norm(resampled[j] - resampled[i])

            # V-03: body arm 반지름
            body_r = measure_body_arm(av_verts, arm_orig, arm_dir, dist, sleeve_tol)

            rd = {
                "ring_id": srid,
                "axis_distance_cm": round(m_to_cm(dist), 2),
                "n_samples": int(len(pts_2d)),
                "sleeve_radius_cm": round(m_to_cm(radius), 2),
                "sleeve_perimeter_cm": round(m_to_cm(peri_m), 2),
            }
            if body_r is not None:
                rd["arm_body_radius_cm"] = round(m_to_cm(body_r), 2)
                rd["r_min_cm"] = round(m_to_cm(body_r + CLEAR_SLEEVE_M), 2)

            sleeve_data.append(rd)

            body_str = f", body_r={m_to_cm(body_r):.1f}cm" if body_r else ""
            print(f"      {srid}: {len(pts_2d):4d} verts, "
                  f"r={m_to_cm(radius):.1f}cm, P={m_to_cm(peri_m):.1f}cm{body_str}")

        # Cage 메시 생성
        cage_name = f"cage_sleeve_{side}"
        if sleeve_rings_3d:
            cage = create_cage_mesh(cage_name, sleeve_rings_3d, SLEEVE_VPR)
            print(f"    {cage_name}: {len(cage.data.vertices)} verts, "
                  f"{len(cage.data.polygons)} faces")

        sleeve_report[side] = sleeve_data

    # ══════════════════════════════════════════════════════════
    # S0 ↔ R1 Seam 연속성 확인
    # ══════════════════════════════════════════════════════════
    print(f"\n[연속성] S0 ↔ R1 Seam 확인")

    r1_idx = 1  # R1 = ring_ids index 1
    r1_ring = torso_rings_3d[r1_idx] if len(torso_rings_3d) > r1_idx else None

    seam_gaps = {}
    if r1_ring is not None and np.any(r1_ring):
        for side in ["L", "R"]:
            cage_obj = bpy.data.objects.get(f"cage_sleeve_{side}")
            if cage_obj and len(cage_obj.data.vertices) >= SLEEVE_VPR:
                s0_verts = np.array(
                    [(cage_obj.matrix_world @ v.co).to_tuple()
                     for v in cage_obj.data.vertices[:SLEEVE_VPR]]
                )
                # S0 ring의 각 정점에서 R1 ring까지 최소 거리
                min_d = min(
                    np.min(np.linalg.norm(r1_ring - sv, axis=1))
                    for sv in s0_verts
                )
                seam_gaps[side] = round(m_to_cm(min_d), 2)
                print(f"    S0_{side} ↔ R1 최소 거리: {m_to_cm(min_d):.2f} cm")

    # ══════════════════════════════════════════════════════════
    # JSON 리포트 저장
    # ══════════════════════════════════════════════════════════
    print(f"\n[리포트] JSON 저장")

    report = {
        "version": "V-01~03",
        "front_direction": "-Y",
        "silhouette_profile": DEFAULT_PROFILE,
        "anchors_cm": {
            name: {
                "x": round(m_to_cm(pos.x), 2),
                "y": round(m_to_cm(pos.y), 2),
                "z": round(m_to_cm(pos.z), 2),
            }
            for name, pos in sorted(anc.items())
        },
        "torso_rings": torso_report,
        "seam_landmarks": {
            rid: {k: {"x": round(m_to_cm(v["x"]), 2), "y": round(m_to_cm(v["y"]), 2)}
                  for k, v in lm.items()}
            for rid, lm in seam_lm_all.items()
        },
        "sleeve_L": sleeve_report.get("L", []),
        "sleeve_R": sleeve_report.get("R", []),
        "s0_r1_seam_gap_cm": seam_gaps,
        "cage_topology": {
            "torso_verts_per_ring": TORSO_VPR,
            "torso_ring_count": TORSO_RC,
            "sleeve_verts_per_ring": SLEEVE_VPR,
            "sleeve_ring_count": SLEEVE_RC,
            "total_cage_verts": TORSO_RC * TORSO_VPR + 2 * SLEEVE_RC * SLEEVE_VPR,
        },
    }

    # 저장 경로 (_RESOLVED_DIR 사용 — config 로드 시 확정됨)
    report_path = _resolve_path("cage_report.json")

    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"  저장: {report_path}")

    # ══════════════════════════════════════════════════════════
    # 결과 요약
    # ══════════════════════════════════════════════════════════
    total = TORSO_RC * TORSO_VPR + 2 * SLEEVE_RC * SLEEVE_VPR
    print(f"\n{'=' * 64}")
    print(f"  Proxy Cage Builder 완료")
    print(f"{'=' * 64}")
    print(f"  cage_torso:    {TORSO_RC} × {TORSO_VPR} = {TORSO_RC * TORSO_VPR} verts")
    print(f"  cage_sleeve_L: {SLEEVE_RC} × {SLEEVE_VPR} = {SLEEVE_RC * SLEEVE_VPR} verts")
    print(f"  cage_sleeve_R: {SLEEVE_RC} × {SLEEVE_VPR} = {SLEEVE_RC * SLEEVE_VPR} verts")
    print(f"  Total cage:    {total} verts")
    print(f"  Profile:       {DEFAULT_PROFILE}")
    print(f"  리포트:        {report_path}")
    print(f"\n  다음 단계:")
    print(f"    1. Blender에서 cage_torso, cage_sleeve_L/R 시각 확인")
    print(f"    2. 앵커 Empty 위치 수동 보정 (필요 시)")
    print(f"    3. V-06 합류: blender_sectional_solve.py (arc-length vertex 재배치)")
    print(f"{'=' * 64}\n")


# ─── 진입점 ──────────────────────────────────────────────────
if __name__ == "__main__":
    main()
else:
    main()
