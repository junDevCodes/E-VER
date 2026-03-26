"""
V-11: Solidify -> Weight Transfer -> Export
V-12: validate_glb.py 통과 (export 후 CLI에서 확인)

입체화된 garment에 두께를 부여하고, 아바타 뼈대 가중치를 전이하여
포즈를 따라가는 최종 GLB를 생성한다.

실행 방법:
  A) CLI (--background):
    blender --background --python scripts/blender_finalize_garment.py -- \
      --garment ever/frontend/public/models/garment_L.glb \
      --avatar ever/frontend/public/models/rigged_avatar.glb \
      --output ever/frontend/public/models/garment_L_vol.glb

  B) Blender 텍스트 에디터에서 Alt+P (씬에 garment+avatar 로드된 상태)

크래시 방지 핵심:
  - garment GLB는 이미 리깅됨 (126 joints) → 임포트 후 기존 modifier/parent/vertex groups 전부 제거
  - garment 자체 armature 삭제 (avatar armature만 사용)
  - CORRECTIVE_SMOOTH → SMOOTH (background 모드 안정성)
"""

import bpy
import json
import os
import sys
import argparse
from pathlib import Path

# ===================================================================
# CONFIG (기본값 — CLI 인자로 오버라이드 가능)
# ===================================================================

SCRIPTS_DIR = Path(__file__).resolve().parent
PROJECT_DIR = SCRIPTS_DIR.parent

# Solidify 설정
SOLIDIFY_THICKNESS_MM = 1.5
SOLIDIFY_OFFSET = -1.0    # inward

# 최종 Smooth (CORRECTIVE_SMOOTH 대신 SMOOTH 사용 — background 안정성)
FINAL_SMOOTH_FACTOR = 0.5
FINAL_SMOOTH_REPEAT = 3

# Weight Transfer
CLEANUP_THRESHOLD = 0.01
GARMENT_TYPE = "upper"

# 상의 필수 본 (mhr_bones_dump.json에서)
UPPER_BODY_BONES_FALLBACK = [
    'root', 'c_spine0', 'c_spine1', 'c_spine2', 'c_spine3',
    'c_neck',
    'l_clavicle', 'l_uparm', 'l_lowarm', 'l_wrist_twist', 'l_wrist',
    'r_clavicle', 'r_uparm', 'r_lowarm', 'r_wrist_twist', 'r_wrist',
]


def _load_bone_contract():
    """mhr_bones_dump.json에서 garment bone 목록 로드."""
    json_path = SCRIPTS_DIR / "mhr_bones_dump.json"
    if json_path.exists():
        data = json.loads(json_path.read_text(encoding="utf-8"))
        return data.get("garmentBones", {})
    print(f"  [WARN] {json_path} 없음 -- fallback 사용")
    return {}


# ===================================================================
# CLI 인자 파싱
# ===================================================================

def parse_args():
    """Blender의 -- 이후 인자를 파싱. 인자 없으면 None 반환 (Alt+P 모드)."""
    argv = sys.argv
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    else:
        return None  # Alt+P 모드

    parser = argparse.ArgumentParser(
        description='V-11: Solidify + Weight Transfer + Export'
    )
    parser.add_argument('--garment', required=True,
                        help='입력 garment GLB 경로')
    parser.add_argument('--avatar', required=True,
                        help='아바타 GLB 경로')
    parser.add_argument('--output', required=True,
                        help='출력 GLB 경로')
    parser.add_argument('--type', choices=['upper', 'lower', 'full'],
                        default='upper', help='의류 유형 (기본: upper)')
    parser.add_argument('--thickness', type=float, default=SOLIDIFY_THICKNESS_MM,
                        help=f'Solidify 두께 mm (기본: {SOLIDIFY_THICKNESS_MM})')
    parser.add_argument('--smooth-factor', type=float, default=FINAL_SMOOTH_FACTOR,
                        help=f'Smooth factor (기본: {FINAL_SMOOTH_FACTOR})')
    parser.add_argument('--smooth-repeat', type=int, default=FINAL_SMOOTH_REPEAT,
                        help=f'Smooth repeat (기본: {FINAL_SMOOTH_REPEAT})')
    parser.add_argument('--cleanup-threshold', type=float, default=CLEANUP_THRESHOLD,
                        help=f'Weight cleanup threshold (기본: {CLEANUP_THRESHOLD})')
    return parser.parse_args(argv)


# ===================================================================
# 씬 관리
# ===================================================================

def clear_scene():
    """씬 전체 초기화."""
    # 모든 오브젝트 선택 해제 먼저
    if bpy.context.active_object:
        bpy.ops.object.mode_set(mode='OBJECT')

    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)

    # Orphan 데이터 정리
    for block in bpy.data.meshes:
        if block.users == 0:
            bpy.data.meshes.remove(block)
    for block in bpy.data.armatures:
        if block.users == 0:
            bpy.data.armatures.remove(block)
    for block in bpy.data.materials:
        if block.users == 0:
            bpy.data.materials.remove(block)

    print("  씬 초기화 완료")


def import_glb(filepath, name_prefix):
    """GLB 임포트 후 오브젝트 반환."""
    filepath = str(Path(filepath).resolve())
    if not os.path.exists(filepath):
        raise FileNotFoundError(f"{name_prefix}: 파일 없음 -- {filepath}")

    before = set(bpy.data.objects.keys())
    bpy.ops.import_scene.gltf(filepath=filepath)
    after = set(bpy.data.objects.keys())
    new_objects = after - before

    result = {'armature': None, 'meshes': [], 'all': []}
    for obj_name in sorted(new_objects):
        obj = bpy.data.objects[obj_name]
        result['all'].append(obj)
        if obj.type == 'ARMATURE':
            result['armature'] = obj
        elif obj.type == 'MESH':
            result['meshes'].append(obj)

    print(f"  [{name_prefix}] 임포트: armature={'O' if result['armature'] else 'X'}, "
          f"meshes={len(result['meshes'])}, total={len(result['all'])}")
    return result


def _ensure_active(obj):
    """오브젝트를 활성화+선택."""
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)


def strip_garment_clean(garment):
    """garment에서 기존 modifier, parent, vertex groups 전부 제거.

    garment_L.glb는 이미 리깅된 상태로 임포트됨.
    Solidify 적용 전에 기존 Armature modifier가 있으면 modifier_apply 시 크래시.
    깨끗한 상태에서 시작해야 안전.
    """
    _ensure_active(garment)

    # 1) 모든 modifier 제거 (특히 Armature)
    mod_names = [m.name for m in garment.modifiers]
    for name in mod_names:
        mod = garment.modifiers.get(name)
        if mod:
            garment.modifiers.remove(mod)
    if mod_names:
        print(f"    제거된 modifier: {mod_names}")

    # 2) parent 해제 (transform 보존)
    if garment.parent:
        parent_name = garment.parent.name
        bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
        print(f"    parent 해제: {parent_name}")

    # 3) vertex groups 제거 (Weight Transfer에서 새로 생성)
    vg_count = len(garment.vertex_groups)
    garment.vertex_groups.clear()
    if vg_count:
        print(f"    vertex groups 제거: {vg_count}개")

    # 4) transform 적용 (rotation, scale bake)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    print(f"    transform apply 완료")


def delete_garment_armature(garment_data, avatar_armature):
    """garment GLB에서 임포트된 armature를 삭제.

    씬에 armature가 2개 있으면 weight transfer/export 시 혼동.
    avatar armature만 남기고 garment armature는 삭제.
    """
    if garment_data['armature'] and garment_data['armature'] != avatar_armature:
        arm = garment_data['armature']
        arm_name = arm.name

        # armature에 연결된 불필요 오브젝트(Empty 등)도 정리
        children_to_remove = []
        for obj in garment_data['all']:
            if obj.type not in ('MESH',) and obj != arm:
                children_to_remove.append(obj)

        # 삭제
        bpy.ops.object.select_all(action='DESELECT')
        arm.select_set(True)
        for obj in children_to_remove:
            try:
                obj.select_set(True)
            except ReferenceError:
                pass
        bpy.ops.object.delete(use_global=False)
        print(f"    garment armature 삭제: {arm_name} (+{len(children_to_remove)} 보조 오브젝트)")


# ===================================================================
# 씬 탐색 (Alt+P 모드용)
# ===================================================================

def find_garment():
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and "garment" in obj.name.lower():
            return obj
    raise RuntimeError("garment 메시를 찾을 수 없습니다")


def find_avatar_body():
    """아바타 body 메시 (가중치가 있는 SkinnedMesh)."""
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and "garment" not in obj.name.lower():
            if obj.vertex_groups and len(obj.vertex_groups) > 0:
                return obj
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and obj.find_armature() and "garment" not in obj.name.lower():
            return obj
    raise RuntimeError("아바타 body 메시를 찾을 수 없습니다")


def find_armature():
    for obj in bpy.context.scene.objects:
        if obj.type == "ARMATURE":
            return obj
    raise RuntimeError("Armature를 찾을 수 없습니다")


def find_avatar_body_from_meshes(meshes):
    """임포트된 메시 목록에서 가중치가 있는 body 메시 찾기."""
    for mesh in meshes:
        if mesh.vertex_groups and len(mesh.vertex_groups) > 0:
            return mesh
    if meshes:
        return max(meshes, key=lambda m: len(m.data.vertices))
    return None


# ===================================================================
# Step 1: Solidify (두께 부여)
# ===================================================================

def apply_solidify(garment, thickness_mm, offset):
    """Solidify modifier로 의류에 두께를 부여한다.

    주의: garment에 다른 modifier(특히 Armature)가 없어야 안전.
    strip_garment_clean()을 먼저 호출할 것.
    """
    mod_name = "Solidify_Final"

    # 안전 확인: 기존 modifier가 있으면 경고
    if len(garment.modifiers) > 0:
        existing = [m.name for m in garment.modifiers]
        print(f"    [WARN] 기존 modifier 존재: {existing} — 충돌 가능성")

    mod = garment.modifiers.new(name=mod_name, type="SOLIDIFY")
    mod.thickness = thickness_mm / 1000.0  # mm -> m
    mod.offset = offset
    mod.use_even_offset = True
    mod.use_quality_normals = True

    _ensure_active(garment)
    try:
        bpy.ops.object.modifier_apply(modifier=mod_name)
        new_verts = len(garment.data.vertices)
        new_faces = len(garment.data.polygons)
        print(f"    [OK] Solidify: {thickness_mm}mm inward -> {new_verts:,} verts, {new_faces:,} faces")
        return True
    except RuntimeError as e:
        print(f"    [FAIL] Solidify: {e}")
        return False


# ===================================================================
# Step 2: Smooth (SMOOTH — CORRECTIVE_SMOOTH 대신, background 안정)
# ===================================================================

def apply_final_smooth(garment, factor, repeat):
    """Smooth modifier 적용.

    CORRECTIVE_SMOOTH는 --background 모드에서 크래시 빈발.
    일반 SMOOTH로 대체 — 경계 고정(pin boundary)은 vertex group으로 처리.
    """
    mod_name = "Smooth_Final"
    old = garment.modifiers.get(mod_name)
    if old:
        garment.modifiers.remove(old)

    mod = garment.modifiers.new(name=mod_name, type="SMOOTH")
    mod.factor = factor
    mod.iterations = repeat

    _ensure_active(garment)
    try:
        bpy.ops.object.modifier_apply(modifier=mod_name)
        print(f"    [OK] Smooth: factor={factor}, repeat={repeat}")
        return True
    except RuntimeError as e:
        print(f"    [FAIL] Smooth: {e}")
        return False


# ===================================================================
# Step 3: Weight Transfer
# ===================================================================

def transfer_weights(source_mesh, garment):
    """아바타 body -> garment로 스킨 가중치 전이."""
    _ensure_active(garment)
    source_mesh.select_set(True)

    # 기존 vertex group 전부 제거
    garment.vertex_groups.clear()

    # 소스 vertex group 이름 복제
    for vg in source_mesh.vertex_groups:
        garment.vertex_groups.new(name=vg.name)

    # Data Transfer modifier
    mod = garment.modifiers.new(name="WeightTransfer", type="DATA_TRANSFER")
    mod.object = source_mesh
    mod.use_vert_data = True
    mod.data_types_verts = {'VGROUP_WEIGHTS'}
    mod.vert_mapping = 'POLYINTERP_NEAREST'

    _ensure_active(garment)
    try:
        bpy.ops.object.modifier_apply(modifier=mod.name)
        print(f"    [OK] Weight Transfer: {source_mesh.name} -> {garment.name}")
        print(f"      {len(garment.vertex_groups)} vertex groups 전이됨")
    except RuntimeError as e:
        print(f"    [FAIL] Weight Transfer: {e}")
        raise


def cleanup_weights(garment, threshold):
    """작은 가중치 제거 + 정규화."""
    cleaned = 0
    for vertex in garment.data.vertices:
        entries = [(g.group, g.weight) for g in vertex.groups]
        kept = [(gi, w) for gi, w in entries if w >= threshold]
        removed = [(gi, w) for gi, w in entries if w < threshold]

        for gi, _ in removed:
            vg = garment.vertex_groups[gi]
            vg.remove([vertex.index])
            cleaned += 1

        total = sum(w for _, w in kept)
        if total > 0 and abs(total - 1.0) > 1e-6:
            for gi, w in kept:
                vg = garment.vertex_groups[gi]
                vg.add([vertex.index], w / total, 'REPLACE')

    garment.data.update()
    print(f"    [OK] Cleanup: {cleaned}개 미세 가중치 제거 (threshold={threshold})")


def remove_empty_groups(garment):
    """가중치가 전혀 없는 vertex group 제거."""
    to_remove = []
    for vg in garment.vertex_groups:
        has_weight = False
        for vertex in garment.data.vertices:
            for g in vertex.groups:
                if g.group == vg.index and g.weight > 0.001:
                    has_weight = True
                    break
            if has_weight:
                break
        if not has_weight:
            to_remove.append(vg.name)

    for name in to_remove:
        vg = garment.vertex_groups.get(name)
        if vg:
            garment.vertex_groups.remove(vg)

    if to_remove:
        print(f"    [OK] {len(to_remove)}개 빈 vertex group 제거")


# ===================================================================
# Step 4: Armature 연결
# ===================================================================

def setup_armature(garment, armature):
    """garment를 armature에 연결."""
    garment.parent = armature
    garment.matrix_parent_inverse = armature.matrix_world.inverted()

    # Armature modifier (깨끗한 상태이므로 신규 추가)
    has_mod = any(m.type == 'ARMATURE' for m in garment.modifiers)
    if not has_mod:
        mod = garment.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = armature
    else:
        for mod in garment.modifiers:
            if mod.type == 'ARMATURE':
                mod.object = armature
                break

    print(f"    [OK] Armature 연결: {garment.name} -> {armature.name}")


# ===================================================================
# Step 5: 검증
# ===================================================================

def validate_rigging(garment, garment_type="upper"):
    """리깅 결과 검증."""
    contract = _load_bone_contract()
    required = contract.get(garment_type, UPPER_BODY_BONES_FALLBACK)

    vg_names = set(vg.name for vg in garment.vertex_groups)
    found = [b for b in required if b in vg_names]
    missing = [b for b in required if b not in vg_names]

    total_verts = len(garment.data.vertices)
    zero_weight = 0
    for v in garment.data.vertices:
        total_w = sum(g.weight for g in v.groups)
        if total_w < 0.001:
            zero_weight += 1

    zero_pct = zero_weight / total_verts * 100 if total_verts > 0 else 0

    print(f"    필수 본: {len(found)}/{len(required)}")
    if missing:
        print(f"    [WARN] 누락 본: {missing}")
    print(f"    Vertex groups: {len(garment.vertex_groups)}")
    print(f"    가중치 없는 vertex: {zero_weight} ({zero_pct:.1f}%)")

    passed = len(missing) == 0 and zero_pct < 5.0
    verdict = "PASS" if passed else "FAIL"
    print(f"    판정: {verdict}")
    return passed


# ===================================================================
# Step 6: Export GLB
# ===================================================================

def export_glb(garment, armature, output_path):
    """garment + armature를 GLB로 export."""
    # OBJECT 모드 확인
    if bpy.context.active_object and bpy.context.active_object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')

    # 포즈 초기화 (T-pose)
    _ensure_active(armature)
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.pose.transforms_clear()
    bpy.ops.object.mode_set(mode='OBJECT')
    print(f"    포즈 초기화 (T-pose)")

    # garment + armature만 선택
    bpy.ops.object.select_all(action='DESELECT')
    armature.select_set(True)
    garment.select_set(True)
    bpy.context.view_layer.objects.active = armature

    # 출력 디렉토리 생성
    out_abs = os.path.abspath(output_path)
    os.makedirs(os.path.dirname(out_abs), exist_ok=True)

    # Export — Blender 버전별 호환 시도
    export_kwargs = {
        'filepath': out_abs,
        'export_format': 'GLB',
        'use_selection': True,
        'export_apply': False,
        'export_animations': False,
    }

    exported = False
    attempts = [
        {'export_skins': True},
        {'export_def_bones': True},
        {},
    ]
    for extra in attempts:
        try:
            bpy.ops.export_scene.gltf(**export_kwargs, **extra)
            exported = True
            break
        except TypeError:
            continue
        except RuntimeError as e:
            print(f"    [WARN] Export 시도 실패: {e}")
            continue

    if exported:
        size_kb = os.path.getsize(out_abs) / 1024
        print(f"    [OK] Export: {out_abs}")
        print(f"      크기: {size_kb:.1f} KB")
    else:
        print(f"    [FAIL] Export 실패 — 모든 시도 실패")

    return exported


# ===================================================================
# MAIN
# ===================================================================

def main():
    args = parse_args()
    cli_mode = args is not None

    # CLI 인자 또는 기본값
    if cli_mode:
        garment_path = args.garment
        avatar_path = args.avatar
        output_path = args.output
        garment_type = args.type
        thickness_mm = args.thickness
        smooth_factor = args.smooth_factor
        smooth_repeat = args.smooth_repeat
        cleanup_thresh = args.cleanup_threshold
    else:
        output_path = str(PROJECT_DIR / "ever" / "frontend" / "public" / "models" / "garment_L_vol.glb")
        garment_type = GARMENT_TYPE
        thickness_mm = SOLIDIFY_THICKNESS_MM
        smooth_factor = FINAL_SMOOTH_FACTOR
        smooth_repeat = FINAL_SMOOTH_REPEAT
        cleanup_thresh = CLEANUP_THRESHOLD

    print("\n" + "=" * 64)
    print("  V-11: Solidify -> Weight Transfer -> Export")
    if cli_mode:
        print(f"  Mode: CLI (--background)")
        print(f"  Garment: {garment_path}")
        print(f"  Avatar:  {avatar_path}")
        print(f"  Output:  {output_path}")
    else:
        print(f"  Mode: Alt+P (씬 내 오브젝트 사용)")
        print(f"  Output:  {output_path}")
    print("=" * 64)

    # ── CLI 모드 ──
    if cli_mode:
        print("\n[Step 0/6] 씬 초기화 + GLB 임포트")
        clear_scene()

        # 1) 아바타 먼저 임포트
        print("\n  아바타 임포트...")
        avatar_data = import_glb(avatar_path, 'Avatar')
        if not avatar_data['armature']:
            print("  [ERROR] 아바타에 Armature 없음!")
            sys.exit(1)
        armature = avatar_data['armature']
        avatar_body = find_avatar_body_from_meshes(avatar_data['meshes'])
        if not avatar_body:
            print("  [ERROR] 아바타에 body 메시 없음!")
            sys.exit(1)
        print(f"  armature: {armature.name} ({len(armature.data.bones)} bones)")
        print(f"  body: {avatar_body.name} ({len(avatar_body.data.vertices):,} verts, "
              f"{len(avatar_body.vertex_groups)} vgroups)")

        # 2) 의류 임포트
        print("\n  의류 임포트...")
        garment_data = import_glb(garment_path, 'Garment')
        if not garment_data['meshes']:
            print("  [ERROR] 의류에 메시 없음!")
            sys.exit(1)
        garment = garment_data['meshes'][0]
        print(f"  garment: {garment.name} ({len(garment.data.vertices):,} verts)")

        # 3) ★ 핵심: garment 기존 리깅 제거 (크래시 방지)
        print("\n  garment 클린업 (기존 리깅 제거)...")
        strip_garment_clean(garment)

        # 4) garment 자체 armature 삭제 (avatar armature만 사용)
        delete_garment_armature(garment_data, armature)

    else:
        # ── Alt+P 모드 ──
        print("\n[씬 탐색]")
        garment = find_garment()
        avatar_body = find_avatar_body()
        armature = find_armature()

        # Alt+P에서도 안전하게 클린업
        print("\n  garment 클린업...")
        strip_garment_clean(garment)

    print(f"\n  garment:  '{garment.name}' ({len(garment.data.vertices):,} verts, "
          f"{len(garment.modifiers)} modifiers)")
    print(f"  avatar:   '{avatar_body.name}' ({len(avatar_body.data.vertices):,} verts)")
    print(f"  armature: '{armature.name}' ({len(armature.data.bones)} bones)")

    pre_verts = len(garment.data.vertices)
    pre_faces = len(garment.data.polygons)

    # ── Step 1: Solidify ──
    print(f"\n[Step 1/6] Solidify ({thickness_mm}mm, inward)")
    solidify_ok = apply_solidify(garment, thickness_mm, SOLIDIFY_OFFSET)
    if not solidify_ok:
        print("  [ERROR] Solidify 실패 — 중단")
        sys.exit(1)

    # ── Step 2: Smooth ──
    print(f"\n[Step 2/6] Smooth (factor={smooth_factor}, repeat={smooth_repeat})")
    apply_final_smooth(garment, smooth_factor, smooth_repeat)

    # ── Step 3: Weight Transfer ──
    print(f"\n[Step 3/6] Weight Transfer")
    transfer_weights(avatar_body, garment)
    cleanup_weights(garment, cleanup_thresh)
    remove_empty_groups(garment)

    # ── Step 4: Armature 연결 ──
    print(f"\n[Step 4/6] Armature 연결")
    setup_armature(garment, armature)

    # ── Step 5: 검증 ──
    print(f"\n[Step 5/6] 리깅 검증")
    rig_ok = validate_rigging(garment, garment_type)

    # ── Step 6: Export ──
    # 아바타 메시 숨기기 (의류 + armature만 export)
    if cli_mode:
        for mesh in avatar_data['meshes']:
            mesh.hide_set(True)
            mesh.select_set(False)

    print(f"\n[Step 6/6] GLB Export")
    export_ok = export_glb(garment, armature, output_path)

    # ── 결과 요약 ──
    post_verts = len(garment.data.vertices)
    post_faces = len(garment.data.polygons)

    print(f"\n{'=' * 64}")
    print(f"  V-11 결과")
    print(f"{'=' * 64}")
    print(f"  변형 전: {pre_verts:,} verts, {pre_faces:,} faces")
    print(f"  변형 후: {post_verts:,} verts, {post_faces:,} faces")
    print(f"  Solidify: {thickness_mm}mm {'PASS' if post_verts > pre_verts else 'FAIL'}")
    print(f"  리깅:     {'PASS' if rig_ok else 'FAIL'}")
    print(f"  Export:   {'PASS' if export_ok else 'FAIL'}")
    print(f"  출력:     {output_path}")

    if rig_ok and export_ok:
        print(f"\n  V-11 성공! 다음 단계 (V-12):")
        print(f'    python scripts/validate_glb.py "{output_path}" --type {garment_type}')
        print(f"\n  8/8 PASS 확인 후 브라우저 /fit-test 에서 rebind + 5포즈 검증")
    else:
        print(f"\n  V-11 실패 항목 있음 — 위 로그 확인")

    print(f"{'=' * 64}\n")

    if not (rig_ok and export_ok):
        sys.exit(1)


# ── 진입점 ──
if __name__ == "__main__":
    main()
else:
    main()
