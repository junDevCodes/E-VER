"""
Track A: SAM3DBody Weight Transfer 자동 리깅 스크립트

rigged_avatar.glb의 MHR 126본 가중치를 정적 의류 메시에 자동 전이.
Blender 4.x+ Python API 사용.

실행 방법:
  blender --background --python auto_rig_weight_transfer.py -- \
    --avatar "path/to/rigged_avatar.glb" \
    --garment "path/to/trellis2_output.glb" \
    --output "path/to/garment_rigged.glb"

또는 Blender GUI에서:
  Edit > Preferences > File Paths 확인 후
  Scripting 탭 > Open > 이 파일 실행
"""

import bpy
import sys
import os
import json
import argparse
from pathlib import Path
from mathutils import Vector


# ─── MHR 필수 본 ────────────────────────────────────────────────────
# Single Source of Truth: scripts/mhr_bones_dump.json
# (자동 생성: python scripts/extract_mhr_bones.py)
# 본 목록 변경 시 extract_mhr_bones.py의 GARMENT_*_BONES를 수정 후 재실행.

def _load_bone_contract() -> dict:
    """mhr_bones_dump.json에서 garment bone 목록을 로드한다."""
    json_path = Path(__file__).resolve().parent.parent / 'mhr_bones_dump.json'
    if json_path.exists():
        with open(json_path, 'r', encoding='utf-8') as f:
            data = json.load(f)
        return data.get('garmentBones', {})
    print(f"[WARN] {json_path} not found — using hardcoded fallback")
    return {}

_contract = _load_bone_contract()

UPPER_BODY_REQUIRED_BONES = _contract.get('upper', [
    'root', 'c_spine0', 'c_spine1', 'c_spine2', 'c_spine3',
    'c_neck',
    'l_clavicle', 'l_uparm', 'l_lowarm', 'l_wrist_twist', 'l_wrist',
    'r_clavicle', 'r_uparm', 'r_lowarm', 'r_wrist_twist', 'r_wrist',
])

LOWER_BODY_REQUIRED_BONES = _contract.get('lower', [
    'root', 'c_spine0',
    'l_upleg', 'l_lowleg', 'l_foot',
    'r_upleg', 'r_lowleg', 'r_foot',
])

FULL_BODY_REQUIRED_BONES = _contract.get('full',
    sorted(set(UPPER_BODY_REQUIRED_BONES + LOWER_BODY_REQUIRED_BONES)))

GARMENT_REQUIRED_BONES = {
    'upper': UPPER_BODY_REQUIRED_BONES,
    'lower': LOWER_BODY_REQUIRED_BONES,
    'full': FULL_BODY_REQUIRED_BONES,
}


def parse_args():
    """Blender의 -- 이후 인자를 파싱"""
    argv = sys.argv
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    else:
        argv = []

    parser = argparse.ArgumentParser(description='MHR Weight Transfer 자동 리깅')
    parser.add_argument('--avatar', required=True, help='아바타 GLB 경로 (rigged_avatar.glb)')
    parser.add_argument('--garment', required=True, help='정적 의류 GLB 경로')
    parser.add_argument('--output', required=True, help='출력 리깅 GLB 경로')
    parser.add_argument('--type', choices=['upper', 'lower', 'full'], default='upper',
                        help='의류 유형 (상의/하의/전신)')
    parser.add_argument('--cleanup-threshold', type=float, default=0.01,
                        help='이 값 미만의 가중치는 0으로 정리 (기본 0.01)')
    parser.add_argument('--skip-align', action='store_true',
                        help='위치 정렬 건너뜀 (경로 C: 아바타 추출 시 이미 정렬됨)')
    return parser.parse_args(argv)


def clear_scene():
    """씬 전체 초기화"""
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    # Orphan 데이터 정리
    for block in bpy.data.meshes:
        if block.users == 0:
            bpy.data.meshes.remove(block)
    for block in bpy.data.armatures:
        if block.users == 0:
            bpy.data.armatures.remove(block)


def import_glb(filepath: str, name_prefix: str):
    """GLB 임포트 후 오브젝트 반환"""
    before = set(bpy.data.objects.keys())
    bpy.ops.import_scene.gltf(filepath=filepath)
    after = set(bpy.data.objects.keys())
    new_objects = after - before

    result = {
        'armature': None,
        'meshes': [],
        'all': []
    }

    for obj_name in new_objects:
        obj = bpy.data.objects[obj_name]
        result['all'].append(obj)
        if obj.type == 'ARMATURE':
            result['armature'] = obj
        elif obj.type == 'MESH':
            result['meshes'].append(obj)

    print(f"[{name_prefix}] 임포트 완료: armature={result['armature'] is not None}, "
          f"meshes={len(result['meshes'])}")
    return result


def find_avatar_body_mesh(avatar_objects):
    """아바타에서 SkinnedMesh (가중치가 있는 메시) 찾기"""
    for mesh in avatar_objects['meshes']:
        if mesh.vertex_groups and len(mesh.vertex_groups) > 0:
            return mesh
    # vertex_groups가 없으면 가장 큰 메시 반환
    if avatar_objects['meshes']:
        return max(avatar_objects['meshes'], key=lambda m: len(m.data.vertices))
    return None


def align_garment_to_avatar(garment_meshes, avatar_armature):
    """
    의류 메시를 아바타 중심에 정렬.
    아바타 root 본의 world 위치를 기준으로 의류를 이동.
    """
    if not avatar_armature:
        print("[경고] 아바타 armature 없음, 정렬 건너뜀")
        return

    # 아바타 바운딩 박스 중심 계산
    avatar_center_y = 0
    for bone in avatar_armature.data.bones:
        if bone.name == 'root':
            avatar_center_y = bone.head_local.y
            break

    for mesh in garment_meshes:
        # 의류 바운딩 박스 중심
        bbox = [mesh.matrix_world @ Vector(corner) for corner in mesh.bound_box]
        garment_center = sum((v for v in bbox), Vector()) / 8

        # Y축 (높이) 정렬만 수행, XZ는 중앙 유지
        offset_y = avatar_center_y - garment_center.y
        mesh.location.y += offset_y
        print(f"[정렬] {mesh.name}: Y 오프셋 {offset_y:.4f}m")


def setup_armature_modifier(garment_mesh, avatar_armature):
    """의류 메시에 아바타 Armature modifier 추가"""
    # 기존 Armature modifier 제거
    for mod in garment_mesh.modifiers:
        if mod.type == 'ARMATURE':
            garment_mesh.modifiers.remove(mod)

    mod = garment_mesh.modifiers.new(name='MHR_Armature', type='ARMATURE')
    mod.object = avatar_armature
    mod.use_vertex_groups = True
    print(f"[Armature] {garment_mesh.name} → {avatar_armature.name} 연결됨")


def transfer_weights(source_mesh, target_mesh, method='POLYINTERP_NEAREST'):
    """
    Weight Transfer: 아바타 메시 → 의류 메시로 스킨 가중치 복사.

    method:
      POLYINTERP_NEAREST — 가장 가까운 폴리곤 보간 (기본, 가장 정확)
      NEAREST_NORMAL     — 법선 기준 최근접
      NEAREST_FACE       — 최근접 면
    """
    # 소스 메시 활성화
    bpy.context.view_layer.objects.active = target_mesh
    target_mesh.select_set(True)
    source_mesh.select_set(True)

    # 기존 vertex group 전부 제거 (깨끗한 시작)
    target_mesh.vertex_groups.clear()

    # 소스의 vertex group 이름을 타겟에 복제 (빈 그룹)
    for vg in source_mesh.vertex_groups:
        target_mesh.vertex_groups.new(name=vg.name)

    print(f"[Transfer] {source_mesh.name} → {target_mesh.name} ({method})")
    print(f"  소스 vertex groups: {len(source_mesh.vertex_groups)}")
    print(f"  타겟 vertices: {len(target_mesh.data.vertices)}")

    # Data Transfer modifier로 가중치 전이
    mod = target_mesh.modifiers.new(name='WeightTransfer', type='DATA_TRANSFER')
    mod.object = source_mesh
    mod.use_vert_data = True
    mod.data_types_verts = {'VGROUP_WEIGHTS'}

    if method == 'POLYINTERP_NEAREST':
        mod.vert_mapping = 'POLYINTERP_NEAREST'
    elif method == 'NEAREST_NORMAL':
        mod.vert_mapping = 'NEAREST_NORMAL'
    else:
        mod.vert_mapping = 'NEAREST'

    # Modifier 적용
    bpy.context.view_layer.objects.active = target_mesh
    bpy.ops.object.modifier_apply(modifier=mod.name)

    print(f"  전이 완료: {len(target_mesh.vertex_groups)} groups")


def cleanup_weights(mesh, threshold=0.01):
    """
    작은 가중치 정리 + 정규화.
    threshold 미만 가중치를 제거하고, 나머지를 정규화한다.
    vertex_groups API 사용 (add/remove) — 직접 g.weight 수정보다 안정적.
    """
    cleaned = 0
    for vertex in mesh.data.vertices:
        # 현재 vertex의 (group_index, weight) 수집
        entries = [(g.group, g.weight) for g in vertex.groups]

        kept = [(gi, w) for gi, w in entries if w >= threshold]
        removed = [(gi, w) for gi, w in entries if w < threshold]

        # threshold 미만 가중치 제거
        for gi, _ in removed:
            vg = mesh.vertex_groups[gi]
            vg.remove([vertex.index])
            cleaned += 1

        # 정규화: 남은 가중치 합이 1.0이 되도록
        total = sum(w for _, w in kept)
        if total > 0 and abs(total - 1.0) > 1e-6:
            for gi, w in kept:
                vg = mesh.vertex_groups[gi]
                vg.add([vertex.index], w / total, 'REPLACE')

    mesh.data.update()
    print(f"[Cleanup] {mesh.name}: {cleaned}개 미세 가중치 제거 (threshold={threshold})")


def remove_unused_vertex_groups(mesh, garment_type='upper'):
    """
    의류 유형에 맞지 않는 본 그룹 제거.
    상의: 다리 관련 본 가중치가 극히 작으면 제거.
    """
    to_remove = []
    for vg in mesh.vertex_groups:
        # 이 그룹에 가중치가 있는 vertex 수 확인
        has_weight = False
        for vertex in mesh.data.vertices:
            for g in vertex.groups:
                if g.group == vg.index and g.weight > 0.001:
                    has_weight = True
                    break
            if has_weight:
                break

        if not has_weight:
            to_remove.append(vg.name)

    for name in to_remove:
        vg = mesh.vertex_groups.get(name)
        if vg:
            mesh.vertex_groups.remove(vg)

    if to_remove:
        print(f"[정리] {len(to_remove)}개 빈 vertex group 제거")


def validate_result(mesh, garment_type='upper'):
    """리깅 결과 검증 — mhr-bones.ts validateGarmentBones()와 동일 기준"""
    required = GARMENT_REQUIRED_BONES.get(garment_type, FULL_BODY_REQUIRED_BONES)

    vg_names = set(vg.name for vg in mesh.vertex_groups)
    found = [b for b in required if b in vg_names]
    missing = [b for b in required if b not in vg_names]

    # Vertex 가중치 통계
    total_verts = len(mesh.data.vertices)
    zero_weight_verts = 0
    for v in mesh.data.vertices:
        total_weight = sum(g.weight for g in v.groups)
        if total_weight < 0.001:
            zero_weight_verts += 1

    print(f"\n{'='*50}")
    print(f"[검증] {mesh.name}")
    print(f"  필수 본 존재: {len(found)}/{len(required)}")
    if missing:
        print(f"  누락 본: {missing}")
    print(f"  Vertex groups: {len(mesh.vertex_groups)}")
    print(f"  총 vertices: {total_verts}")
    print(f"  가중치 없는 vertices: {zero_weight_verts} ({zero_weight_verts/total_verts*100:.1f}%)")

    verdict = 'ACCEPT' if not missing and zero_weight_verts / total_verts < 0.05 else 'REJECT'
    print(f"  판정: {verdict}")
    print(f"{'='*50}\n")

    return verdict == 'ACCEPT'


def parent_mesh_to_armature(mesh, armature):
    """메시를 Armature의 자식으로 설정 (Armature Deform with vertex groups)"""
    mesh.parent = armature
    mesh.matrix_parent_inverse = armature.matrix_world.inverted()

    # Armature modifier가 없으면 추가
    has_armature_mod = any(m.type == 'ARMATURE' for m in mesh.modifiers)
    if not has_armature_mod:
        mod = mesh.modifiers.new(name='Armature', type='ARMATURE')
        mod.object = armature


def export_glb(filepath: str, armature, meshes):
    """선택한 오브젝트만 GLB로 내보내기"""
    # 먼저 모든 선택 해제
    bpy.ops.object.select_all(action='DESELECT')

    # 내보낼 오브젝트 선택
    armature.select_set(True)
    for mesh in meshes:
        mesh.select_set(True)
    bpy.context.view_layer.objects.active = armature

    # 출력 디렉토리 생성
    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)

    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_animations=False,  # 애니메이션 불필요
        export_skins=True,        # 스킨 가중치 포함 (핵심)
    )
    print(f"[Export] {filepath} 내보내기 완료")


def main():
    args = parse_args()

    print("\n" + "="*60)
    print("  Track A: SAM3DBody Weight Transfer 자동 리깅")
    print("="*60)
    print(f"  Avatar:  {args.avatar}")
    print(f"  Garment: {args.garment}")
    print(f"  Output:  {args.output}")
    print(f"  Type:    {args.type}")
    print("="*60 + "\n")

    # 1. 씬 초기화
    clear_scene()

    # 2. 아바타 임포트
    print("\n[Step 1/7] 아바타 임포트...")
    avatar = import_glb(args.avatar, 'Avatar')
    if not avatar['armature']:
        print("[에러] 아바타에 Armature가 없습니다!")
        sys.exit(1)

    avatar_body = find_avatar_body_mesh(avatar)
    if not avatar_body:
        print("[에러] 아바타에 메시가 없습니다!")
        sys.exit(1)
    print(f"  아바타 본 수: {len(avatar['armature'].data.bones)}")

    # 3. 의류 임포트
    print("\n[Step 2/7] 의류 메시 임포트...")
    garment = import_glb(args.garment, 'Garment')
    if not garment['meshes']:
        print("[에러] 의류에 메시가 없습니다!")
        sys.exit(1)

    # 4. 의류 위치 정렬
    print("\n[Step 3/7] 의류-아바타 위치 정렬...")
    # Transform 적용 (스케일/회전이 메시에 직접 적용되도록)
    for mesh in garment['meshes']:
        bpy.context.view_layer.objects.active = mesh
        mesh.select_set(True)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        mesh.select_set(False)

    # 4b. 아바타-의류 위치 정렬 (경로 A/B: 외부 메시 정렬 필요)
    if not args.skip_align:
        align_garment_to_avatar(garment['meshes'], avatar['armature'])
    else:
        print("  --skip-align: 정렬 건너뜀 (이미 정렬된 입력)")

    # 5. Weight Transfer 실행
    print("\n[Step 4/7] Weight Transfer (POLYINTERP_NEAREST)...")
    for mesh in garment['meshes']:
        transfer_weights(avatar_body, mesh, method='POLYINTERP_NEAREST')

    # 6. 가중치 정리
    print("\n[Step 5/7] 가중치 정리...")
    for mesh in garment['meshes']:
        cleanup_weights(mesh, threshold=args.cleanup_threshold)
        remove_unused_vertex_groups(mesh, args.type)

    # 7. Armature 연결
    print("\n[Step 6/7] Armature 연결...")
    for mesh in garment['meshes']:
        parent_mesh_to_armature(mesh, avatar['armature'])

    # 8. 검증
    print("\n[Step 7/7] 결과 검증...")
    all_pass = True
    for mesh in garment['meshes']:
        if not validate_result(mesh, args.type):
            all_pass = False

    if not all_pass:
        print("[경고] 일부 검증 실패 — 수동 보정이 필요할 수 있습니다")

    # 9. 내보내기 (아바타의 Armature + 의류 메시만)
    # 아바타 메시는 제외 (의류만 필요)
    # 먼저 아바타 메시를 숨기기
    for mesh in avatar['meshes']:
        mesh.hide_set(True)
        mesh.select_set(False)

    export_glb(args.output, avatar['armature'], garment['meshes'])

    print("\n[완료] 자동 리깅이 완료되었습니다!")
    if not all_pass:
        print("  ⚠ 검증 경고가 있습니다. Blender에서 수동 확인을 권장합니다.")


if __name__ == '__main__':
    main()
