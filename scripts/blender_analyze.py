"""
의류 & 아바타 분석 스크립트
Blender 텍스트 에디터에서 Alt+P로 실행
결과는 System Console에 출력됨 (Window > Toggle System Console)
"""
import bpy
import bmesh
import numpy as np
from mathutils import Vector

print("\n" + "=" * 60)
print("  의류 & 아바타 메쉬 분석")
print("=" * 60)

# Blender 좌표계: X=좌우, Y=앞뒤, Z=높이

# 씬의 모든 메쉬 오브젝트 나열
mesh_objects = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']

print(f"\n씬 내 메쉬 오브젝트 {len(mesh_objects)}개:")
for obj in mesh_objects:
    me = obj.data
    vert_count = len(me.vertices)
    # 월드 좌표 기준 바운딩 박스
    bb = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    bb_np = np.array([(v.x, v.y, v.z) for v in bb])
    dims = bb_np.max(axis=0) - bb_np.min(axis=0)

    print(f"\n  ■ '{obj.name}'")
    print(f"    정점: {vert_count:,}  /  면: {len(me.polygons):,}")
    print(f"    위치: ({obj.location.x:.3f}, {obj.location.y:.3f}, {obj.location.z:.3f})")
    print(f"    스케일: ({obj.scale.x:.3f}, {obj.scale.y:.3f}, {obj.scale.z:.3f})")
    print(f"    바운딩 박스 (월드 좌표):")
    print(f"      좌우(X): {dims[0]*100:.1f}cm")
    print(f"      앞뒤(Y): {dims[1]*100:.1f}cm")
    print(f"      높이(Z): {dims[2]*100:.1f}cm")

    # Armature 연결 확인
    armature = obj.find_armature()
    if armature:
        bone_count = len(armature.data.bones)
        print(f"    Armature: '{armature.name}' ({bone_count} bones)")

    # Vertex Group 확인
    vg_count = len(obj.vertex_groups)
    if vg_count > 0:
        print(f"    Vertex Groups: {vg_count}개")

    # Modifier 확인
    if obj.modifiers:
        print(f"    Modifiers: {', '.join(m.name + '(' + m.type + ')' for m in obj.modifiers)}")

# 상세 단면 분석 함수
def analyze_mesh_detail(obj, label):
    print(f"\n{'─' * 60}")
    print(f"  '{obj.name}' 상세 분석 ({label})")
    print(f"{'─' * 60}")

    # 월드 좌표로 버텍스 가져오기
    me = obj.data
    mat = obj.matrix_world
    verts = np.array([(mat @ v.co).to_tuple() for v in me.vertices])

    x, y, z = verts[:,0], verts[:,1], verts[:,2]

    print(f"\n  월드 좌표 범위:")
    print(f"    X(좌우): {x.min()*100:.1f} ~ {x.max()*100:.1f}cm  폭={((x.max()-x.min())*100):.1f}cm")
    print(f"    Y(앞뒤): {y.min()*100:.1f} ~ {y.max()*100:.1f}cm  깊이={((y.max()-y.min())*100):.1f}cm")
    print(f"    Z(높이): {z.min()*100:.1f} ~ {z.max()*100:.1f}cm  높이={((z.max()-z.min())*100):.1f}cm")

    # 높이별 단면 프로파일
    z_min, z_max = z.min(), z.max()
    z_range = z_max - z_min

    print(f"\n  높이별 단면 (몸통 |X|<25cm):")
    print(f"  {'높이(Z)':>10}  {'좌우폭':>8}  {'앞뒤깊이':>8}  {'폭:깊이':>7}")

    profiles = []
    for ratio in [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]:
        z_level = z_min + z_range * ratio
        mask = (np.abs(z - z_level) < 0.02) & (np.abs(x) < 0.25)
        sv = verts[mask]
        if len(sv) > 3:
            w = (sv[:,0].max() - sv[:,0].min()) * 100
            d = (sv[:,1].max() - sv[:,1].min()) * 100
            r = w / d if d > 0.1 else 999
            profiles.append((z_level, w, d, r))
            print(f"  {z_level*100:9.1f}cm  {w:7.1f}cm  {d:7.1f}cm  {r:6.1f}:1")

    # 노멀 분석
    me.calc_normals()
    normals = np.array([v.normal.to_tuple() for v in me.vertices])
    if len(normals) > 0:
        avg_abs = np.mean(np.abs(normals), axis=0)
        print(f"\n  노멀 방향 평균 (절대값):")
        print(f"    X(좌우): {avg_abs[0]:.3f}")
        print(f"    Y(앞뒤): {avg_abs[1]:.3f}")
        print(f"    Z(높이): {avg_abs[2]:.3f}")

    # 열린 가장자리 확인
    bm = bmesh.new()
    bm.from_mesh(me)
    boundary = sum(1 for e in bm.edges if e.is_boundary)
    total_edges = len(bm.edges)
    non_manifold = sum(1 for e in bm.edges if not e.is_manifold)
    bm.free()

    print(f"\n  토폴로지:")
    print(f"    총 엣지: {total_edges:,}")
    print(f"    경계 엣지: {boundary:,} ({boundary/total_edges*100:.1f}%)")
    print(f"    비매니폴드: {non_manifold:,}")

    return verts, profiles

# 아바타와 의류 자동 판별 (정점 수 기준)
avatar_obj = None
garment_obj = None

for obj in mesh_objects:
    arm = obj.find_armature()
    if arm and len(arm.data.bones) > 50:
        avatar_obj = obj
    elif not arm:
        if garment_obj is None or len(obj.data.vertices) > len(garment_obj.data.vertices):
            garment_obj = obj

# 자동 판별 안 되면 정점 수로 추측
if avatar_obj is None or garment_obj is None:
    sorted_objs = sorted(mesh_objects, key=lambda o: len(o.data.vertices))
    if len(sorted_objs) >= 2:
        # Armature 있는 쪽이 아바타
        for obj in sorted_objs:
            if obj.find_armature():
                avatar_obj = obj
            else:
                garment_obj = obj

if avatar_obj:
    av_verts, av_profiles = analyze_mesh_detail(avatar_obj, "아바타")
if garment_obj:
    g_verts, g_profiles = analyze_mesh_detail(garment_obj, "의류")

# 비교
if avatar_obj and garment_obj and av_profiles and g_profiles:
    print(f"\n{'=' * 60}")
    print(f"  아바타 vs 의류 비교")
    print(f"{'=' * 60}")

    # 가슴 높이에서 비교 (아바타 높이의 70% 지점)
    av_z = av_verts[:,2]
    av_height = av_z.max() - av_z.min()
    chest_z = av_z.min() + av_height * 0.70

    # 아바타 가슴 단면
    av_chest = av_verts[(np.abs(av_verts[:,2] - chest_z) < 0.03) & (np.abs(av_verts[:,0]) < 0.2)]
    if len(av_chest) > 0:
        av_chest_depth = (av_chest[:,1].max() - av_chest[:,1].min()) * 100
        av_chest_width = (av_chest[:,0].max() - av_chest[:,0].min()) * 100
        print(f"\n  아바타 가슴 (Z={chest_z*100:.0f}cm):")
        print(f"    좌우: {av_chest_width:.1f}cm  앞뒤: {av_chest_depth:.1f}cm")

    # 의류에서 같은 높이 단면
    g_chest = g_verts[(np.abs(g_verts[:,2] - chest_z) < 0.03) & (np.abs(g_verts[:,0]) < 0.25)]
    if len(g_chest) > 0:
        g_chest_depth = (g_chest[:,1].max() - g_chest[:,1].min()) * 100
        g_chest_width = (g_chest[:,0].max() - g_chest[:,0].min()) * 100
        print(f"\n  의류 가슴 (Z={chest_z*100:.0f}cm):")
        print(f"    좌우: {g_chest_width:.1f}cm  앞뒤: {g_chest_depth:.1f}cm")

        deficit = av_chest_depth - g_chest_depth
        if deficit > 0:
            print(f"\n  ⚠️ 의류가 아바타보다 {deficit:.1f}cm 얇음")
            print(f"  → 필요 깊이: {av_chest_depth + 2:.1f}cm+ (아바타 + 2cm 여유)")
        else:
            margin = -deficit
            print(f"\n  ✅ 의류가 아바타보다 {margin:.1f}cm 여유 있음")
    else:
        print(f"\n  ⚠️ 의류가 가슴 높이(Z={chest_z*100:.0f}cm)에 없음 — 위치 미정렬?")
        print(f"  의류 Z 범위: {g_verts[:,2].min()*100:.1f} ~ {g_verts[:,2].max()*100:.1f}cm")
        print(f"  아바타 가슴 Z: {chest_z*100:.1f}cm")

print(f"\n{'=' * 60}")
print(f"  분석 완료")
print(f"{'=' * 60}\n")
