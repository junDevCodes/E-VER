# pyright: reportMissingImports=false

"""
Blender Headless 자동 리깅 스크립트.

사용법:
blender --background --python auto_rig.py -- --input <input.glb> --output <output.glb>

의류 메시에 18-bone VRM 호환 Armature를 생성하고 Bone Heat 기반 자동
웨이트를 적용한다.
"""

import argparse
import os
import sys

import bpy
from mathutils import Vector


SUPPORTED_BONE_COUNT = 18
MINIMUM_REQUIRED_BONES = 10


def parse_args() -> argparse.Namespace:
    """Blender '--' 이후 전달된 커맨드라인 인수를 파싱한다."""
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="Auto-rig garment GLB")
    parser.add_argument("--input", required=True, help="입력 GLB 파일 경로")
    parser.add_argument("--output", required=True, help="출력 GLB 파일 경로")
    parser.add_argument(
        "--bone-count",
        type=int,
        default=SUPPORTED_BONE_COUNT,
        help=f"본 개수 (기본값: {SUPPORTED_BONE_COUNT})",
    )
    return parser.parse_args(argv)


def clear_scene() -> None:
    """기존 씬 오브젝트와 컬렉션을 정리한다."""
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    for collection in list(bpy.data.collections):
        bpy.data.collections.remove(collection)


def import_glb(filepath: str) -> list[bpy.types.Object]:
    """GLB 파일을 임포트하고 메시 오브젝트 목록을 반환한다."""
    bpy.ops.import_scene.gltf(filepath=filepath)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"메시를 찾을 수 없습니다: {filepath}")

    print(f"[auto_rig] 메시 {len(meshes)}개를 임포트했습니다.")
    return meshes


def normalize_meshes(meshes: list[bpy.types.Object]) -> None:
    """메시의 회전과 스케일을 적용해 본 배치 계산을 안정화한다."""
    bpy.ops.object.select_all(action="DESELECT")

    for mesh_obj in meshes:
        mesh_obj.select_set(True)

    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def get_mesh_bounds(meshes: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    """모든 메시의 월드 좌표 기준 바운딩 박스를 계산한다."""
    min_co = Vector((float("inf"), float("inf"), float("inf")))
    max_co = Vector((float("-inf"), float("-inf"), float("-inf")))

    for mesh_obj in meshes:
        for corner in mesh_obj.bound_box:
            world_co = mesh_obj.matrix_world @ Vector(corner)
            min_co.x = min(min_co.x, world_co.x)
            min_co.y = min(min_co.y, world_co.y)
            min_co.z = min(min_co.z, world_co.z)
            max_co.x = max(max_co.x, world_co.x)
            max_co.y = max(max_co.y, world_co.y)
            max_co.z = max(max_co.z, world_co.z)

    return min_co, max_co


def _bone_position(
    center: Vector, x: float, y: float, z: float
) -> tuple[float, float, float]:
    """중심 좌표를 기준으로 본 위치를 계산한다."""
    return (center.x + x, center.y + y, z)


def create_armature(meshes: list[bpy.types.Object]) -> bpy.types.Object:
    """의류 메시 바운딩 박스를 기준으로 18개 본 Armature를 생성한다."""
    min_co, max_co = get_mesh_bounds(meshes)
    center = (min_co + max_co) / 2
    height = max(max_co.z - min_co.z, 0.01)
    width = max(max_co.x - min_co.x, 0.01)

    bpy.ops.object.armature_add(
        enter_editmode=True, location=(center.x, center.y, min_co.z)
    )
    armature_obj = bpy.context.active_object
    armature_obj.name = "GarmentArmature"
    armature = armature_obj.data
    armature.name = "GarmentArmature"

    bpy.ops.armature.select_all(action="SELECT")
    bpy.ops.armature.delete()

    hip_z = min_co.z + height * 0.40
    spine_z = min_co.z + height * 0.50
    chest_z = min_co.z + height * 0.65
    neck_z = min_co.z + height * 0.85
    head_z = max_co.z
    shoulder_offset_x = width * 0.25
    arm_end_x = width * 0.55
    leg_z = min_co.z
    shoulder_z = chest_z + (neck_z - chest_z) * 0.8
    upper_arm_z = chest_z + (neck_z - chest_z) * 0.5

    bone_specs = {
        "Hips": {
            "head": _bone_position(center, 0.0, 0.0, hip_z),
            "tail": _bone_position(center, 0.0, 0.0, spine_z),
            "parent": None,
        },
        "Spine": {
            "head": _bone_position(center, 0.0, 0.0, spine_z),
            "tail": _bone_position(center, 0.0, 0.0, chest_z),
            "parent": "Hips",
        },
        "Chest": {
            "head": _bone_position(center, 0.0, 0.0, chest_z),
            "tail": _bone_position(center, 0.0, 0.0, neck_z),
            "parent": "Spine",
        },
        "Neck": {
            "head": _bone_position(center, 0.0, 0.0, neck_z),
            "tail": _bone_position(center, 0.0, 0.0, neck_z + height * 0.07),
            "parent": "Chest",
        },
        "Head": {
            "head": _bone_position(center, 0.0, 0.0, neck_z + height * 0.07),
            "tail": _bone_position(center, 0.0, 0.0, head_z),
            "parent": "Neck",
        },
        "LeftShoulder": {
            "head": _bone_position(center, 0.0, 0.0, shoulder_z),
            "tail": _bone_position(center, shoulder_offset_x, 0.0, shoulder_z),
            "parent": "Chest",
        },
        "LeftUpperArm": {
            "head": _bone_position(center, shoulder_offset_x, 0.0, shoulder_z),
            "tail": _bone_position(center, arm_end_x * 0.7, 0.0, upper_arm_z),
            "parent": "LeftShoulder",
        },
        "LeftLowerArm": {
            "head": _bone_position(center, arm_end_x * 0.7, 0.0, upper_arm_z),
            "tail": _bone_position(center, arm_end_x, 0.0, chest_z),
            "parent": "LeftUpperArm",
        },
        "LeftHand": {
            "head": _bone_position(center, arm_end_x, 0.0, chest_z),
            "tail": _bone_position(
                center, arm_end_x + width * 0.05, 0.0, chest_z - height * 0.03
            ),
            "parent": "LeftLowerArm",
        },
        "RightShoulder": {
            "head": _bone_position(center, 0.0, 0.0, shoulder_z),
            "tail": _bone_position(center, -shoulder_offset_x, 0.0, shoulder_z),
            "parent": "Chest",
        },
        "RightUpperArm": {
            "head": _bone_position(center, -shoulder_offset_x, 0.0, shoulder_z),
            "tail": _bone_position(center, -arm_end_x * 0.7, 0.0, upper_arm_z),
            "parent": "RightShoulder",
        },
        "RightLowerArm": {
            "head": _bone_position(center, -arm_end_x * 0.7, 0.0, upper_arm_z),
            "tail": _bone_position(center, -arm_end_x, 0.0, chest_z),
            "parent": "RightUpperArm",
        },
        "RightHand": {
            "head": _bone_position(center, -arm_end_x, 0.0, chest_z),
            "tail": _bone_position(
                center, -arm_end_x - width * 0.05, 0.0, chest_z - height * 0.03
            ),
            "parent": "RightLowerArm",
        },
        "LeftUpperLeg": {
            "head": _bone_position(center, width * 0.1, 0.0, hip_z),
            "tail": _bone_position(center, width * 0.1, 0.0, hip_z - height * 0.22),
            "parent": "Hips",
        },
        "LeftLowerLeg": {
            "head": _bone_position(center, width * 0.1, 0.0, hip_z - height * 0.22),
            "tail": _bone_position(center, width * 0.1, 0.0, leg_z + height * 0.03),
            "parent": "LeftUpperLeg",
        },
        "LeftFoot": {
            "head": _bone_position(center, width * 0.1, 0.0, leg_z + height * 0.03),
            "tail": _bone_position(center, width * 0.1, -height * 0.08, leg_z),
            "parent": "LeftLowerLeg",
        },
        "RightUpperLeg": {
            "head": _bone_position(center, -width * 0.1, 0.0, hip_z),
            "tail": _bone_position(center, -width * 0.1, 0.0, hip_z - height * 0.22),
            "parent": "Hips",
        },
        "RightLowerLeg": {
            "head": _bone_position(center, -width * 0.1, 0.0, hip_z - height * 0.22),
            "tail": _bone_position(center, -width * 0.1, 0.0, leg_z + height * 0.03),
            "parent": "RightUpperLeg",
        },
        "RightFoot": {
            "head": _bone_position(center, -width * 0.1, 0.0, leg_z + height * 0.03),
            "tail": _bone_position(center, -width * 0.1, -height * 0.08, leg_z),
            "parent": "RightLowerLeg",
        },
    }

    bones = {}
    for name, spec in bone_specs.items():
        bone = armature.edit_bones.new(name)
        bone.head = Vector(spec["head"])
        bone.tail = Vector(spec["tail"])
        bones[name] = bone

    for name, spec in bone_specs.items():
        parent_name = spec["parent"]
        if parent_name and parent_name in bones:
            bones[name].parent = bones[parent_name]
            bones[name].use_connect = False

    bpy.ops.object.mode_set(mode="OBJECT")
    return armature_obj


def bind_weights(
    armature_obj: bpy.types.Object, meshes: list[bpy.types.Object]
) -> None:
    """Automatic Weights를 우선 시도하고 실패 시 Envelope Weights로 폴백한다."""
    bpy.ops.object.select_all(action="DESELECT")

    for mesh_obj in meshes:
        mesh_obj.select_set(True)

    armature_obj.select_set(True)
    bpy.context.view_layer.objects.active = armature_obj

    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        print("[auto_rig] Bone Heat 바인딩에 성공했습니다.")
    except RuntimeError as error:
        print(f"[auto_rig] Bone Heat 실패: {error}. Envelope Weights로 재시도합니다.")
        bpy.ops.object.parent_set(type="ARMATURE_ENVELOPE")
        print("[auto_rig] Envelope Weights를 적용했습니다.")

    for mesh_obj in meshes:
        bpy.context.view_layer.objects.active = mesh_obj
        bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
        bpy.ops.object.vertex_group_normalize_all()
        bpy.ops.object.mode_set(mode="OBJECT")

    print("[auto_rig] 웨이트 바인딩이 완료되었습니다.")


def export_glb(filepath: str) -> None:
    """리깅된 메시와 Armature를 GLB로 내보낸다."""
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=False,
        export_animations=False,
        export_skins=True,
        export_morph=False,
        export_apply=False,
        export_yup=True,
    )
    print(f"[auto_rig] 리깅된 GLB를 저장했습니다: {filepath}")


def verify_rig(armature_obj: bpy.types.Object, meshes: list[bpy.types.Object]) -> None:
    """생성된 본 수와 메시 웨이트 할당 여부를 확인하고 실패 시 예외를 발생시킨다."""
    bone_count = len(armature_obj.data.bones)
    print("[auto_rig] 검증 결과")
    print(f"  - 본 개수: {bone_count}")

    if bone_count < MINIMUM_REQUIRED_BONES:
        raise RuntimeError(
            "생성된 본 개수가 너무 적습니다. "
            f"기대 최소값: {MINIMUM_REQUIRED_BONES}, 실제값: {bone_count}"
        )

    for mesh_obj in meshes:
        vertex_group_count = len(mesh_obj.vertex_groups)
        vertex_count = len(mesh_obj.data.vertices)
        unweighted_count = 0
        has_armature_modifier = any(
            modifier.type == "ARMATURE" for modifier in mesh_obj.modifiers
        )

        for vertex in mesh_obj.data.vertices:
            if len(vertex.groups) == 0:
                unweighted_count += 1

        print(
            f"  - 메시 '{mesh_obj.name}': 정점 {vertex_count}개, "
            f"그룹 {vertex_group_count}개, 미할당 정점 {unweighted_count}개"
        )

        if not has_armature_modifier:
            raise RuntimeError(
                f"메시 '{mesh_obj.name}'에 Armature modifier가 없습니다."
            )

        if vertex_group_count == 0:
            raise RuntimeError(
                f"메시 '{mesh_obj.name}'에 생성된 vertex group이 없습니다."
            )

        if vertex_count > 0 and unweighted_count == vertex_count:
            raise RuntimeError(
                f"메시 '{mesh_obj.name}'의 모든 정점이 미할당 상태입니다."
            )


def main() -> None:
    """자동 리깅 파이프라인을 순차 실행한다."""
    args = parse_args()
    if args.bone_count != SUPPORTED_BONE_COUNT:
        print(
            f"[auto_rig] 경고: 현재는 {SUPPORTED_BONE_COUNT}개 본만 지원합니다. "
            f"요청값 {args.bone_count}는 무시됩니다."
        )

    input_path = os.path.abspath(args.input)
    output_path = os.path.abspath(args.output)

    print(f"[auto_rig] 입력 경로: {input_path}")
    print(f"[auto_rig] 출력 경로: {output_path}")

    clear_scene()
    meshes = import_glb(input_path)
    normalize_meshes(meshes)
    armature_obj = create_armature(meshes)
    bind_weights(armature_obj, meshes)
    verify_rig(armature_obj, meshes)

    output_dir = os.path.dirname(output_path)
    if output_dir:
        os.makedirs(output_dir, exist_ok=True)
    export_glb(output_path)

    print("[auto_rig] 작업이 완료되었습니다.")


if __name__ == "__main__":
    main()
