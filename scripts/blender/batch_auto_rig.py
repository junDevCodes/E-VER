"""
Track B: Blender 스크립트 자동화 — 배치 리깅

여러 의류 GLB를 한 번에 자동 리깅하는 배치 스크립트.
Track A (auto_rig_weight_transfer.py)를 순차 호출하되,
추가로 가중치 자동 보정/스무딩을 수행.

실행 방법:
  blender --background --python batch_auto_rig.py -- \
    --avatar "path/to/rigged_avatar.glb" \
    --input-dir "path/to/static_garments/" \
    --output-dir "path/to/rigged_output/" \
    --type upper

또는 단일 파일:
  blender --background --python batch_auto_rig.py -- \
    --avatar "path/to/rigged_avatar.glb" \
    --garment "path/to/single_garment.glb" \
    --output-dir "path/to/rigged_output/" \
    --type upper
"""

import bpy
import sys
import os
import json
import argparse
from pathlib import Path


# ─── MHR 본 이름 ────────────────────────────────────────────────────
# Single Source of Truth: scripts/mhr_bones_dump.json
# (자동 생성: python scripts/extract_mhr_bones.py)

def _load_mhr_bone_names() -> set:
    """mhr_bones_dump.json에서 전체 본 이름을 로드한다."""
    json_path = Path(__file__).resolve().parent.parent / 'mhr_bones_dump.json'
    if json_path.exists():
        with open(json_path, 'r', encoding='utf-8') as f:
            data = json.load(f)
        garment = data.get('garmentBones', {})
        full = garment.get('full', [])
        # full bones + head (검증 리포트용)
        return set(full) | {'c_head'}
    print(f"[WARN] {json_path} not found — using hardcoded fallback")
    return set()

_loaded = _load_mhr_bone_names()
MHR_BONE_NAMES = _loaded if _loaded else {
    'root', 'c_spine0', 'c_spine1', 'c_spine2', 'c_spine3',
    'c_neck', 'c_head',
    'l_clavicle', 'l_uparm', 'l_lowarm', 'l_wrist_twist', 'l_wrist',
    'r_clavicle', 'r_uparm', 'r_lowarm', 'r_wrist_twist', 'r_wrist',
    'l_upleg', 'l_lowleg', 'l_foot',
    'r_upleg', 'r_lowleg', 'r_foot',
}

# 의류별 중점 조정 본
PROBLEM_ZONES = {
    'armpit': {
        'bones': ['l_uparm', 'r_uparm', 'l_clavicle', 'r_clavicle', 'c_spine3'],
        'description': '겨드랑이 영역 — 팔/어깨/가슴 본 경계',
    },
    'sleeve_end': {
        'bones': ['l_lowarm', 'r_lowarm', 'l_wrist', 'r_wrist'],
        'description': '소매 끝 — 전완/손목 전환점',
    },
    'hem': {
        'bones': ['c_spine0', 'l_upleg', 'r_upleg'],
        'description': '밑단 — 허리/골반 전환점',
    },
    'collar': {
        'bones': ['c_neck', 'c_spine3', 'c_head'],
        'description': '칼라/목 — 목/상부 척추 전환점',
    },
}


def parse_args():
    argv = sys.argv
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    else:
        argv = []

    parser = argparse.ArgumentParser(description='Blender 배치 자동 리깅')
    parser.add_argument('--avatar', required=True, help='아바타 GLB 경로')
    parser.add_argument('--garment', default=None, help='단일 의류 GLB (배치 대신)')
    parser.add_argument('--input-dir', default=None, help='의류 GLB 디렉토리 (배치)')
    parser.add_argument('--output-dir', required=True, help='출력 디렉토리')
    parser.add_argument('--type', choices=['upper', 'lower', 'full'], default='upper')
    parser.add_argument('--smooth-iterations', type=int, default=3,
                        help='가중치 스무딩 반복 횟수 (기본 3)')
    parser.add_argument('--smooth-factor', type=float, default=0.5,
                        help='스무딩 팩터 0~1 (기본 0.5)')
    return parser.parse_args(argv)


def clear_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for block in bpy.data.meshes:
        if block.users == 0:
            bpy.data.meshes.remove(block)
    for block in bpy.data.armatures:
        if block.users == 0:
            bpy.data.armatures.remove(block)


def import_glb(filepath):
    before = set(bpy.data.objects.keys())
    bpy.ops.import_scene.gltf(filepath=filepath)
    after = set(bpy.data.objects.keys())
    new_objects = after - before

    result = {'armature': None, 'meshes': [], 'all': []}
    for name in new_objects:
        obj = bpy.data.objects[name]
        result['all'].append(obj)
        if obj.type == 'ARMATURE':
            result['armature'] = obj
        elif obj.type == 'MESH':
            result['meshes'].append(obj)
    return result


def find_skinned_mesh(objects):
    for mesh in objects['meshes']:
        if mesh.vertex_groups and len(mesh.vertex_groups) > 0:
            return mesh
    if objects['meshes']:
        return max(objects['meshes'], key=lambda m: len(m.data.vertices))
    return None


def transfer_weights(source, target):
    """POLYINTERP_NEAREST Weight Transfer"""
    bpy.context.view_layer.objects.active = target
    target.select_set(True)

    target.vertex_groups.clear()
    for vg in source.vertex_groups:
        target.vertex_groups.new(name=vg.name)

    mod = target.modifiers.new(name='WT', type='DATA_TRANSFER')
    mod.object = source
    mod.use_vert_data = True
    mod.data_types_verts = {'VGROUP_WEIGHTS'}
    mod.vert_mapping = 'POLYINTERP_NEAREST'

    bpy.ops.object.modifier_apply(modifier=mod.name)
    target.select_set(False)


def smooth_weights(mesh, iterations=3, factor=0.5):
    """
    인접 vertex 기반 가중치 스무딩.
    Track A 대비 추가 품질 개선 — 경계 영역 부드럽게.
    """
    bpy.context.view_layer.objects.active = mesh
    mesh.select_set(True)

    # Weight Paint 모드에서 Smooth 실행
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')

    for vg in mesh.vertex_groups:
        mesh.vertex_groups.active = vg
        for _ in range(iterations):
            bpy.ops.object.vertex_group_smooth(
                group_select_mode='ACTIVE',
                factor=factor,
                repeat=1,
                expand=0.0
            )

    bpy.ops.object.mode_set(mode='OBJECT')
    mesh.select_set(False)
    print(f"[Smooth] {mesh.name}: {iterations}회 × {factor} 스무딩 완료")


def identify_problem_zones(mesh, armature, garment_type='upper'):
    """
    문제 영역(겨드랑이, 소매끝, 밑단, 칼라) 진단.
    경계 vertex 수를 카운트하여 수동 보정 필요 영역을 식별한다.
    (실제 가중치 수정은 미구현 — smooth_weights()로 대체)
    """
    if garment_type == 'upper':
        zones = ['armpit', 'sleeve_end', 'collar']
    elif garment_type == 'lower':
        zones = ['hem']
    else:
        zones = list(PROBLEM_ZONES.keys())

    for zone_name in zones:
        zone = PROBLEM_ZONES[zone_name]
        bone_names = zone['bones']

        # 해당 본에 영향받는 vertex 인덱스 수집
        affected_verts = set()
        for vg_name in bone_names:
            vg = mesh.vertex_groups.get(vg_name)
            if not vg:
                continue
            for v in mesh.data.vertices:
                for g in v.groups:
                    if g.group == vg.index and g.weight > 0.01:
                        affected_verts.add(v.index)

        if affected_verts:
            print(f"[Zone Fix] {zone_name}: {len(affected_verts)} vertices 보정 대상")


def cleanup_weights(mesh, threshold=0.01):
    """미세 가중치 제거 + 정규화 (vertex_groups API 사용)"""
    cleaned = 0
    for v in mesh.data.vertices:
        entries = [(g.group, g.weight) for g in v.groups]
        kept = [(gi, w) for gi, w in entries if w >= threshold]
        removed = [(gi, w) for gi, w in entries if w < threshold]

        for gi, _ in removed:
            mesh.vertex_groups[gi].remove([v.index])
            cleaned += 1

        total = sum(w for _, w in kept)
        if total > 0 and abs(total - 1.0) > 1e-6:
            for gi, w in kept:
                mesh.vertex_groups[gi].add([v.index], w / total, 'REPLACE')

    mesh.data.update()
    print(f"[Cleanup] {cleaned}개 미세 가중치 제거")


def remove_empty_groups(mesh):
    """가중치 없는 vertex group 제거"""
    to_remove = []
    for vg in mesh.vertex_groups:
        has_weight = any(
            any(g.group == vg.index and g.weight > 0.001 for g in v.groups)
            for v in mesh.data.vertices
        )
        if not has_weight:
            to_remove.append(vg.name)

    for name in to_remove:
        vg = mesh.vertex_groups.get(name)
        if vg:
            mesh.vertex_groups.remove(vg)
    if to_remove:
        print(f"[정리] {len(to_remove)}개 빈 group 제거")


def validate_and_report(mesh, garment_type):
    """검증 + 상세 리포트"""
    total_verts = len(mesh.data.vertices)
    zero_weight = sum(1 for v in mesh.data.vertices
                      if sum(g.weight for g in v.groups) < 0.001)

    vg_names = {vg.name for vg in mesh.vertex_groups}
    mhr_bones = vg_names & MHR_BONE_NAMES

    report = {
        'mesh': mesh.name,
        'vertices': total_verts,
        'zero_weight_verts': zero_weight,
        'zero_weight_pct': zero_weight / total_verts * 100 if total_verts > 0 else 0,
        'vertex_groups': len(mesh.vertex_groups),
        'mhr_bones_found': len(mhr_bones),
        'mhr_bones': sorted(mhr_bones),
        'verdict': 'ACCEPT' if zero_weight / total_verts < 0.05 else 'REJECT',
    }

    print(f"\n{'─'*50}")
    print(f"검증: {report['mesh']}")
    print(f"  Vertices: {report['vertices']}")
    print(f"  가중치 없음: {report['zero_weight_verts']} ({report['zero_weight_pct']:.1f}%)")
    print(f"  MHR 본: {report['mhr_bones_found']}")
    print(f"  판정: {report['verdict']}")
    print(f"{'─'*50}")

    return report


def export_glb(filepath, armature, meshes):
    bpy.ops.object.select_all(action='DESELECT')
    armature.select_set(True)
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = armature

    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)

    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_animations=False,
        export_skins=True,
    )
    print(f"[Export] {filepath}")


def process_single_garment(avatar_path, garment_path, output_path, args):
    """단일 의류 처리 파이프라인"""
    print(f"\n{'='*60}")
    print(f"  Processing: {os.path.basename(garment_path)}")
    print(f"{'='*60}")

    clear_scene()

    # 1. 임포트
    avatar = import_glb(avatar_path)
    garment = import_glb(garment_path)

    if not avatar['armature'] or not garment['meshes']:
        print("[에러] 아바타 armature 또는 의류 메시 없음")
        return False

    avatar_body = find_skinned_mesh(avatar)
    if not avatar_body:
        print("[에러] 아바타 body mesh 없음")
        return False

    # 2. Transform 적용
    for mesh in garment['meshes']:
        bpy.context.view_layer.objects.active = mesh
        mesh.select_set(True)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        mesh.select_set(False)

    # 3. Weight Transfer
    for mesh in garment['meshes']:
        transfer_weights(avatar_body, mesh)

    # 4. 스무딩 (Track A와의 차이점)
    for mesh in garment['meshes']:
        smooth_weights(mesh, args.smooth_iterations, args.smooth_factor)

    # 5. 문제 영역 보정 (Track A와의 차이점)
    for mesh in garment['meshes']:
        identify_problem_zones(mesh, avatar['armature'], args.type)

    # 6. 정리
    for mesh in garment['meshes']:
        cleanup_weights(mesh, threshold=0.01)
        remove_empty_groups(mesh)

    # 7. Armature 연결
    for mesh in garment['meshes']:
        mesh.parent = avatar['armature']
        mesh.matrix_parent_inverse = avatar['armature'].matrix_world.inverted()
        has_mod = any(m.type == 'ARMATURE' for m in mesh.modifiers)
        if not has_mod:
            mod = mesh.modifiers.new(name='Armature', type='ARMATURE')
            mod.object = avatar['armature']

    # 8. 아바타 메시 숨기기
    for mesh in avatar['meshes']:
        mesh.hide_set(True)
        mesh.select_set(False)

    # 9. 검증
    reports = []
    for mesh in garment['meshes']:
        reports.append(validate_and_report(mesh, args.type))

    # 10. 내보내기
    export_glb(output_path, avatar['armature'], garment['meshes'])

    return all(r['verdict'] == 'ACCEPT' for r in reports)


def main():
    args = parse_args()

    print("\n" + "="*60)
    print("  Track B: Blender 배치 자동 리깅 + 스무딩")
    print("="*60)

    os.makedirs(args.output_dir, exist_ok=True)

    # 처리할 파일 목록
    garment_files = []
    if args.garment:
        garment_files.append(args.garment)
    elif args.input_dir:
        for f in sorted(Path(args.input_dir).glob('*.glb')):
            garment_files.append(str(f))

    if not garment_files:
        print("[에러] 처리할 의류 파일이 없습니다")
        sys.exit(1)

    print(f"  대상: {len(garment_files)}개 파일")
    print(f"  스무딩: {args.smooth_iterations}회 × {args.smooth_factor}")

    # 배치 처리
    results = []
    for gf in garment_files:
        name = Path(gf).stem
        output = os.path.join(args.output_dir, f"{name}_rigged.glb")
        success = process_single_garment(args.avatar, gf, output, args)
        results.append((name, success))

    # 최종 요약
    print(f"\n{'='*60}")
    print("  배치 처리 결과")
    print(f"{'='*60}")
    for name, success in results:
        status = 'ACCEPT' if success else 'REJECT'
        print(f"  {name}: {status}")
    print(f"\n  총 {len(results)}건 중 {sum(1 for _, s in results if s)}건 성공")


if __name__ == '__main__':
    main()
