"""
의류 Inflation 스크립트 — 아바타 바디 기준 레이캐스트
Blender 텍스트 에디터에서 Alt+P로 실행

사전 조건:
  - 씬에 아바타 메쉬(Armature 연결)와 의류 메쉬가 있어야 함
  - 의류가 아바타 위에 대략 배치된 상태여야 함
  - Window > Toggle System Console 으로 진행 상황 확인

설정값은 아래 CONFIG 섹션에서 조정
"""
import bpy
import bmesh
import numpy as np
from mathutils import Vector

# ================================================================
# CONFIG — 필요 시 조정
# ================================================================
GARMENT_NAME = "geometry_0"     # 의류 오브젝트 이름 (빈 문자열이면 자동 탐색)
AVATAR_NAME = "body_mesh"       # 아바타 오브젝트 이름 (빈 문자열이면 자동 탐색)
OFFSET_M = 0.010                # 아바타 표면에서 바깥으로 띄울 거리 (m) — 10mm
BLEND_FACTOR = 0.85             # 원본↔투영 블렌딩 (1.0=완전 투영, 0.0=원본 유지)
SKIP_SLEEVES_X = 0.28           # |X| > 이 값이면 소매로 간주, 부풀리기 약하게 적용
SLEEVE_BLEND = 0.5              # 소매 영역 블렌딩 (몸통보다 약하게)
# ================================================================

print("\n" + "=" * 60)
print("  의류 Inflation 스크립트 시작")
print("=" * 60)

# --- 오브젝트 찾기 ---
def find_objects():
    avatar = None
    garment = None

    if AVATAR_NAME:
        avatar = bpy.data.objects.get(AVATAR_NAME)
    if GARMENT_NAME:
        garment = bpy.data.objects.get(GARMENT_NAME)

    # 자동 탐색
    if avatar is None or garment is None:
        for obj in bpy.context.scene.objects:
            if obj.type != 'MESH':
                continue
            if obj.find_armature() and avatar is None:
                avatar = obj
            elif not obj.find_armature() and len(obj.data.vertices) > 1000 and garment is None:
                garment = obj

    return avatar, garment

avatar_obj, garment_obj = find_objects()

if not avatar_obj:
    raise RuntimeError("아바타 메쉬를 찾을 수 없습니다. AVATAR_NAME을 확인하세요.")
if not garment_obj:
    raise RuntimeError("의류 메쉬를 찾을 수 없습니다. GARMENT_NAME을 확인하세요.")

print(f"\n  아바타: '{avatar_obj.name}' ({len(avatar_obj.data.vertices):,} verts)")
print(f"  의류:   '{garment_obj.name}' ({len(garment_obj.data.vertices):,} verts)")

# --- 아바타 중심축 계산 ---
# 아바타의 X 중심선을 기준으로 spine line 추정
av_mat = avatar_obj.matrix_world
av_verts_world = np.array([(av_mat @ v.co).to_tuple() for v in avatar_obj.data.vertices])

# 몸통 중심 (X 중심, Y 중심)
torso_mask = np.abs(av_verts_world[:, 0]) < 0.15  # 몸통 중심 30cm 폭
torso_verts = av_verts_world[torso_mask]
spine_x = np.median(torso_verts[:, 0])
spine_y = np.median(torso_verts[:, 1])

print(f"\n  아바타 spine 중심: X={spine_x*100:.1f}cm, Y={spine_y*100:.1f}cm")

# --- 아바타 BVHTree 준비 (레이캐스트용) ---
from mathutils.bvhtree import BVHTree

# 아바타 메쉬를 evaluated(모디파이어 적용 후) 상태로 가져오기
depsgraph = bpy.context.evaluated_depsgraph_get()
avatar_eval = avatar_obj.evaluated_get(depsgraph)
avatar_mesh_eval = avatar_eval.to_mesh()

# 월드 좌표로 변환된 BVH 트리
bvh_verts = [(av_mat @ v.co) for v in avatar_mesh_eval.vertices]
bvh_polys = [p.vertices for p in avatar_mesh_eval.polygons]
bvh_tree = BVHTree.FromPolygons(bvh_verts, bvh_polys)

print(f"  BVHTree 생성 완료 (폴리곤 {len(bvh_polys):,}개)")

# --- 의류 버텍스 Inflation ---
g_mat = garment_obj.matrix_world
g_mat_inv = g_mat.inverted()

# BMesh로 작업 (undo 가능)
bm = bmesh.new()
bm.from_mesh(garment_obj.data)
bm.verts.ensure_lookup_table()

total = len(bm.verts)
moved = 0
skipped = 0
failed = 0

print(f"\n  Inflation 시작... ({total:,} 버텍스)")
print(f"  오프셋: {OFFSET_M*1000:.0f}mm / 블렌드: {BLEND_FACTOR:.0%} / 소매 블렌드: {SLEEVE_BLEND:.0%}")

progress_step = max(total // 20, 1)

for i, vert in enumerate(bm.verts):
    if i % progress_step == 0:
        pct = i / total * 100
        print(f"    진행: {pct:.0f}% ({i:,}/{total:,}) moved={moved} skipped={skipped} failed={failed}")

    # 월드 좌표
    world_pos = g_mat @ vert.co

    # spine 중심에서 이 버텍스까지 방향 (XY 평면, Z는 유지)
    dx = world_pos.x - spine_x
    dy = world_pos.y - spine_y

    dist_xy = (dx**2 + dy**2) ** 0.5

    if dist_xy < 0.001:
        skipped += 1
        continue

    # 정규화된 방향 (XY 평면에서 바깥 방향)
    dir_x = dx / dist_xy
    dir_y = dy / dist_xy

    # 레이캐스트: spine 중심 → 바깥 방향
    ray_origin = Vector((spine_x, spine_y, world_pos.z))
    ray_dir = Vector((dir_x, dir_y, 0.0))

    hit_loc, hit_normal, hit_index, hit_dist = bvh_tree.ray_cast(ray_origin, ray_dir)

    if hit_loc is None:
        # 반대 방향도 시도
        hit_loc, hit_normal, hit_index, hit_dist = bvh_tree.ray_cast(ray_origin, -ray_dir)
        if hit_loc is not None:
            # 반대 방향 히트 → 방향 반전
            ray_dir = -ray_dir
            dir_x, dir_y = -dir_x, -dir_y

    if hit_loc is None:
        failed += 1
        continue

    # 목표 위치: 바디 표면 + offset (바깥 방향)
    target_world = Vector((
        hit_loc.x + dir_x * OFFSET_M,
        hit_loc.y + dir_y * OFFSET_M,
        world_pos.z  # Z(높이)는 유지
    ))

    # 소매 vs 몸통 판별
    is_sleeve = abs(world_pos.x - spine_x) > SKIP_SLEEVES_X
    blend = SLEEVE_BLEND if is_sleeve else BLEND_FACTOR

    # 블렌딩: 원본 ↔ 목표
    blended_world = world_pos.lerp(target_world, blend)

    # 로컬 좌표로 변환하여 적용
    new_local = g_mat_inv @ blended_world
    vert.co = new_local

    moved += 1

print(f"\n    완료: moved={moved:,} skipped={skipped:,} failed={failed:,}")

# --- 결과 적용 ---
bm.to_mesh(garment_obj.data)
bm.free()
garment_obj.data.update()

# cleanup
avatar_eval.to_mesh_clear()

# --- 결과 측정 ---
print(f"\n{'─' * 60}")
print(f"  Inflation 결과 측정")
print(f"{'─' * 60}")

g_verts_after = np.array([(g_mat @ v.co).to_tuple() for v in garment_obj.data.vertices])
x, y, z = g_verts_after[:,0], g_verts_after[:,1], g_verts_after[:,2]

print(f"\n  변환 후 바운딩 박스:")
print(f"    좌우(X): {(x.max()-x.min())*100:.1f}cm")
print(f"    앞뒤(Y): {(y.max()-y.min())*100:.1f}cm  ← 이 값이 커져야 함")
print(f"    높이(Z): {(z.max()-z.min())*100:.1f}cm")

print(f"\n  높이별 앞뒤 깊이:")
print(f"  {'높이(Z)':>10}  {'좌우폭':>8}  {'앞뒤깊이':>8}  {'비율':>7}")
z_min, z_max = z.min(), z.max()
for ratio in [0.1, 0.3, 0.5, 0.7, 0.9]:
    z_level = z_min + (z_max - z_min) * ratio
    mask = (np.abs(z - z_level) < 0.02) & (np.abs(x) < 0.25)
    sv = g_verts_after[mask]
    if len(sv) > 3:
        w = (sv[:,0].max() - sv[:,0].min()) * 100
        d = (sv[:,1].max() - sv[:,1].min()) * 100
        r = w / d if d > 0.1 else 999
        print(f"  {z_level*100:9.1f}cm  {w:7.1f}cm  {d:7.1f}cm  {r:6.1f}:1")

# 아바타 가슴 비교
chest_z = av_verts_world[:,2].min() + (av_verts_world[:,2].max()-av_verts_world[:,2].min()) * 0.70
av_chest = av_verts_world[(np.abs(av_verts_world[:,2] - chest_z) < 0.03) & (np.abs(av_verts_world[:,0]) < 0.2)]
g_chest = g_verts_after[(np.abs(g_verts_after[:,2] - chest_z) < 0.03) & (np.abs(g_verts_after[:,0]) < 0.25)]

if len(av_chest) > 0 and len(g_chest) > 0:
    av_d = (av_chest[:,1].max() - av_chest[:,1].min()) * 100
    g_d = (g_chest[:,1].max() - g_chest[:,1].min()) * 100
    print(f"\n  가슴 높이 비교 (Z={chest_z*100:.0f}cm):")
    print(f"    아바타 깊이: {av_d:.1f}cm")
    print(f"    의류 깊이:   {g_d:.1f}cm")
    if g_d > av_d:
        print(f"    ✅ 여유: +{g_d-av_d:.1f}cm")
    else:
        print(f"    ⚠️ 부족: -{av_d-g_d:.1f}cm")

print(f"\n{'=' * 60}")
print(f"  완료! Ctrl+Z로 되돌릴 수 있습니다")
print(f"  결과가 좋으면 다음 단계: Decimate → Data Transfer → 리깅")
print(f"{'=' * 60}\n")
