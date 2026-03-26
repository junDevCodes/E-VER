# V-11: Blender 내부 실행용 - Solidify + Export
# Blender Python Console에서 실행:
#   exec(compile(open(r"C:\Users\SSAFY\Desktop\workspace\S14P21M104\scripts\blender_finalize_internal.py", encoding="utf-8").read(), "<v11>", "exec"))
#
# 핵심 전략: garment_L.glb는 이미 완벽히 리깅됨 (16본 전부 존재)
# → vertex groups를 보존한 채 Solidify만 적용
# → Blender가 새 vertex에 가중치 자동 전파
# → weight transfer 불필요!

import bpy
import json
import os
from pathlib import Path

# =====================================================================
# ★ 설정 ★
# =====================================================================

PROJECT = r"C:\Users\SSAFY\Desktop\workspace\S14P21M104"
GARMENT_GLB = os.path.join(PROJECT, "ever", "frontend", "public", "models", "garment_L.glb")
AVATAR_GLB  = os.path.join(PROJECT, "ever", "frontend", "public", "models", "rigged_avatar.glb")
OUTPUT_GLB  = os.path.join(PROJECT, "ever", "frontend", "public", "models", "garment_L_vol.glb")

THICKNESS_MM  = 1.5
SMOOTH_FACTOR = 0.5
SMOOTH_REPEAT = 3

BONES_JSON = os.path.join(PROJECT, "scripts", "mhr_bones_dump.json")
UPPER_BONES = [
    'root', 'c_spine0', 'c_spine1', 'c_spine2', 'c_spine3', 'c_neck',
    'l_clavicle', 'l_uparm', 'l_lowarm', 'l_wrist_twist', 'l_wrist',
    'r_clavicle', 'r_uparm', 'r_lowarm', 'r_wrist_twist', 'r_wrist',
]

# =====================================================================
# 헬퍼
# =====================================================================

def log(msg):
    print(f"[V-11] {msg}")

def sel(obj):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)

def load_required_bones():
    if os.path.exists(BONES_JSON):
        data = json.loads(Path(BONES_JSON).read_text(encoding="utf-8"))
        return data.get("garmentBones", {}).get("upper", UPPER_BONES)
    return UPPER_BONES

# =====================================================================
# Step 0: 씬 초기화 + 임포트
# =====================================================================

def step0_import():
    log("=" * 50)
    log("Step 0: 씬 초기화 + GLB 임포트")

    if bpy.context.active_object and bpy.context.active_object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')

    # 씬 비우기
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for b in bpy.data.meshes:
        if b.users == 0: bpy.data.meshes.remove(b)
    for b in bpy.data.armatures:
        if b.users == 0: bpy.data.armatures.remove(b)
    for b in bpy.data.materials:
        if b.users == 0: bpy.data.materials.remove(b)
    log("  씬 비움")

    # --- 아바타 임포트 ---
    before = set(bpy.data.objects.keys())
    bpy.ops.import_scene.gltf(filepath=AVATAR_GLB)
    after = set(bpy.data.objects.keys())
    avatar_new = after - before

    armature = None
    for name in sorted(avatar_new):
        obj = bpy.data.objects[name]
        if obj.type == 'ARMATURE':
            armature = obj

    if not armature:
        raise RuntimeError("아바타에 Armature 없음!")
    log(f"  아바타: {armature.name} ({len(armature.data.bones)} bones)")

    # --- 의류 임포트 ---
    before2 = set(bpy.data.objects.keys())
    bpy.ops.import_scene.gltf(filepath=GARMENT_GLB)
    after2 = set(bpy.data.objects.keys())
    garment_new = after2 - before2

    garment_name = None
    garment_arm_name = None
    extra_names = []
    for name in sorted(garment_new):
        obj = bpy.data.objects[name]
        if obj.type == 'MESH':
            garment_name = name
        elif obj.type == 'ARMATURE':
            garment_arm_name = name
        else:
            extra_names.append(name)

    if not garment_name:
        raise RuntimeError("의류에 메시 없음!")

    garment = bpy.data.objects[garment_name]
    vg_before = len(garment.vertex_groups)
    log(f"  의류: {garment_name} ({len(garment.data.vertices):,} verts, {vg_before} vgroups)")

    # --- 클린업: Armature modifier만 제거, vertex groups는 보존! ---
    log("  클린업 (modifier + parent 제거, vgroups 보존)...")
    sel(garment)

    # Armature modifier 제거 (Solidify 충돌 방지)
    mods = [m.name for m in garment.modifiers]
    for mname in mods:
        m = garment.modifiers.get(mname)
        if m: garment.modifiers.remove(m)
    if mods:
        log(f"    modifier 제거: {mods}")

    # parent 해제
    if garment.parent:
        pname = garment.parent.name
        bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
        log(f"    parent 해제: {pname}")

    # ★ vertex groups 보존! (이전 버전에서는 clear했음 — 그게 FAIL 원인) ★
    log(f"    vertex groups 보존: {len(garment.vertex_groups)}개")

    # transform apply
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # 의류 armature 삭제 (이름 기반)
    to_delete = []
    if garment_arm_name and garment_arm_name != armature.name:
        to_delete.append(garment_arm_name)
    to_delete.extend(extra_names)

    if to_delete:
        bpy.ops.object.select_all(action='DESELECT')
        deleted = []
        for dname in to_delete:
            obj = bpy.data.objects.get(dname)
            if obj:
                obj.select_set(True)
                deleted.append(dname)
        if deleted:
            bpy.ops.object.delete(use_global=False)
            log(f"    삭제: {deleted}")

    garment = bpy.data.objects.get(garment_name)
    if not garment:
        raise RuntimeError("garment 삭제됨!")

    log(f"  완료 — modifiers: {len(garment.modifiers)}, vgroups: {len(garment.vertex_groups)}")
    return garment, armature

# =====================================================================
# Step 1: Solidify (vertex groups 있는 상태 → 자동 전파)
# =====================================================================

def step1_solidify(garment):
    log("=" * 50)
    log(f"Step 1: Solidify ({THICKNESS_MM}mm, inward)")
    log(f"  vertex groups {len(garment.vertex_groups)}개 → Solidify가 새 vertex에 자동 전파")

    pre = len(garment.data.vertices)
    sel(garment)

    mod = garment.modifiers.new(name="Solidify_V11", type="SOLIDIFY")
    mod.thickness = THICKNESS_MM / 1000.0
    mod.offset = -1.0
    mod.use_even_offset = True
    mod.use_quality_normals = True

    bpy.ops.object.modifier_apply(modifier="Solidify_V11")

    post = len(garment.data.vertices)
    faces = len(garment.data.polygons)
    log(f"  {pre:,} -> {post:,} verts, {faces:,} faces")
    log(f"  vertex groups 유지: {len(garment.vertex_groups)}개")
    return post > pre

# =====================================================================
# Step 2: Smooth
# =====================================================================

def step2_smooth(garment):
    log("=" * 50)
    log(f"Step 2: Smooth (factor={SMOOTH_FACTOR}, repeat={SMOOTH_REPEAT})")

    sel(garment)
    mod = garment.modifiers.new(name="Smooth_V11", type="SMOOTH")
    mod.factor = SMOOTH_FACTOR
    mod.iterations = SMOOTH_REPEAT
    bpy.ops.object.modifier_apply(modifier="Smooth_V11")
    log(f"  완료")

# =====================================================================
# Step 3: Armature 연결 (avatar armature로 교체)
# =====================================================================

def step3_armature(garment, armature):
    log("=" * 50)
    log("Step 3: Armature 연결")

    garment.parent = armature
    garment.matrix_parent_inverse = armature.matrix_world.inverted()

    mod = garment.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = armature

    log(f"  {garment.name} -> {armature.name}")

# =====================================================================
# Step 4: 검증
# =====================================================================

def step4_validate(garment):
    log("=" * 50)
    log("Step 4: 리깅 검증")

    required = load_required_bones()
    vg_names = set(vg.name for vg in garment.vertex_groups)
    found = [b for b in required if b in vg_names]
    missing = [b for b in required if b not in vg_names]

    total = len(garment.data.vertices)
    zero = sum(1 for v in garment.data.vertices
               if sum(g.weight for g in v.groups) < 0.001)
    zero_pct = zero / total * 100 if total > 0 else 0

    log(f"  필수 본: {len(found)}/{len(required)}")
    if missing:
        log(f"  누락: {missing}")
    log(f"  vertex groups: {len(garment.vertex_groups)}")
    log(f"  가중치 없는 vertex: {zero} ({zero_pct:.1f}%)")

    ok = len(missing) == 0 and zero_pct < 5.0
    log(f"  판정: {'PASS' if ok else 'FAIL'}")
    return ok

# =====================================================================
# Step 5: Export
# =====================================================================

def step5_export(garment, armature):
    log("=" * 50)
    log("Step 5: GLB Export")

    # 포즈 초기화
    sel(armature)
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.pose.transforms_clear()
    bpy.ops.object.mode_set(mode='OBJECT')
    log(f"  포즈 초기화 (T-pose)")

    # 아바타 메시 숨기기
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH' and obj != garment:
            obj.hide_set(True)
            obj.select_set(False)

    # garment + armature 선택
    bpy.ops.object.select_all(action='DESELECT')
    armature.select_set(True)
    garment.select_set(True)
    bpy.context.view_layer.objects.active = armature

    os.makedirs(os.path.dirname(os.path.abspath(OUTPUT_GLB)), exist_ok=True)

    kwargs = {
        'filepath': OUTPUT_GLB,
        'export_format': 'GLB',
        'use_selection': True,
        'export_apply': False,
        'export_animations': False,
    }

    exported = False
    for extra in [{'export_skins': True}, {'export_def_bones': True}, {}]:
        try:
            bpy.ops.export_scene.gltf(**kwargs, **extra)
            exported = True
            break
        except (TypeError, RuntimeError):
            continue

    if exported:
        kb = os.path.getsize(OUTPUT_GLB) / 1024
        log(f"  Export 성공: {OUTPUT_GLB}")
        log(f"  크기: {kb:.1f} KB")
    else:
        log(f"  Export 실패!")
    return exported

# =====================================================================
# MAIN
# =====================================================================

log("")
log("*" * 50)
log("  V-11 Finalize Garment")
log("*" * 50)
log(f"  Garment: {GARMENT_GLB}")
log(f"  Avatar:  {AVATAR_GLB}")
log(f"  Output:  {OUTPUT_GLB}")
log("")

garment, armature = step0_import()

pre_v = len(garment.data.vertices)
pre_f = len(garment.data.polygons)

step1_solidify(garment)
step2_smooth(garment)
step3_armature(garment, armature)
rig_ok = step4_validate(garment)
export_ok = step5_export(garment, armature)

post_v = len(garment.data.vertices)
post_f = len(garment.data.polygons)

log("")
log("*" * 50)
log("  결과")
log("*" * 50)
log(f"  {pre_v:,} -> {post_v:,} verts")
log(f"  Solidify: {'PASS' if post_v > pre_v else 'FAIL'}")
log(f"  리깅:     {'PASS' if rig_ok else 'FAIL'}")
log(f"  Export:   {'PASS' if export_ok else 'FAIL'}")
log(f"  출력:     {OUTPUT_GLB}")
if rig_ok and export_ok:
    log("  >>> V-11 성공! <<<")
else:
    log("  V-11 실패 - 위 로그 확인")
log("*" * 50)
