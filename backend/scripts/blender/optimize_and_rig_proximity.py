# pyright: reportMissingImports=false

"""거리 기반 수동 가중치 fallback을 덧씌운 Blender 리깅 래퍼 스크립트."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import sys

import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import optimize_and_rig as base  # noqa: E402


@dataclass(frozen=True)
class BoneEnvelope:
    """정점과 본 세그먼트 거리 기반 fallback 계산에 사용할 본 영향권."""

    name: str
    head: Vector
    tail: Vector
    radius: float
    influence_distance: float


def distance_to_bone_segment(
    point: Vector,
    head: Vector,
    tail: Vector,
) -> tuple[float, float]:
    """정점과 본 세그먼트 사이 최단 거리와 세그먼트 투영 비율을 계산한다."""
    segment = tail - head
    length_squared = segment.length_squared
    if length_squared <= 1e-8:
        return (point - head).length, 0.0

    projection = base.clamp((point - head).dot(segment) / length_squared, 0.0, 1.0)
    closest_point = head + segment * projection
    return (point - closest_point).length, projection


def compute_bone_radius(
    bone_name: str,
    mesh_width: float,
    mesh_depth: float,
    mesh_height: float,
    bone_length: float,
) -> float:
    """본 역할에 따라 영향 반경을 조절한다."""
    if bone_name in {"Hips", "Spine", "Chest"}:
        return max(mesh_width * 0.22, mesh_depth * 0.55, bone_length * 0.45)
    if bone_name in {"Neck", "Head"}:
        return max(mesh_width * 0.12, mesh_depth * 0.24, mesh_height * 0.08)
    if "Shoulder" in bone_name:
        return max(mesh_width * 0.11, mesh_depth * 0.30, bone_length * 0.80)
    if "UpperArm" in bone_name:
        return max(mesh_width * 0.10, mesh_depth * 0.28, bone_length * 0.55)
    if "LowerArm" in bone_name:
        return max(mesh_width * 0.09, mesh_depth * 0.24, bone_length * 0.55)
    if "Hand" in bone_name:
        return max(mesh_width * 0.07, mesh_depth * 0.20, bone_length * 0.70)
    if "UpperLeg" in bone_name:
        return max(mesh_width * 0.10, mesh_depth * 0.24, bone_length * 0.45)
    if "LowerLeg" in bone_name:
        return max(mesh_width * 0.08, mesh_depth * 0.20, bone_length * 0.45)
    if "Foot" in bone_name:
        return max(mesh_width * 0.07, mesh_depth * 0.22, bone_length * 0.80)
    return max(mesh_width * 0.08, mesh_depth * 0.18, bone_length * 0.50)


def build_bone_envelopes(
    armature_obj: bpy.types.Object,
    mesh_obj: bpy.types.Object,
) -> tuple[list[BoneEnvelope], float]:
    """수동 스키닝에 사용할 본 영향권을 준비한다."""
    min_co, max_co = base.get_mesh_bounds(mesh_obj)
    mesh_width = max(max_co.x - min_co.x, 0.0001)
    mesh_depth = max(max_co.y - min_co.y, 0.0001)
    mesh_height = max(max_co.z - min_co.z, 0.0001)
    mesh_center_x = (min_co.x + max_co.x) * 0.5

    envelopes: list[BoneEnvelope] = []
    for bone_name in base.DEFORM_BONE_NAMES:
        bone = armature_obj.data.bones.get(bone_name)
        if bone is None:
            continue

        head = armature_obj.matrix_world @ bone.head_local
        tail = armature_obj.matrix_world @ bone.tail_local
        bone_length = max((tail - head).length, 0.0001)
        radius = compute_bone_radius(
            bone_name,
            mesh_width,
            mesh_depth,
            mesh_height,
            bone_length,
        )
        envelopes.append(
            BoneEnvelope(
                name=bone_name,
                head=head,
                tail=tail,
                radius=radius,
                influence_distance=max(radius * 2.35, bone_length * 0.90),
            )
        )

    return envelopes, mesh_center_x


def get_side_bias(bone_name: str, point_x: float, center_x: float) -> float:
    """좌우 팔/다리 본이 반대편 정점을 과하게 끌지 않도록 편향을 준다."""
    if bone_name.startswith("Left") and point_x < center_x:
        return 0.18
    if bone_name.startswith("Right") and point_x > center_x:
        return 0.18
    return 1.0


def compute_envelope_weight(
    point: Vector,
    envelope: BoneEnvelope,
    center_x: float,
) -> float:
    """본 세그먼트 거리 기반으로 가중치를 계산한다."""
    distance, projection = distance_to_bone_segment(
        point,
        envelope.head,
        envelope.tail,
    )
    if distance >= envelope.influence_distance:
        return 0.0

    normalized_distance = 1.0 - (distance / envelope.influence_distance)
    projection_boost = 0.8 + (0.2 * (1.0 - abs((projection * 2.0) - 1.0)))
    weight = normalized_distance * normalized_distance * projection_boost
    weight *= get_side_bias(envelope.name, point.x, center_x)

    if envelope.name in {"Hips", "Spine", "Chest"}:
        weight *= 1.1
    elif "Arm" in envelope.name or "Shoulder" in envelope.name:
        weight *= 1.05

    return weight


def apply_manual_weights(
    armature_obj: bpy.types.Object,
    mesh_obj: bpy.types.Object,
) -> None:
    """Automatic Weights 실패 시 본 세그먼트 거리 기반 수동 가중치를 적용한다."""
    base.clear_weight_data(mesh_obj)
    base.ensure_armature_modifier(mesh_obj, armature_obj)
    envelopes, mesh_center_x = build_bone_envelopes(armature_obj, mesh_obj)
    if not envelopes:
        raise RuntimeError("수동 스키닝에 사용할 deform bone을 찾지 못했습니다.")

    group_map = {
        bone_name: mesh_obj.vertex_groups.new(name=bone_name)
        for bone_name in base.DEFORM_BONE_NAMES
    }

    for vertex in mesh_obj.data.vertices:
        world_co = mesh_obj.matrix_world @ vertex.co
        weights: dict[str, float] = {}
        nearest_bone_name = "Hips"
        nearest_distance = float("inf")

        for envelope in envelopes:
            distance, _ = distance_to_bone_segment(
                world_co,
                envelope.head,
                envelope.tail,
            )
            if distance < nearest_distance:
                nearest_distance = distance
                nearest_bone_name = envelope.name

            weight = compute_envelope_weight(world_co, envelope, mesh_center_x)
            if weight > 0:
                weights[envelope.name] = weight

        if not weights:
            weights = {nearest_bone_name: 1.0}

        normalized_weights = base.normalize_weight_map(weights)
        for bone_name, weight in normalized_weights.items():
            group_map[bone_name].add([vertex.index], weight, "REPLACE")

    base.LOGGER.info("본 세그먼트 거리 기반 수동 가중치를 적용했습니다.")


base.apply_manual_weights = apply_manual_weights


if __name__ == "__main__":
    base.main()
