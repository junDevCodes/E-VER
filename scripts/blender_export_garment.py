"""
리깅된 의류 GLB Export 스크립트
Blender 5.1 텍스트 에디터에서 Alt+P로 실행

garment_top_L + body_world(Armature)를 SkinnedMesh로 export한다.
"""
import bpy
import os

# ================================================================
# CONFIG
# ================================================================
OUTPUT_PATH = r"C:\Users\SSAFY\Desktop\workspace\S14P21M104\garment_L.glb"
GARMENT_NAME = ""   # 비워두면 자동 탐색 (garment_ 접두사)
ARMATURE_NAME = ""  # 비워두면 자동 탐색
# ================================================================

print("\n" + "=" * 60)
print("  리깅 의류 GLB Export")
print("=" * 60)

# --- 오브젝트 탐색 ---
garment = bpy.data.objects.get(GARMENT_NAME) if GARMENT_NAME else None
armature = bpy.data.objects.get(ARMATURE_NAME) if ARMATURE_NAME else None

if not garment:
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH' and 'garment' in obj.name.lower():
            garment = obj
            break

if not armature:
    for obj in bpy.context.scene.objects:
        if obj.type == 'ARMATURE':
            armature = obj
            break

if not garment:
    raise RuntimeError("garment 메시를 찾을 수 없습니다")
if not armature:
    raise RuntimeError("Armature를 찾을 수 없습니다")

print(f"  garment:  '{garment.name}' ({len(garment.data.vertices):,} verts)")
print(f"  armature: '{armature.name}' ({len(armature.data.bones)} bones)")

# --- Armature modifier 확인 ---
has_armature_mod = False
for mod in garment.modifiers:
    if mod.type == 'ARMATURE':
        has_armature_mod = True
        if mod.object != armature:
            mod.object = armature
            print(f"  Armature modifier 대상 수정: → '{armature.name}'")
        break

if not has_armature_mod:
    mod = garment.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = armature
    print(f"  Armature modifier 추가")

# 부모 확인
if garment.parent != armature:
    garment.parent = armature
    garment.matrix_parent_inverse = armature.matrix_world.inverted()
    print(f"  부모 재설정: '{armature.name}'")

# --- 포즈 초기화 (T-pose) ---
bpy.ops.object.mode_set(mode='OBJECT')
bpy.context.view_layer.objects.active = armature
armature.select_set(True)
bpy.ops.object.mode_set(mode='POSE')
bpy.ops.pose.select_all(action='SELECT')
bpy.ops.pose.transforms_clear()
bpy.ops.object.mode_set(mode='OBJECT')
print(f"  포즈 초기화 (T-pose)")

# --- 선택 ---
bpy.ops.object.select_all(action='DESELECT')
armature.select_set(True)
garment.select_set(True)
bpy.context.view_layer.objects.active = armature

print(f"\n  선택된 오브젝트: {[o.name for o in bpy.context.selected_objects]}")

# --- Vertex Group 진단 ---
vg_count = len(garment.vertex_groups)
nonempty = 0
for vg in garment.vertex_groups:
    for v in garment.data.vertices:
        if any(g.group == vg.index and g.weight > 0.001 for g in v.groups):
            nonempty += 1
            break
print(f"  Vertex Groups: {vg_count}개 (가중치 있음: {nonempty}개)")

if nonempty == 0:
    print(f"  ⚠️ 가중치가 없습니다! diagnose 스크립트를 먼저 실행하세요.")

# --- Export 경로 ---
output = bpy.path.abspath(OUTPUT_PATH)
if output.startswith("//"):
    # blend 파일이 저장 안 된 경우 현재 디렉토리 사용
    output = os.path.join(os.getcwd(), "garment_L.glb")

os.makedirs(os.path.dirname(os.path.abspath(output)), exist_ok=True)
print(f"\n  Export 경로: {output}")

# --- Export (Blender 5.x 호환) ---
# Blender 버전별 export 파라미터가 다르므로 try/except로 처리
export_kwargs = {
    'filepath': output,
    'export_format': 'GLB',
    'use_selection': True,
    'export_apply': False,       # modifier를 런타임에 적용하도록 유지
    'export_animations': False,
}

# Blender 4.x/5.x에서 export_skins 파라미터 이름이 다를 수 있음
# 가능한 파라미터 이름들을 순서대로 시도
skin_params = [
    {'export_skins': True},
    {'export_def_bones': True},
]

# 먼저 기본 export 시도
exported = False
for sp in skin_params:
    try:
        bpy.ops.export_scene.gltf(**export_kwargs, **sp)
        exported = True
        print(f"  Export 성공 (params: {sp})")
        break
    except TypeError as e:
        print(f"  파라미터 {sp} 실패: {e}")
        continue

if not exported:
    # 모든 추가 파라미터 없이 기본 export
    try:
        bpy.ops.export_scene.gltf(**export_kwargs)
        exported = True
        print(f"  Export 성공 (기본 파라미터)")
    except Exception as e:
        print(f"  ❌ Export 실패: {e}")

if exported:
    file_size = os.path.getsize(output) / 1024
    print(f"\n  ✅ Export 완료!")
    print(f"  파일: {output}")
    print(f"  크기: {file_size:.1f} KB")
    print(f"\n  다음 단계:")
    print(f"    python scripts/validate_glb.py \"{output}\" --type upper")
else:
    print(f"\n  ❌ Export에 실패했습니다.")
    print(f"  수동 export를 시도하세요:")
    print(f"    File > Export > glTF 2.0 > Selected Objects 체크")

print(f"\n{'=' * 60}\n")
