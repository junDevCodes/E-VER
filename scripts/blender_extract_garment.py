"""
바디 추출 의류 생성 스크립트
rigged_avatar.glb의 body_mesh에서 상반신을 추출하여
리깅된 의류 GLB를 자동 생성

Blender 텍스트 에디터에서 Alt+P로 실행
Window > Toggle System Console 로 진행 확인

결과: 씬에 'garment_top' 오브젝트 생성 (Armature 연결, 가중치 포함)
"""
import bpy
import bmesh
import numpy as np
from mathutils import Vector

# ================================================================
# CONFIG
# ================================================================
AVATAR_MESH_NAME = "body_mesh"
ARMATURE_NAME = "body_world"

# 의류 유형 설정
GARMENT_TYPE = "top"  # top (상의)

# 사이즈별 offset (바디 표면에서 바깥으로 띄울 거리)
SIZE_OFFSETS = {
    "S":  0.006,   # 6mm  - 타이트핏
    "M":  0.009,   # 9mm  - 레귤러
    "L":  0.012,   # 12mm - 루즈핏 (맨투맨)
    "XL": 0.016,   # 16mm - 오버핏
    "XXL": 0.020,  # 20mm - 빅사이즈
}
CURRENT_SIZE = "L"
OFFSET = SIZE_OFFSETS[CURRENT_SIZE]

# 상의 영역 (Z 높이 비율 — 아바타 전체 높이 기준)
TOP_Z_MIN_RATIO = 0.44   # 허리선 (전체 높이의 44%)
TOP_Z_MAX_RATIO = 0.92   # 목 위쪽 (전체 높이의 92%)

# 소매 포함 여부
INCLUDE_SLEEVES = True

# 소매 X 범위 (바디 중심에서 이 거리까지 포함)
SLEEVE_X_MAX = 0.63  # 63cm (손목까지 포함)

# Decimate 목표 정점 수
TARGET_VERTS = 8000

# export 경로 (None이면 export 안 함, 씬에만 남김)
EXPORT_PATH = None  # 예: "//rigged_garment_L.glb"

# ================================================================

print("\n" + "=" * 60)
print(f"  바디 추출 의류 생성 — {GARMENT_TYPE} / {CURRENT_SIZE}")
print("=" * 60)

# --- 오브젝트 확인 ---
avatar_mesh = bpy.data.objects.get(AVATAR_MESH_NAME)
armature = bpy.data.objects.get(ARMATURE_NAME)

if not avatar_mesh:
    # 자동 탐색
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH' and obj.find_armature():
            avatar_mesh = obj
            armature = obj.find_armature()
            break

if not avatar_mesh:
    raise RuntimeError("아바타 메쉬를 찾을 수 없습니다")
if not armature:
    armature = avatar_mesh.find_armature()
    if not armature:
        raise RuntimeError("Armature를 찾을 수 없습니다")

print(f"\n  아바타: '{avatar_mesh.name}' ({len(avatar_mesh.data.vertices):,} verts)")
print(f"  Armature: '{armature.name}' ({len(armature.data.bones)} bones)")

# --- 아바타 높이 범위 계산 ---
mat = avatar_mesh.matrix_world
verts_world = [(mat @ v.co) for v in avatar_mesh.data.vertices]
z_vals = [v.z for v in verts_world]
avatar_z_min = min(z_vals)
avatar_z_max = max(z_vals)
avatar_height = avatar_z_max - avatar_z_min

z_cut_min = avatar_z_min + avatar_height * TOP_Z_MIN_RATIO
z_cut_max = avatar_z_min + avatar_height * TOP_Z_MAX_RATIO

# 바디 중심 X
x_vals = [v.x for v in verts_world]
body_center_x = (max(x_vals) + min(x_vals)) / 2

print(f"\n  아바타 높이: {avatar_height*100:.1f}cm ({avatar_z_min*100:.1f} ~ {avatar_z_max*100:.1f})")
print(f"  상의 Z 범위: {z_cut_min*100:.1f} ~ {z_cut_max*100:.1f}cm")
print(f"  바디 중심 X: {body_center_x*100:.1f}cm")

# --- 선택 해제 ---
bpy.ops.object.select_all(action='DESELECT')

# --- 아바타 메쉬 복제 ---
print("\n  Step 1: 바디 메쉬 복제...")
avatar_mesh.select_set(True)
bpy.context.view_layer.objects.active = avatar_mesh
bpy.ops.object.duplicate()
garment_obj = bpy.context.active_object
garment_obj.name = f"garment_{GARMENT_TYPE}_{CURRENT_SIZE}"

print(f"  복제 완료: '{garment_obj.name}' ({len(garment_obj.data.vertices):,} verts)")

# --- Shape Keys 제거 (Decimate 적용을 위해 필수) ---
if garment_obj.data.shape_keys:
    print(f"  Shape Keys 제거 ({len(garment_obj.data.shape_keys.key_blocks)}개)...")
    bpy.context.view_layer.objects.active = garment_obj
    while garment_obj.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True)
    print(f"  Shape Keys 제거 완료")

# --- 의류 영역 외 버텍스 삭제 ---
print("\n  Step 2: 의류 영역 외 삭제...")

bpy.ops.object.mode_set(mode='EDIT')
bm = bmesh.from_edit_mesh(garment_obj.data)
bm.verts.ensure_lookup_table()

g_mat = garment_obj.matrix_world
to_remove = []

for vert in bm.verts:
    world_pos = g_mat @ vert.co
    z = world_pos.z
    x_dist = abs(world_pos.x - body_center_x)

    remove = False

    # 높이 범위 밖
    if z < z_cut_min or z > z_cut_max:
        remove = True

    # 소매 X 범위 밖
    if INCLUDE_SLEEVES and x_dist > SLEEVE_X_MAX:
        remove = True

    # 소매 미포함 시 몸통만
    if not INCLUDE_SLEEVES and x_dist > 0.22:
        remove = True

    # 하체 제거 (다리 부분 — Z가 낮은 곳에서 X가 중심 근처인 건 몸통이므로 유지)
    # 추가 조건: Z가 낮은 영역에서 다리 사이 공간 제거
    if z < z_cut_min + avatar_height * 0.05:
        # 허리 바로 아래 — 다리 시작 부분의 안쪽 면 제거
        if x_dist < 0.08 and world_pos.y < (g_mat @ Vector((0, 0, 0))).y:
            remove = True

    if remove:
        to_remove.append(vert)

print(f"  삭제 대상: {len(to_remove):,} / {len(bm.verts):,} verts")

bmesh.ops.delete(bm, geom=to_remove, context='VERTS')
bmesh.update_edit_mesh(garment_obj.data)

bpy.ops.object.mode_set(mode='OBJECT')

remaining = len(garment_obj.data.vertices)
print(f"  남은 버텍스: {remaining:,}")

# --- 노멀 방향으로 Offset (바깥으로 밀기) ---
print(f"\n  Step 3: 노멀 방향 offset ({OFFSET*1000:.0f}mm, {CURRENT_SIZE} 사이즈)...")

bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')

# Shrink/Fatten (Alt+S) — 노멀 방향 이동
bpy.ops.transform.shrink_fatten(value=OFFSET, use_even_offset=True)

bpy.ops.object.mode_set(mode='OBJECT')
print(f"  Offset 적용 완료")

# --- Decimate ---
if remaining > TARGET_VERTS * 1.2:
    ratio = TARGET_VERTS / remaining
    print(f"\n  Step 4: Decimate ({remaining:,} → ~{TARGET_VERTS:,}, ratio={ratio:.3f})...")

    decimate = garment_obj.modifiers.new(name="Decimate", type='DECIMATE')
    decimate.ratio = ratio
    decimate.use_collapse_triangulate = False

    bpy.context.view_layer.objects.active = garment_obj
    bpy.ops.object.modifier_apply(modifier="Decimate")

    final_verts = len(garment_obj.data.vertices)
    print(f"  Decimate 완료: {final_verts:,} verts")
else:
    final_verts = remaining
    print(f"\n  Step 4: Decimate 불필요 ({remaining:,} verts)")

# --- Armature 연결 확인 ---
print(f"\n  Step 5: Armature 연결 확인...")

# 복제 시 Armature modifier가 함께 복사됨
has_armature = False
for mod in garment_obj.modifiers:
    if mod.type == 'ARMATURE':
        has_armature = True
        mod.object = armature
        print(f"  Armature modifier 연결: '{armature.name}'")
        break

if not has_armature:
    mod = garment_obj.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = armature
    print(f"  Armature modifier 추가: '{armature.name}'")

# 부모 설정
garment_obj.parent = armature
print(f"  부모 설정: '{armature.name}'")

# --- Vertex Group 정리 ---
print(f"\n  Step 6: Vertex Group 확인...")

vg_count = len(garment_obj.vertex_groups)
print(f"  Vertex Groups: {vg_count}개")

# 사용되지 않는 빈 vertex group 제거 (필수 본은 보호)
PROTECTED_BONES = {
    'root', 'c_spine0', 'c_spine1', 'c_spine2', 'c_spine3',
    'c_neck', 'c_head',
    'l_clavicle', 'r_clavicle',
    'l_uparm', 'r_uparm', 'l_lowarm', 'r_lowarm',
    'l_wrist', 'r_wrist',
    'l_upleg', 'r_upleg',  # 밑단 영향용
}

empty_groups = []
for vg in garment_obj.vertex_groups:
    # 필수 본은 비어있어도 보호
    if vg.name in PROTECTED_BONES:
        continue
    has_weight = False
    for v in garment_obj.data.vertices:
        for g in v.groups:
            if g.group == vg.index and g.weight > 0.001:
                has_weight = True
                break
        if has_weight:
            break
    if not has_weight:
        empty_groups.append(vg.name)

if empty_groups:
    print(f"  빈 그룹 {len(empty_groups)}개 제거")
    for name in empty_groups:
        vg = garment_obj.vertex_groups.get(name)
        if vg:
            garment_obj.vertex_groups.remove(vg)

active_vg = len(garment_obj.vertex_groups)
print(f"  활성 Vertex Groups: {active_vg}개")

# --- 결과 요약 ---
print(f"\n{'=' * 60}")
print(f"  결과 요약")
print(f"{'=' * 60}")
print(f"  오브젝트: '{garment_obj.name}'")
print(f"  정점: {final_verts:,}")
print(f"  면: {len(garment_obj.data.polygons):,}")
print(f"  Armature: '{armature.name}' ({len(armature.data.bones)} bones)")
print(f"  Vertex Groups: {active_vg}개")
print(f"  Offset: {OFFSET*1000:.0f}mm ({CURRENT_SIZE})")
print(f"  SkinnedMesh: ✅ (바디에서 추출 → 가중치 상속)")
print(f"  JOINTS + WEIGHTS: ✅ (Vertex Groups = 본 가중치)")

# 런타임 호환성 체크
required_bones = ['root', 'c_spine0', 'l_uparm', 'r_uparm', 'l_lowarm', 'r_lowarm']
missing = [b for b in required_bones if b not in [vg.name for vg in garment_obj.vertex_groups]]
if missing:
    print(f"  ⚠️ 누락 본: {missing}")
else:
    print(f"  필수 본 체크: ✅ ({', '.join(required_bones)})")

# --- Export ---
if EXPORT_PATH:
    print(f"\n  GLB Export: {EXPORT_PATH}")
    bpy.ops.object.select_all(action='DESELECT')
    garment_obj.select_set(True)
    armature.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=bpy.path.abspath(EXPORT_PATH),
        use_selection=True,
        export_format='GLB',
        export_skins=True,
        export_all_influences=True,
        export_animations=False,
        export_apply=True,
    )
    print(f"  Export 완료!")

print(f"\n  다음 단계:")
print(f"    1. 뷰포트에서 '{garment_obj.name}' 확인")
print(f"    2. Armature 선택 → Pose Mode에서 포즈 테스트")
print(f"    3. 만족스러우면 선택 후 File > Export > glTF (.glb)")
print(f"       - Export Skins: ON")
print(f"       - Include All Bone Influences: ON")
print(f"       - Animations: OFF")
print(f"{'=' * 60}\n")
