"""
garment_top_L 진단 + 가중치 수복 스크립트
Blender 5.1 텍스트 에디터에서 Alt+P로 실행

상황: blender_extract_garment.py로 추출한 의류 메시가 포즈에 안 따라감
원인: shape_key_clear / Edit Mode / Decimate 과정에서 vertex group 소실 가능

이 스크립트는:
  1. garment 오브젝트의 현재 상태를 진단
  2. 가중치가 없으면 body_mesh에서 Data Transfer로 재전사
  3. Armature 연결을 재확인/수정
"""
import bpy

# ================================================================
# CONFIG — 상황에 맞게 수정
# ================================================================
GARMENT_NAME = ""       # 비워두면 자동 탐색 (garment_ 접두사)
AVATAR_MESH_NAME = ""   # 비워두면 자동 탐색 (body_mesh 또는 armature 연결된 메시)
ARMATURE_NAME = ""      # 비워두면 자동 탐색 (body_world)
# ================================================================

print("\n" + "=" * 60)
print("  garment 진단 + 수복")
print("=" * 60)

# --- 오브젝트 탐색 ---
garment = bpy.data.objects.get(GARMENT_NAME) if GARMENT_NAME else None
avatar_mesh = bpy.data.objects.get(AVATAR_MESH_NAME) if AVATAR_MESH_NAME else None
armature = bpy.data.objects.get(ARMATURE_NAME) if ARMATURE_NAME else None

if not garment:
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH' and 'garment' in obj.name.lower():
            garment = obj
            break

if not avatar_mesh:
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH' and obj.find_armature() and 'garment' not in obj.name.lower():
            avatar_mesh = obj
            break

if not armature:
    for obj in bpy.context.scene.objects:
        if obj.type == 'ARMATURE':
            armature = obj
            break

if not garment:
    raise RuntimeError("garment 메시를 찾을 수 없습니다. GARMENT_NAME을 설정하세요.")
if not avatar_mesh:
    raise RuntimeError("아바타 메시를 찾을 수 없습니다.")
if not armature:
    raise RuntimeError("Armature를 찾을 수 없습니다.")

print(f"\n  garment:    '{garment.name}' ({len(garment.data.vertices):,} verts)")
print(f"  avatar:     '{avatar_mesh.name}' ({len(avatar_mesh.data.vertices):,} verts)")
print(f"  armature:   '{armature.name}' ({len(armature.data.bones)} bones)")

# --- 1. 진단: Vertex Group 상태 ---
print(f"\n{'─' * 60}")
print(f"  1. Vertex Group 진단")
print(f"{'─' * 60}")

vg_count = len(garment.vertex_groups)
print(f"  Vertex Groups 수: {vg_count}")

if vg_count == 0:
    print(f"  ❌ Vertex Group이 0개 — 가중치 완전 소실")
else:
    # 실제 가중치가 있는 그룹 카운트
    nonempty = 0
    total_weighted_verts = 0
    for vg in garment.vertex_groups:
        count = 0
        for v in garment.data.vertices:
            for g in v.groups:
                if g.group == vg.index and g.weight > 0.001:
                    count += 1
                    break
        if count > 0:
            nonempty += 1
            total_weighted_verts += count

    total_verts = len(garment.data.vertices)
    zero_verts = total_verts - total_weighted_verts
    print(f"  비어있지 않은 그룹: {nonempty}/{vg_count}")
    print(f"  가중치 있는 버텍스: {total_weighted_verts}/{total_verts} ({total_weighted_verts/total_verts*100:.1f}%)")
    print(f"  가중치 없는 버텍스: {zero_verts} ({zero_verts/total_verts*100:.1f}%)")

    if nonempty > 0 and zero_verts / total_verts < 0.1:
        print(f"  ✅ 가중치 상태 양호 — 수복 불필요, Armature 연결만 확인")
    else:
        print(f"  ⚠️ 가중치 부족 — Data Transfer 재전사 필요")

# --- 2. Armature modifier 확인/수정 ---
print(f"\n{'─' * 60}")
print(f"  2. Armature 연결 확인")
print(f"{'─' * 60}")

# Object Mode 전환
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.select_all(action='DESELECT')

has_armature_mod = False
for mod in garment.modifiers:
    if mod.type == 'ARMATURE':
        has_armature_mod = True
        if mod.object == armature:
            print(f"  ✅ Armature modifier: '{mod.name}' → '{armature.name}'")
        else:
            print(f"  ⚠️ Armature modifier가 다른 대상을 가리킴: {mod.object}")
            mod.object = armature
            print(f"  → 수정: '{armature.name}'으로 재연결")
        break

if not has_armature_mod:
    print(f"  ❌ Armature modifier 없음 — 추가합니다")
    mod = garment.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = armature
    print(f"  → Armature modifier 추가: '{armature.name}'")

# 부모 확인
if garment.parent == armature:
    print(f"  ✅ 부모: '{armature.name}'")
else:
    print(f"  ⚠️ 부모 불일치: {garment.parent} — 수정합니다")
    garment.parent = armature
    garment.matrix_parent_inverse = armature.matrix_world.inverted()
    print(f"  → 부모 재설정: '{armature.name}'")

# --- 3. 가중치 재전사 (필요 시) ---
needs_transfer = vg_count == 0 or (vg_count > 0 and nonempty == 0)

if not needs_transfer and vg_count > 0 and nonempty > 0:
    # 가중치는 있지만 coverage가 낮은 경우도 재전사
    if zero_verts / total_verts > 0.3:
        needs_transfer = True
        print(f"\n  가중치 coverage {(1-zero_verts/total_verts)*100:.0f}% < 70% — 재전사 진행")

if needs_transfer:
    print(f"\n{'─' * 60}")
    print(f"  3. Data Transfer 가중치 재전사")
    print(f"{'─' * 60}")

    # 기존 vertex group 제거
    garment.vertex_groups.clear()
    print(f"  기존 vertex groups 초기화")

    # 아바타 body_mesh에서 vertex group 이름 복제
    for vg in avatar_mesh.vertex_groups:
        garment.vertex_groups.new(name=vg.name)
    print(f"  아바타에서 {len(avatar_mesh.vertex_groups)}개 그룹 이름 복제")

    # Data Transfer modifier
    garment.select_set(True)
    bpy.context.view_layer.objects.active = garment

    dt_mod = garment.modifiers.new(name="WeightTransfer", type='DATA_TRANSFER')
    dt_mod.object = avatar_mesh
    dt_mod.use_vert_data = True
    dt_mod.data_types_verts = {'VGROUP_WEIGHTS'}
    dt_mod.vert_mapping = 'POLYINTERP_NEAREST'

    # modifier 적용
    bpy.ops.object.modifier_apply(modifier=dt_mod.name)
    print(f"  Data Transfer 적용 완료 (POLYINTERP_NEAREST)")

    # 빈 그룹 정리
    PROTECTED = {
        'root', 'c_spine0', 'c_spine1', 'c_spine2', 'c_spine3',
        'c_neck', 'c_head',
        'l_clavicle', 'r_clavicle',
        'l_uparm', 'r_uparm', 'l_lowarm', 'r_lowarm',
        'l_wrist', 'r_wrist', 'l_wrist_twist', 'r_wrist_twist',
    }
    to_remove = []
    for vg in garment.vertex_groups:
        if vg.name in PROTECTED:
            continue
        has_w = any(
            any(g.group == vg.index and g.weight > 0.001 for g in v.groups)
            for v in garment.data.vertices
        )
        if not has_w:
            to_remove.append(vg.name)

    for name in to_remove:
        vg = garment.vertex_groups.get(name)
        if vg:
            garment.vertex_groups.remove(vg)

    print(f"  빈 그룹 {len(to_remove)}개 제거")
    print(f"  최종 Vertex Groups: {len(garment.vertex_groups)}개")

    # 재진단
    nonempty2 = 0
    weighted2 = 0
    for vg in garment.vertex_groups:
        for v in garment.data.vertices:
            for g in v.groups:
                if g.group == vg.index and g.weight > 0.001:
                    nonempty2 += 1
                    break
        weighted2 += sum(1 for v in garment.data.vertices
                         if any(g.group == vg.index and g.weight > 0.001 for g in v.groups))

    print(f"  비어있지 않은 그룹: {nonempty2}")
else:
    print(f"\n  3. 가중치 재전사: 불필요 (상태 양호)")

# --- 4. 최종 확인 ---
print(f"\n{'=' * 60}")
print(f"  최종 상태")
print(f"{'=' * 60}")
print(f"  오브젝트: '{garment.name}'")
print(f"  정점: {len(garment.data.vertices):,}")
print(f"  Vertex Groups: {len(garment.vertex_groups)}")
print(f"  Armature: {'✅' if has_armature_mod or any(m.type == 'ARMATURE' for m in garment.modifiers) else '❌'}")
print(f"  부모: {'✅ ' + armature.name if garment.parent == armature else '❌'}")

print(f"\n  다음 단계:")
print(f"    1. Armature('{armature.name}') 선택")
print(f"    2. Pose Mode 진입 (Ctrl+Tab)")
print(f"    3. 아무 본(c_spine2, l_uparm 등) 선택 후 R로 회전")
print(f"    4. garment가 따라 움직이는지 확인")
print(f"    5. 따라 움직이면 → 5포즈 QA 진행")
print(f"{'=' * 60}\n")
