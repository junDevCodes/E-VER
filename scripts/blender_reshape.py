"""
의류 단면 리셰이핑 스크립트
납작한 의류의 단면을 타원형으로 변환 (둘레 보존, 형태만 변경)

원리:
  납작한 단면의 앞판/뒷판 버텍스를 타원 위의 좌표로 리매핑
  너비는 줄어들고 깊이가 늘어나되, 전체 둘레(재료)는 보존

Blender 텍스트 에디터에서 Alt+P로 실행
결과는 System Console에 출력 (Window > Toggle System Console)
Ctrl+Z로 되돌릴 수 있음
"""
import bpy
import bmesh
import numpy as np
from mathutils import Vector
from math import pi, cos, sin

# ================================================================
# CONFIG
# ================================================================
GARMENT_NAME = "geometry_0"
AVATAR_NAME = "body_mesh"

OFFSET_M = 0.012          # 바디 표면에서 띄울 거리 (12mm, 맨투맨 여유)
BLEND = 0.90               # 변형 강도 (1.0=완전 변형, 0.0=원본)
SLEEVE_BLEND = 0.70        # 소매 영역 변형 강도

# 소매 분리 기준 — 바디 중심에서 X 거리가 이 값 이상이면 소매
SLEEVE_X_THRESHOLD = 0.22

# 소매 각도 보정 (도 단위, 양수=위로)
# 아바타 T-pose와 의류 소매 각도가 다르면 여기서 조정
SLEEVE_ANGLE_DEG = 0.0

# ================================================================

print("\n" + "=" * 60)
print("  의류 단면 리셰이핑")
print("=" * 60)

# --- 오브젝트 ---
garment = bpy.data.objects.get(GARMENT_NAME)
avatar = bpy.data.objects.get(AVATAR_NAME)

if not garment:
    raise RuntimeError(f"'{GARMENT_NAME}' 오브젝트를 찾을 수 없습니다")
if not avatar:
    raise RuntimeError(f"'{AVATAR_NAME}' 오브젝트를 찾을 수 없습니다")

g_mat = garment.matrix_world
g_mat_inv = g_mat.inverted()
a_mat = avatar.matrix_world

# --- 모든 버텍스를 월드 좌표로 ---
print("\n  버텍스 로딩...")
g_verts_world = np.array([(g_mat @ v.co).to_tuple() for v in garment.data.vertices])
a_verts_world = np.array([(a_mat @ v.co).to_tuple() for v in avatar.data.vertices])

print(f"  의류: {len(g_verts_world):,} verts")
print(f"  아바타: {len(a_verts_world):,} verts")

# --- 바디 중심축 ---
# 몸통 중심 (|X| < 15cm 범위의 버텍스 중앙)
body_center_x_val = float(np.median(a_verts_world[:, 0]))
torso_mask = np.abs(a_verts_world[:, 0] - body_center_x_val) < 0.15
body_center_y_val = float(np.median(a_verts_world[torso_mask, 1]))

print(f"  바디 중심: X={body_center_x_val*100:.1f}cm, Y={body_center_y_val*100:.1f}cm")

# --- 바디 단면 프로파일 (높이별) ---
print("\n  바디 단면 프로파일 계산...")

g_z_min = float(g_verts_world[:, 2].min())
g_z_max = float(g_verts_world[:, 2].max())

# 높이별 바디 너비/깊이 사전 계산
NUM_SLICES = 60
z_samples = np.linspace(g_z_min - 0.05, g_z_max + 0.05, NUM_SLICES)

body_profiles = []  # [(z, half_width, half_depth, center_x, center_y)]

for z in z_samples:
    mask = (np.abs(a_verts_world[:, 2] - z) < 0.025) & \
           (np.abs(a_verts_world[:, 0] - body_center_x_val) < 0.22)
    bv = a_verts_world[mask]
    if len(bv) > 10:
        hw = (bv[:, 0].max() - bv[:, 0].min()) / 2
        hd = (bv[:, 1].max() - bv[:, 1].min()) / 2
        cx = (bv[:, 0].max() + bv[:, 0].min()) / 2
        cy = (bv[:, 1].max() + bv[:, 1].min()) / 2
        body_profiles.append((float(z), float(hw), float(hd), float(cx), float(cy)))

body_profiles.sort(key=lambda x: x[0])
body_z_arr = np.array([p[0] for p in body_profiles])

print(f"  바디 프로파일: {len(body_profiles)} 슬라이스")

def interp_body(z):
    """높이 z에서 바디 단면을 보간"""
    if len(body_profiles) == 0:
        return 0.18, 0.15, body_center_x_val, body_center_y_val

    idx = np.searchsorted(body_z_arr, z)
    idx = max(1, min(idx, len(body_profiles) - 1))

    z0, hw0, hd0, cx0, cy0 = body_profiles[idx - 1]
    z1, hw1, hd1, cx1, cy1 = body_profiles[idx]

    dz = z1 - z0
    if dz < 0.001:
        t = 0.5
    else:
        t = (z - z0) / dz
        t = max(0, min(1, t))

    return (
        hw0 + (hw1 - hw0) * t,
        hd0 + (hd1 - hd0) * t,
        cx0 + (cx1 - cx0) * t,
        cy0 + (cy1 - cy0) * t,
    )

# --- 의류 단면 프로파일 (높이별) ---
print("  의류 단면 프로파일 계산...")

garment_profiles = []

for z in z_samples:
    mask = (np.abs(g_verts_world[:, 2] - z) < 0.02) & \
           (np.abs(g_verts_world[:, 0] - body_center_x_val) < SLEEVE_X_THRESHOLD)
    gv = g_verts_world[mask]
    if len(gv) > 5:
        x_min = float(gv[:, 0].min())
        x_max = float(gv[:, 0].max())
        y_center = float((gv[:, 1].max() + gv[:, 1].min()) / 2)
        garment_profiles.append((float(z), x_min, x_max, y_center))

garment_profiles.sort(key=lambda x: x[0])
gp_z_arr = np.array([p[0] for p in garment_profiles])

print(f"  의류 프로파일: {len(garment_profiles)} 슬라이스")

def interp_garment(z):
    """높이 z에서 의류 단면 범위를 보간"""
    if len(garment_profiles) == 0:
        return -0.25, 0.25, 0.0

    idx = np.searchsorted(gp_z_arr, z)
    idx = max(1, min(idx, len(garment_profiles) - 1))

    z0, xmin0, xmax0, yc0 = garment_profiles[idx - 1]
    z1, xmin1, xmax1, yc1 = garment_profiles[idx]

    dz = z1 - z0
    if dz < 0.001:
        t = 0.5
    else:
        t = (z - z0) / dz
        t = max(0, min(1, t))

    return (
        xmin0 + (xmin1 - xmin0) * t,
        xmax0 + (xmax1 - xmax0) * t,
        yc0 + (yc1 - yc0) * t,
    )

# --- 메인 변환 ---
print(f"\n  리셰이핑 시작...")
print(f"  offset={OFFSET_M*1000:.0f}mm, blend={BLEND:.0%}, sleeve_blend={SLEEVE_BLEND:.0%}")

bm = bmesh.new()
bm.from_mesh(garment.data)
bm.verts.ensure_lookup_table()

total = len(bm.verts)
moved_torso = 0
moved_sleeve = 0
skipped = 0

progress_step = max(total // 10, 1)

for i, vert in enumerate(bm.verts):
    if i % progress_step == 0:
        print(f"    {i/total*100:.0f}%...")

    world_pos = g_mat @ vert.co
    wx, wy, wz = world_pos.x, world_pos.y, world_pos.z

    # 의류 Z 범위 밖이면 스킵
    if wz < g_z_min - 0.01 or wz > g_z_max + 0.01:
        skipped += 1
        continue

    # 바디 단면 가져오기
    b_hw, b_hd, b_cx, b_cy = interp_body(wz)

    # 타원 목표 (바디 + offset)
    target_hw = b_hw + OFFSET_M  # 타원 반너비
    target_hd = b_hd + OFFSET_M  # 타원 반깊이

    # 바디 중심에서 X 거리
    x_from_center = abs(wx - b_cx)

    # 소매 vs 몸통 판별
    is_sleeve = x_from_center > SLEEVE_X_THRESHOLD
    blend = SLEEVE_BLEND if is_sleeve else BLEND

    if is_sleeve:
        # --- 소매: 간단한 Y 스케일링 ---
        # 소매는 팔을 감싸야 하므로, 바디 팔 깊이 기준으로 Y를 넓힘
        # 팔 단면은 대략 원형이므로 X 크기 ≈ Y 크기
        g_xmin, g_xmax, g_yc = interp_garment(wz)

        # 소매의 현재 Y 범위는 매우 작음 → 팔 두께만큼 확장
        # 팔 반경 대략 5cm
        arm_radius = 0.05

        # 현재 Y 오프셋 (소매 중심에서)
        y_offset = wy - g_yc

        # Y 방향으로 팔 감싸도록 확장
        if abs(y_offset) < 0.001:
            y_offset = 0.001

        target_y = g_yc + y_offset * (arm_radius * 2 + OFFSET_M * 2) / max(abs(g_yc - wy) * 2, 0.05)
        target_y = max(min(target_y, g_yc + arm_radius + OFFSET_M), g_yc - arm_radius - OFFSET_M)

        target_world = Vector((wx, target_y, wz))
        blended = world_pos.lerp(target_world, blend)
        vert.co = g_mat_inv @ blended
        moved_sleeve += 1
    else:
        # --- 몸통: 납작 → 타원 리매핑 ---
        g_xmin, g_xmax, g_yc = interp_garment(wz)
        g_width = g_xmax - g_xmin

        if g_width < 0.01:
            skipped += 1
            continue

        # 정규화된 X 위치 (0=왼쪽 끝, 1=오른쪽 끝)
        t_x = (wx - g_xmin) / g_width
        t_x = max(0.0, min(1.0, t_x))

        # 앞판 / 뒷판 판별
        is_front = wy >= g_yc

        # 타원 위 각도 매핑
        # 앞판: 오른쪽(0) → 위(π/2) → 왼쪽(π)
        # 뒷판: 왼쪽(π) → 아래(3π/2) → 오른쪽(2π)
        if is_front:
            theta = pi * (1.0 - t_x)
        else:
            theta = pi + pi * t_x

        # 타원 위 목표 좌표
        new_x = b_cx + target_hw * cos(theta)
        new_y = b_cy + target_hd * sin(theta)

        target_world = Vector((new_x, new_y, wz))

        # 블렌딩
        blended = world_pos.lerp(target_world, blend)
        vert.co = g_mat_inv @ blended
        moved_torso += 1

# --- 적용 ---
bm.to_mesh(garment.data)
bm.free()
garment.data.update()

print(f"\n  결과:")
print(f"    몸통 변환: {moved_torso:,}")
print(f"    소매 변환: {moved_sleeve:,}")
print(f"    스킵:      {skipped:,}")

# --- 결과 측정 ---
g_after = np.array([(g_mat @ v.co).to_tuple() for v in garment.data.vertices])

print(f"\n  변환 후 치수:")
print(f"    좌우(X): {(g_after[:,0].max()-g_after[:,0].min())*100:.1f}cm")
print(f"    앞뒤(Y): {(g_after[:,1].max()-g_after[:,1].min())*100:.1f}cm")
print(f"    높이(Z): {(g_after[:,2].max()-g_after[:,2].min())*100:.1f}cm")

# 단면 비교
print(f"\n  높이별 몸통 단면:")
print(f"  {'높이':>8}  {'좌우폭':>8}  {'앞뒤깊이':>8}  {'비율':>6}")
for ratio in [0.2, 0.4, 0.5, 0.6, 0.8]:
    z_level = g_z_min + (g_z_max - g_z_min) * ratio
    mask = (np.abs(g_after[:, 2] - z_level) < 0.02) & \
           (np.abs(g_after[:, 0] - body_center_x_val) < 0.25)
    sv = g_after[mask]
    if len(sv) > 3:
        w = (sv[:, 0].max() - sv[:, 0].min()) * 100
        d = (sv[:, 1].max() - sv[:, 1].min()) * 100
        r = w / d if d > 0.1 else 999
        print(f"  {z_level*100:7.1f}cm  {w:7.1f}cm  {d:7.1f}cm  {r:5.1f}:1")

# 바디 대비
bz = g_z_min + (g_z_max - g_z_min) * 0.5
b_hw, b_hd, _, _ = interp_body(bz)
mid_mask = (np.abs(g_after[:, 2] - bz) < 0.02) & \
           (np.abs(g_after[:, 0] - body_center_x_val) < 0.25)
mid_sv = g_after[mid_mask]
if len(mid_sv) > 3:
    gd = (mid_sv[:, 1].max() - mid_sv[:, 1].min()) * 100
    bd = b_hd * 2 * 100
    if gd > bd:
        print(f"\n  ✅ 중앙 높이: 의류 {gd:.1f}cm > 바디 {bd:.1f}cm (여유 {gd-bd:.1f}cm)")
    else:
        print(f"\n  ⚠️ 중앙 높이: 의류 {gd:.1f}cm < 바디 {bd:.1f}cm (부족 {bd-gd:.1f}cm)")

print(f"\n{'=' * 60}")
print(f"  완료! Ctrl+Z로 되돌릴 수 있음")
print(f"{'=' * 60}\n")
