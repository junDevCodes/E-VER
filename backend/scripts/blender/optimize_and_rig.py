# pyright: reportMissingImports=false

"""Blender 헤드리스 데시메이션 및 자동 리깅 스크립트."""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import logging
import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector

LOGGER = logging.getLogger("optimize_and_rig")
MINIMUM_REQUIRED_BONES = 11
DEFAULT_TARGET_FACES = 3000
QUADRIFLOW_PRE_DECIMATE_THRESHOLD = 10000
NON_DEFORM_BONE_NAMES = ("Root",)
ACTIVE_CATEGORY = "dress"

# 카테고리별 본 프로파일 — 의류 종류에 따라 필요한 본만 생성한다.
CATEGORY_BONE_PROFILES: dict[str, tuple[str, ...]] = {
    "top": (
        "Hips", "Spine", "Chest", "Neck", "Head",
        "LeftShoulder", "LeftUpperArm", "LeftLowerArm", "LeftHand",
        "RightShoulder", "RightUpperArm", "RightLowerArm", "RightHand",
    ),
    "bottom": (
        "Hips", "Spine",
        "LeftUpperLeg", "LeftLowerLeg", "LeftFoot",
        "RightUpperLeg", "RightLowerLeg", "RightFoot",
    ),
    "dress": (
        "Hips", "Spine", "Chest", "Neck", "Head",
        "LeftShoulder", "LeftUpperArm", "LeftLowerArm", "LeftHand",
        "RightShoulder", "RightUpperArm", "RightLowerArm", "RightHand",
        "LeftUpperLeg", "LeftLowerLeg", "LeftFoot",
        "RightUpperLeg", "RightLowerLeg", "RightFoot",
    ),
    "outer": (
        "Hips", "Spine", "Chest", "Neck", "Head",
        "LeftShoulder", "LeftUpperArm", "LeftLowerArm", "LeftHand",
        "RightShoulder", "RightUpperArm", "RightLowerArm", "RightHand",
        "LeftUpperLeg", "RightUpperLeg",
    ),
    "accessory": ("Hips",),
}

# 카테고리별 최소 본 수 — verify_rig() 검증에 사용한다.
MINIMUM_BONES_BY_CATEGORY: dict[str, int] = {
    "top": 9,
    "bottom": 6,
    "dress": 11,
    "outer": 10,
    "accessory": 1,
}

# 카테고리별 최소 품질 검증 규칙 — 본이 생성됐더라도 핵심 부위가 비어 있으면 실패시킨다.
CRITICAL_BONES_BY_CATEGORY: dict[str, tuple[str, ...]] = {
    "top": ("Hips", "Spine", "Chest", "Neck"),
    "bottom": ("Hips", "Spine", "LeftUpperLeg", "RightUpperLeg"),
    "dress": ("Hips", "Spine", "Chest", "Neck", "LeftUpperLeg", "RightUpperLeg"),
    "outer": ("Hips", "Spine", "Chest", "Neck"),
    "accessory": ("Hips",),
}
MINIMUM_DOMINANT_BONES_BY_CATEGORY: dict[str, int] = {
    "top": 4,
    "bottom": 4,
    "dress": 6,
    "outer": 4,
    "accessory": 1,
}
MAX_UNWEIGHTED_VERTEX_RATIO = 0.02
MAX_UNWEIGHTED_VERTEX_COUNT = 12

# 전체 본 목록 (기본값 = dress와 동일)
DEFORM_BONE_NAMES = CATEGORY_BONE_PROFILES["dress"]
ALL_BONE_NAMES = NON_DEFORM_BONE_NAMES + DEFORM_BONE_NAMES
DEFAULT_SLICE_COUNT = 28
EDGE_SAMPLE_RATIO = 0.12
SIDE_POINT_MIN_VERTICES = 12


@dataclass(frozen=True)
class VertexSample:
    """의류 단면 분석에 사용할 정점 샘플 정보."""

    x: float
    y: float
    z: float
    normalized_height: float


@dataclass(frozen=True)
class SliceSummary:
    """특정 높이 단면의 폭과 깊이 요약 정보."""

    normalized_height: float
    z: float
    center_x: float
    center_y: float
    left_edge_x: float
    right_edge_x: float
    width: float
    depth: float
    count: int


def configure_stdio() -> None:
    """Windows 캡처 환경에서도 UTF-8 로그가 유지되도록 설정한다."""
    for stream_name in ("stdout", "stderr"):
        stream = getattr(sys, stream_name, None)
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            reconfigure(encoding="utf-8", errors="replace")


def configure_logging() -> None:
    """표준 출력으로 한국어 로그를 남긴다."""
    configure_stdio()
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("[최적화리깅] %(message)s"))
    LOGGER.handlers.clear()
    LOGGER.addHandler(handler)
    LOGGER.setLevel(logging.INFO)
    LOGGER.propagate = False


def parse_args() -> argparse.Namespace:
    """Blender '--' 이후 전달된 인수를 파싱한다."""
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="GLB 최적화 및 자동 리깅")
    parser.add_argument("--input", required=True, help="입력 GLB 경로")
    parser.add_argument("--output", required=True, help="출력 GLB 경로")
    parser.add_argument(
        "--target-faces",
        type=int,
        default=DEFAULT_TARGET_FACES,
        help=f"목표 폴리곤 수 (기본값: {DEFAULT_TARGET_FACES})",
    )
    parser.add_argument(
        "--category",
        choices=list(CATEGORY_BONE_PROFILES.keys()),
        default="dress",
        help="의류 카테고리 (본 프로파일 결정, 기본값: dress)",
    )
    return parser.parse_args(argv)


def ensure_object_mode() -> None:
    """현재 모드를 Object 모드로 맞춘다."""
    active_object = bpy.context.active_object
    if active_object is not None and active_object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")


def clear_scene() -> None:
    """기존 씬을 비워 후속 작업 영향을 제거한다."""
    ensure_object_mode()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.ops.outliner.orphans_purge(do_recursive=True)


def import_glb(filepath: str) -> list[bpy.types.Object]:
    """GLB 파일을 임포트하고 메시 목록을 반환한다."""
    bpy.ops.import_scene.gltf(filepath=filepath)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"메시를 찾을 수 없습니다: {filepath}")

    LOGGER.info("메시 %d개를 임포트했습니다.", len(meshes))
    return meshes


def apply_mesh_transforms(meshes: list[bpy.types.Object]) -> None:
    """데시메이션과 본 배치 안정화를 위해 회전/스케일을 적용한다."""
    ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")
    for mesh_obj in meshes:
        mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def join_meshes(meshes: list[bpy.types.Object]) -> bpy.types.Object:
    """여러 메시를 하나의 메시로 병합한다."""
    ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")
    for mesh_obj in meshes:
        mesh_obj.select_set(True)

    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()

    joined_mesh = bpy.context.view_layer.objects.active
    if joined_mesh is None or joined_mesh.type != "MESH":
        raise RuntimeError("메시 병합에 실패했습니다.")

    joined_mesh.name = "OptimizedGarment"
    joined_mesh.data.name = "OptimizedGarmentMesh"
    return joined_mesh


def count_vertices(mesh_obj: bpy.types.Object) -> int:
    """메시 정점 수를 반환한다."""
    return len(mesh_obj.data.vertices)


def count_polygons(mesh_obj: bpy.types.Object) -> int:
    """메시 폴리곤 수를 반환한다."""
    return len(mesh_obj.data.polygons)


def get_mesh_bounds(mesh_obj: bpy.types.Object) -> tuple[Vector, Vector]:
    """월드 좌표 기준 바운딩 박스를 계산한다."""
    min_co = Vector((float("inf"), float("inf"), float("inf")))
    max_co = Vector((float("-inf"), float("-inf"), float("-inf")))

    for corner in mesh_obj.bound_box:
        world_co = mesh_obj.matrix_world @ Vector(corner)
        min_co.x = min(min_co.x, world_co.x)
        min_co.y = min(min_co.y, world_co.y)
        min_co.z = min(min_co.z, world_co.z)
        max_co.x = max(max_co.x, world_co.x)
        max_co.y = max(max_co.y, world_co.y)
        max_co.z = max(max_co.z, world_co.z)

    return min_co, max_co


def clamp(value: float, minimum: float, maximum: float) -> float:
    """값을 지정한 구간으로 제한한다."""
    return max(minimum, min(maximum, value))


def quantile(sorted_values: list[float], ratio: float) -> float:
    """정렬된 값 목록에서 지정한 분위수를 계산한다."""
    if not sorted_values:
        return 0.0

    safe_ratio = clamp(ratio, 0.0, 1.0)
    index = (len(sorted_values) - 1) * safe_ratio
    lower_index = int(index)
    upper_index = min(lower_index + 1, len(sorted_values) - 1)
    if lower_index == upper_index:
        return sorted_values[lower_index]

    blend = index - lower_index
    return (sorted_values[lower_index] * (1.0 - blend)) + (
        sorted_values[upper_index] * blend
    )


def mean(values: list[float]) -> float:
    """숫자 목록의 평균을 계산한다."""
    if not values:
        return 0.0

    return sum(values) / len(values)


def mean_edge(sorted_values: list[float], side: str) -> float:
    """단면 양끝 가장자리 좌표를 평균으로 요약한다."""
    if not sorted_values:
        return 0.0

    count = max(1, int(len(sorted_values) * EDGE_SAMPLE_RATIO))
    sample = (
        sorted_values[:count]
        if side == "min"
        else sorted_values[len(sorted_values) - count :]
    )
    return mean(sample)


def collect_vertex_samples(
    mesh_obj: bpy.types.Object,
    min_z: float,
    height: float,
) -> list[VertexSample]:
    """월드 좌표 기준 정점 샘플과 정규화된 높이를 수집한다."""
    safe_height = max(height, 0.0001)
    samples: list[VertexSample] = []

    for vertex in mesh_obj.data.vertices:
        world_co = mesh_obj.matrix_world @ vertex.co
        samples.append(
            VertexSample(
                x=world_co.x,
                y=world_co.y,
                z=world_co.z,
                normalized_height=clamp((world_co.z - min_z) / safe_height, 0.0, 1.0),
            )
        )

    return samples


def build_slice_summaries(
    samples: list[VertexSample],
    min_z: float,
    height: float,
    slice_count: int = DEFAULT_SLICE_COUNT,
) -> list[SliceSummary]:
    """높이별 단면 폭과 깊이를 요약한다."""
    buckets = [
        {"xs": [], "ys": [], "z_total": 0.0}
        for _ in range(slice_count)
    ]

    for sample in samples:
        raw_index = round(sample.normalized_height * (slice_count - 1))
        bucket = buckets[int(clamp(raw_index, 0, slice_count - 1))]
        bucket["xs"].append(sample.x)
        bucket["ys"].append(sample.y)
        bucket["z_total"] += sample.z

    summaries: list[SliceSummary] = []
    safe_height = max(height, 0.0001)

    for bucket in buckets:
        if not bucket["xs"]:
            continue

        xs = sorted(bucket["xs"])
        ys = sorted(bucket["ys"])
        z_value = bucket["z_total"] / len(bucket["xs"])
        left_edge_x = mean_edge(xs, "min")
        right_edge_x = mean_edge(xs, "max")

        summaries.append(
            SliceSummary(
                normalized_height=clamp((z_value - min_z) / safe_height, 0.0, 1.0),
                z=z_value,
                center_x=quantile(xs, 0.5),
                center_y=quantile(ys, 0.5),
                left_edge_x=left_edge_x,
                right_edge_x=right_edge_x,
                width=right_edge_x - left_edge_x,
                depth=quantile(ys, 0.9) - quantile(ys, 0.1),
                count=len(xs),
            )
        )

    return summaries


def pick_closest_slice(
    slices: list[SliceSummary],
    target_height: float,
    min_height: float,
    max_height: float,
) -> SliceSummary | None:
    """지정한 높이 구간에서 목표 높이에 가장 가까운 단면을 고른다."""
    candidates = [
        slice_summary
        for slice_summary in slices
        if min_height <= slice_summary.normalized_height <= max_height
    ]
    if not candidates:
        return slices[0] if slices else None

    def sort_key(slice_summary: SliceSummary) -> tuple[float, int]:
        return (
            abs(slice_summary.normalized_height - target_height),
            -slice_summary.count,
        )

    return min(candidates, key=sort_key)


def pick_widest_slice(
    slices: list[SliceSummary],
    min_height: float,
    max_height: float,
) -> SliceSummary | None:
    """지정한 높이 구간에서 가장 넓은 단면을 고른다."""
    candidates = [
        slice_summary
        for slice_summary in slices
        if min_height <= slice_summary.normalized_height <= max_height
    ]
    if not candidates:
        return slices[0] if slices else None

    return max(candidates, key=lambda slice_summary: slice_summary.width)


def compute_torso_half_width(
    slices: list[SliceSummary],
    fallback_half_width: float,
) -> float:
    """어깨 폭보다 안정적인 몸통 기준 반폭을 계산한다."""
    candidates = sorted(
        (
            slice_summary.width * 0.5
            for slice_summary in slices
            if 0.46 <= slice_summary.normalized_height <= 0.74
        )
    )
    if not candidates:
        return fallback_half_width

    return clamp(quantile(candidates, 0.35), fallback_half_width * 0.45, fallback_half_width)


def compute_centroid(samples: list[VertexSample]) -> Vector | None:
    """샘플 목록의 중심 좌표를 계산한다."""
    if not samples:
        return None

    centroid = Vector((0.0, 0.0, 0.0))
    for sample in samples:
        centroid.x += sample.x
        centroid.y += sample.y
        centroid.z += sample.z

    return centroid / len(samples)


def collect_side_samples(
    samples: list[VertexSample],
    side: str,
    center_x: float,
    min_height: float,
    max_height: float,
    minimum_lateral_distance: float,
) -> list[VertexSample]:
    """좌우와 높이 구간 조건을 만족하는 정점 샘플을 수집한다."""
    side_sign = 1.0 if side == "Left" else -1.0
    return [
        sample
        for sample in samples
        if min_height <= sample.normalized_height <= max_height
        and (sample.x - center_x) * side_sign > minimum_lateral_distance
    ]


def estimate_side_point(
    samples: list[VertexSample],
    side: str,
    center_x: float,
    torso_half_width: float,
    min_height: float,
    max_height: float,
    fallback_point: Vector,
) -> Vector:
    """지정한 높이 구간에서 소매나 하단 측면 중심점을 추정한다."""
    side_samples = collect_side_samples(
        samples,
        side,
        center_x,
        min_height,
        max_height,
        torso_half_width * 1.02,
    )
    centroid = compute_centroid(side_samples)
    if centroid is None or len(side_samples) < SIDE_POINT_MIN_VERTICES:
        return fallback_point.copy()

    return centroid


def enforce_outward_order(
    side: str,
    shoulder: Vector,
    upper_arm: Vector,
    lower_arm: Vector,
    hand: Vector,
    minimum_step: float,
) -> None:
    """팔 관절이 몸통 바깥 방향으로 순서대로 배치되도록 보정한다."""
    if side == "Left":
        upper_arm.x = max(upper_arm.x, shoulder.x + minimum_step)
        lower_arm.x = max(lower_arm.x, upper_arm.x + minimum_step)
        hand.x = max(hand.x, lower_arm.x + minimum_step)
        return

    upper_arm.x = min(upper_arm.x, shoulder.x - minimum_step)
    lower_arm.x = min(lower_arm.x, upper_arm.x - minimum_step)
    hand.x = min(hand.x, lower_arm.x - minimum_step)


def build_arm_joint_chain(
    samples: list[VertexSample],
    side: str,
    center_x: float,
    center_y: float,
    torso_half_width: float,
    size: Vector,
    shoulder_slice: SliceSummary,
) -> dict[str, Vector]:
    """실제 소매 형상에 맞춰 어깨와 팔 관절 위치를 계산한다."""
    sign = 1.0 if side == "Left" else -1.0
    shoulder = Vector(
        (
            center_x + sign * torso_half_width * 0.94,
            center_y,
            shoulder_slice.z,
        )
    )
    shoulder_height = shoulder_slice.normalized_height
    fallback_upper_arm = Vector(
        (
            center_x + sign * max(torso_half_width * 1.28, size.x * 0.26),
            center_y,
            shoulder.z - size.z * 0.04,
        )
    )
    fallback_lower_arm = Vector(
        (
            center_x + sign * max(torso_half_width * 1.56, size.x * 0.38),
            center_y,
            shoulder.z - size.z * 0.12,
        )
    )
    fallback_hand = Vector(
        (
            center_x + sign * max(torso_half_width * 1.82, size.x * 0.48),
            center_y,
            shoulder.z - size.z * 0.18,
        )
    )

    upper_arm = estimate_side_point(
        samples,
        side,
        center_x,
        torso_half_width,
        clamp(shoulder_height - 0.04, 0.0, 1.0),
        clamp(shoulder_height + 0.04, 0.0, 1.0),
        fallback_upper_arm,
    )
    lower_arm = estimate_side_point(
        samples,
        side,
        center_x,
        torso_half_width,
        clamp(shoulder_height - 0.22, 0.0, 1.0),
        clamp(shoulder_height - 0.06, 0.0, 1.0),
        fallback_lower_arm,
    )
    hand = estimate_side_point(
        samples,
        side,
        center_x,
        torso_half_width,
        clamp(shoulder_height - 0.34, 0.0, 1.0),
        clamp(shoulder_height - 0.14, 0.0, 1.0),
        fallback_hand,
    )

    enforce_outward_order(side, shoulder, upper_arm, lower_arm, hand, size.x * 0.04)

    upper_arm.z = min(upper_arm.z, shoulder.z - size.z * 0.02)
    lower_arm.z = min(lower_arm.z, upper_arm.z - size.z * 0.03)
    hand.z = min(hand.z, lower_arm.z - size.z * 0.02)

    return {
        "Shoulder": shoulder,
        "UpperArm": upper_arm,
        "LowerArm": lower_arm,
        "Hand": hand,
    }


def build_leg_joint_chain(
    samples: list[VertexSample],
    side: str,
    center_x: float,
    center_y: float,
    hips: Vector,
    size: Vector,
) -> dict[str, Vector]:
    """하단 메쉬 분포를 기준으로 다리 관절 위치를 계산한다."""
    sign = 1.0 if side == "Left" else -1.0
    base_x = center_x + sign * max(size.x * 0.12, abs(hips.x - center_x) * 0.48)
    fallback_upper_leg = Vector((base_x, center_y, hips.z - size.z * 0.22))
    fallback_lower_leg = Vector((base_x, center_y, hips.z - size.z * 0.42))
    fallback_foot = Vector((base_x, center_y - size.y * 0.18, hips.z - size.z * 0.52))

    upper_leg = estimate_side_point(
        samples,
        side,
        center_x,
        size.x * 0.08,
        0.16,
        0.38,
        fallback_upper_leg,
    )
    lower_leg = estimate_side_point(
        samples,
        side,
        center_x,
        size.x * 0.06,
        0.04,
        0.20,
        fallback_lower_leg,
    )
    foot = estimate_side_point(
        samples,
        side,
        center_x,
        size.x * 0.04,
        0.0,
        0.08,
        fallback_foot,
    )

    upper_leg.z = min(upper_leg.z, hips.z - size.z * 0.04)
    lower_leg.z = min(lower_leg.z, upper_leg.z - size.z * 0.06)
    foot.z = min(foot.z, lower_leg.z - size.z * 0.03)

    if side == "Left":
        upper_leg.x = max(upper_leg.x, center_x + size.x * 0.04)
        lower_leg.x = max(lower_leg.x, center_x + size.x * 0.04)
        foot.x = max(foot.x, center_x + size.x * 0.04)
    else:
        upper_leg.x = min(upper_leg.x, center_x - size.x * 0.04)
        lower_leg.x = min(lower_leg.x, center_x - size.x * 0.04)
        foot.x = min(foot.x, center_x - size.x * 0.04)

    return {
        "UpperLeg": upper_leg,
        "LowerLeg": lower_leg,
        "Foot": foot,
    }


def extend_bone_tail(head: Vector, parent: Vector, length: float) -> Vector:
    """말단 본의 tail을 부모 방향을 이어서 생성한다."""
    direction = head - parent
    if direction.length <= 1e-6:
        return head + Vector((0.0, 0.0, length))

    return head + direction.normalized() * length


def build_mesh_landmarks(mesh_obj: bpy.types.Object) -> dict[str, Vector]:
    """의류 메쉬 단면을 분석해 본 관절 좌표를 추정한다."""
    min_co, max_co = get_mesh_bounds(mesh_obj)
    center = (min_co + max_co) / 2
    size = max_co - min_co
    height = max(size.z, 0.0001)
    samples = collect_vertex_samples(mesh_obj, min_co.z, height)
    slices = build_slice_summaries(samples, min_co.z, height)

    shoulder_slice = pick_widest_slice(slices, 0.60, 0.88) or pick_closest_slice(
        slices, 0.74, 0.50, 0.90
    )
    chest_slice = pick_closest_slice(slices, 0.66, 0.52, 0.78) or shoulder_slice
    hip_slice = pick_closest_slice(slices, 0.42, 0.28, 0.56) or chest_slice
    neck_slice = pick_closest_slice(
        slices,
        min((shoulder_slice.normalized_height if shoulder_slice else 0.74) + 0.12, 0.92),
        0.76,
        0.98,
    ) or shoulder_slice
    hem_slice = pick_closest_slice(slices, 0.06, 0.0, 0.16) or hip_slice

    if not shoulder_slice or not chest_slice or not hip_slice or not neck_slice or not hem_slice:
        raise RuntimeError("의류 형상에서 본 포인트를 추정할 수 없습니다.")

    torso_half_width = compute_torso_half_width(
        slices,
        max(chest_slice.width * 0.5, size.x * 0.16),
    )
    hips = Vector((hip_slice.center_x, hip_slice.center_y, hip_slice.z))
    spine = Vector(
        (
            (hip_slice.center_x * 0.55) + (chest_slice.center_x * 0.45),
            (hip_slice.center_y * 0.45) + (chest_slice.center_y * 0.55),
            (hip_slice.z * 0.45) + (chest_slice.z * 0.55),
        )
    )
    chest = Vector((chest_slice.center_x, chest_slice.center_y, chest_slice.z))
    neck = Vector((neck_slice.center_x, neck_slice.center_y, neck_slice.z))
    head = Vector((center.x, neck_slice.center_y, max_co.z))

    left_arm = build_arm_joint_chain(
        samples,
        "Left",
        chest.x,
        chest.y,
        torso_half_width,
        size,
        shoulder_slice,
    )
    right_arm = build_arm_joint_chain(
        samples,
        "Right",
        chest.x,
        chest.y,
        torso_half_width,
        size,
        shoulder_slice,
    )
    left_leg = build_leg_joint_chain(samples, "Left", hips.x, hem_slice.center_y, hips, size)
    right_leg = build_leg_joint_chain(samples, "Right", hips.x, hem_slice.center_y, hips, size)

    # 전체 랜드마크를 반환한다 — create_armature()가 ALL_BONE_NAMES 루프로
    # 카테고리에 필요한 본만 선택적으로 생성하므로, 여기서는 필터링하지 않는다.
    # (bone_specs 딕셔너리 리터럴이 모든 본의 좌표를 참조하기 때문)
    return {
        "Root": Vector((center.x, center.y, min_co.z)),
        "Hips": hips,
        "Spine": spine,
        "Chest": chest,
        "Neck": neck,
        "Head": head,
        "LeftShoulder": left_arm["Shoulder"],
        "LeftUpperArm": left_arm["UpperArm"],
        "LeftLowerArm": left_arm["LowerArm"],
        "LeftHand": left_arm["Hand"],
        "RightShoulder": right_arm["Shoulder"],
        "RightUpperArm": right_arm["UpperArm"],
        "RightLowerArm": right_arm["LowerArm"],
        "RightHand": right_arm["Hand"],
        "LeftUpperLeg": left_leg["UpperLeg"],
        "LeftLowerLeg": left_leg["LowerLeg"],
        "LeftFoot": left_leg["Foot"],
        "RightUpperLeg": right_leg["UpperLeg"],
        "RightLowerLeg": right_leg["LowerLeg"],
        "RightFoot": right_leg["Foot"],
    }


def apply_decimate(mesh_obj: bpy.types.Object, target_faces: int) -> tuple[int, int]:
    """Decimate 모디파이어를 적용해 목표 폴리곤 수에 맞춘다."""
    current_faces = max(count_polygons(mesh_obj), 1)
    if target_faces <= 0:
        raise RuntimeError("목표 폴리곤 수는 1 이상이어야 합니다.")

    if current_faces <= target_faces:
        LOGGER.info(
            "현재 폴리곤 수가 이미 목표 이하입니다. 현재=%d, 목표=%d",
            current_faces,
            target_faces,
        )
        return current_faces, current_faces

    actual_faces = current_faces
    for attempt in range(3):
        if actual_faces <= target_faces:
            break

        ratio = clamp(target_faces / actual_faces, 0.01, 1.0)
        modifier = mesh_obj.modifiers.new(
            name=f"GarmentDecimate{attempt + 1}",
            type="DECIMATE",
        )
        modifier.decimate_type = "COLLAPSE"
        modifier.ratio = ratio
        modifier.use_collapse_triangulate = True

        bpy.context.view_layer.objects.active = mesh_obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        next_faces = count_polygons(mesh_obj)
        LOGGER.info(
            "데시메이션 패스 %d를 적용했습니다. 입력=%d, 목표=%d, 비율=%.4f, 결과=%d",
            attempt + 1,
            actual_faces,
            target_faces,
            ratio,
            next_faces,
        )

        if next_faces >= actual_faces:
            actual_faces = next_faces
            break

        actual_faces = next_faces

    if actual_faces > target_faces:
        LOGGER.warning(
            "데시메이션 후에도 목표 폴리곤 수를 맞추지 못했습니다. 목표=%d, 실제=%d",
            target_faces,
            actual_faces,
        )

    return current_faces, actual_faces


def _try_quadriflow_remesh(
    mesh_obj: bpy.types.Object,
    target_faces: int,
) -> int | None:
    """QuadriFlow 리메쉬를 시도한다.

    QuadriFlow는 균일한 쿼드 토폴로지를 생성하여 천 물리 시뮬레이션에
    적합한 로우폴리 메쉬를 만든다. Blender 2.83+ 내장 오픈소스이다.
    실패 시 None을 반환한다.
    """
    try:
        ensure_object_mode()
        bpy.context.view_layer.objects.active = mesh_obj
        bpy.ops.object.select_all(action="DESELECT")
        mesh_obj.select_set(True)

        # 메쉬 정리 — 중복 정점/비정상 법선은 QuadriFlow 실패 원인이 된다
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0001)
        bpy.ops.mesh.normals_make_consistent(inside=False)
        bpy.ops.object.mode_set(mode="OBJECT")

        # QuadriFlow는 쿼드를 생성하므로, 삼각화 후 면 수가 약 2배가 된다
        quad_target = max(target_faces // 2, 100)

        LOGGER.info("QuadriFlow 리메쉬 실행: 쿼드 목표=%d", quad_target)
        bpy.ops.object.quadriflow_remesh(
            use_mesh_symmetry=False,
            use_preserve_sharp=True,
            use_preserve_boundary=True,
            mode="FACES",
            target_faces=quad_target,
            seed=0,
        )

        # 삼각화 — GLB 포맷은 삼각형 메쉬만 지원한다
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.quads_convert_to_tris(
            quad_method="BEAUTY",
            ngon_method="BEAUTY",
        )
        # UV 재투영 — QuadriFlow는 기존 UV를 파괴한다
        bpy.ops.uv.smart_project(angle_limit=1.1519, island_margin=0.02)
        bpy.ops.object.mode_set(mode="OBJECT")

        actual_faces = count_polygons(mesh_obj)
        if actual_faces < 3:
            return None

        # 삼각화 후 목표 대비 20% 초과 시 추가 Decimate 보정
        if actual_faces > target_faces * 1.2:
            LOGGER.info(
                "삼각화 후 초과 보정: %d -> %d", actual_faces, target_faces
            )
            apply_decimate(mesh_obj, target_faces)
            actual_faces = count_polygons(mesh_obj)

        return actual_faces

    except Exception as error:
        LOGGER.warning("QuadriFlow 리메쉬 예외 발생: %s", error)
        ensure_object_mode()
        return None


def apply_remesh(
    mesh_obj: bpy.types.Object,
    target_faces: int,
) -> tuple[int, int]:
    """로우폴리 리메쉬를 적용한다.

    QuadriFlow 리메쉬로 균일한 토폴로지를 생성하고,
    실패 시 기존 Decimate(QEM edge collapse)로 폴백한다.
    고폴리곤 입력은 QuadriFlow 성능을 위해 선행 축소한다.
    """
    original_faces = max(count_polygons(mesh_obj), 1)

    if original_faces <= target_faces:
        LOGGER.info(
            "폴리곤 수가 이미 목표 이하입니다. 현재=%d, 목표=%d",
            original_faces,
            target_faces,
        )
        return original_faces, original_faces

    LOGGER.info(
        "로우폴리 리메쉬 시작: 원본=%d, 목표=%d", original_faces, target_faces
    )

    # 고폴리곤 메쉬는 QuadriFlow 속도를 위해 선행 Decimate 적용
    if original_faces > QUADRIFLOW_PRE_DECIMATE_THRESHOLD:
        LOGGER.info(
            "QuadriFlow 선행 축소: %d -> %d",
            original_faces,
            QUADRIFLOW_PRE_DECIMATE_THRESHOLD,
        )
        apply_decimate(mesh_obj, QUADRIFLOW_PRE_DECIMATE_THRESHOLD)

    # QuadriFlow 리메쉬 시도
    quadriflow_result = _try_quadriflow_remesh(mesh_obj, target_faces)
    if quadriflow_result is not None:
        LOGGER.info(
            "QuadriFlow 리메쉬 완료: 원본=%d, 결과=%d",
            original_faces,
            quadriflow_result,
        )
        return original_faces, quadriflow_result

    # QuadriFlow 실패 — Decimate 폴백
    LOGGER.warning("QuadriFlow 실패, Decimate 폴백 사용")
    current_faces = count_polygons(mesh_obj)
    if current_faces > target_faces:
        apply_decimate(mesh_obj, target_faces)

    actual_faces = count_polygons(mesh_obj)
    LOGGER.info(
        "Decimate 폴백 완료: 원본=%d, 결과=%d", original_faces, actual_faces
    )
    return original_faces, actual_faces


def _bone_position(
    center: Vector,
    x_offset: float,
    y_offset: float,
    z_value: float,
) -> tuple[float, float, float]:
    """중심 좌표 기준 본 위치를 계산한다."""
    return (center.x + x_offset, center.y + y_offset, z_value)


def create_armature(mesh_obj: bpy.types.Object) -> bpy.types.Object:
    """바운딩 박스 비율로 VRM 호환 계층 본을 생성한다."""
    min_co, max_co = get_mesh_bounds(mesh_obj)
    center = (min_co + max_co) / 2
    size = max_co - min_co
    landmarks = build_mesh_landmarks(mesh_obj)

    bpy.ops.object.armature_add(
        enter_editmode=True,
        location=(center.x, center.y, min_co.z),
    )
    armature_obj = bpy.context.active_object
    if armature_obj is None:
        raise RuntimeError("Armature 생성에 실패했습니다.")

    armature_obj.name = "GarmentArmature"
    armature = armature_obj.data
    armature.name = "GarmentArmature"

    bpy.ops.armature.select_all(action="SELECT")
    bpy.ops.armature.delete()

    head_tail_length = max(size.z * 0.06, 0.02)
    hand_tail_length = max(size.x * 0.08, size.z * 0.04, 0.02)
    foot_tail_length = max(size.y * 0.18, size.z * 0.04, 0.02)

    bone_specs = {
        "Root": {
            "head": landmarks["Root"],
            "tail": landmarks["Hips"],
            "parent": None,
        },
        "Hips": {
            "head": landmarks["Hips"],
            "tail": landmarks["Spine"],
            "parent": "Root",
        },
        "Spine": {
            "head": landmarks["Spine"],
            "tail": landmarks["Chest"],
            "parent": "Hips",
        },
        "Chest": {
            "head": landmarks["Chest"],
            "tail": landmarks["Neck"],
            "parent": "Spine",
        },
        "Neck": {
            "head": landmarks["Neck"],
            "tail": landmarks["Head"],
            "parent": "Chest",
        },
        "Head": {
            "head": landmarks["Head"],
            "tail": extend_bone_tail(landmarks["Head"], landmarks["Neck"], head_tail_length),
            "parent": "Neck",
        },
        "LeftShoulder": {
            "head": landmarks["Chest"],
            "tail": landmarks["LeftShoulder"],
            "parent": "Chest",
        },
        "LeftUpperArm": {
            "head": landmarks["LeftShoulder"],
            "tail": landmarks["LeftUpperArm"],
            "parent": "LeftShoulder",
        },
        "LeftLowerArm": {
            "head": landmarks["LeftUpperArm"],
            "tail": landmarks["LeftLowerArm"],
            "parent": "LeftUpperArm",
        },
        "LeftHand": {
            "head": landmarks["LeftLowerArm"],
            "tail": extend_bone_tail(landmarks["LeftHand"], landmarks["LeftLowerArm"], hand_tail_length),
            "parent": "LeftLowerArm",
        },
        "RightShoulder": {
            "head": landmarks["Chest"],
            "tail": landmarks["RightShoulder"],
            "parent": "Chest",
        },
        "RightUpperArm": {
            "head": landmarks["RightShoulder"],
            "tail": landmarks["RightUpperArm"],
            "parent": "RightShoulder",
        },
        "RightLowerArm": {
            "head": landmarks["RightUpperArm"],
            "tail": landmarks["RightLowerArm"],
            "parent": "RightUpperArm",
        },
        "RightHand": {
            "head": landmarks["RightLowerArm"],
            "tail": extend_bone_tail(landmarks["RightHand"], landmarks["RightLowerArm"], hand_tail_length),
            "parent": "RightLowerArm",
        },
        "LeftUpperLeg": {
            "head": landmarks["Hips"],
            "tail": landmarks["LeftUpperLeg"],
            "parent": "Hips",
        },
        "LeftLowerLeg": {
            "head": landmarks["LeftUpperLeg"],
            "tail": landmarks["LeftLowerLeg"],
            "parent": "LeftUpperLeg",
        },
        "LeftFoot": {
            "head": landmarks["LeftLowerLeg"],
            "tail": extend_bone_tail(landmarks["LeftFoot"], landmarks["LeftLowerLeg"], foot_tail_length),
            "parent": "LeftLowerLeg",
        },
        "RightUpperLeg": {
            "head": landmarks["Hips"],
            "tail": landmarks["RightUpperLeg"],
            "parent": "Hips",
        },
        "RightLowerLeg": {
            "head": landmarks["RightUpperLeg"],
            "tail": landmarks["RightLowerLeg"],
            "parent": "RightUpperLeg",
        },
        "RightFoot": {
            "head": landmarks["RightLowerLeg"],
            "tail": extend_bone_tail(landmarks["RightFoot"], landmarks["RightLowerLeg"], foot_tail_length),
            "parent": "RightLowerLeg",
        },
    }

    bones: dict[str, bpy.types.EditBone] = {}
    for name in ALL_BONE_NAMES:
        spec = bone_specs[name]
        bone = armature.edit_bones.new(name)
        bone.head = spec["head"]
        bone.tail = spec["tail"]
        bone.use_deform = name not in NON_DEFORM_BONE_NAMES
        bones[name] = bone

    for name in ALL_BONE_NAMES:
        parent_name = bone_specs[name]["parent"]
        if parent_name:
            bones[name].parent = bones[parent_name]
            bones[name].use_connect = False

    bpy.ops.object.mode_set(mode="OBJECT")
    LOGGER.info("Armature를 생성했습니다. 본 수=%d", len(armature_obj.data.bones))
    return armature_obj


def clear_weight_data(mesh_obj: bpy.types.Object) -> None:
    """기존 vertex group과 Armature modifier를 제거한다."""
    ensure_object_mode()
    bpy.context.view_layer.objects.active = mesh_obj
    for modifier in list(mesh_obj.modifiers):
        if modifier.type == "ARMATURE":
            mesh_obj.modifiers.remove(modifier)

    for vertex_group in list(mesh_obj.vertex_groups):
        mesh_obj.vertex_groups.remove(vertex_group)


def normalize_weight_map(weight_map: dict[str, float]) -> dict[str, float]:
    """상위 4개 가중치만 유지하고 합계를 1로 정규화한다."""
    filtered_items = [(name, value) for name, value in weight_map.items() if value > 0]
    if not filtered_items:
        return {"Hips": 1.0}

    filtered_items.sort(key=lambda item: item[1], reverse=True)
    top_items = filtered_items[:4]
    total = sum(value for _, value in top_items)
    if total <= 0:
        return {"Hips": 1.0}

    return {name: value / total for name, value in top_items}


def blend_weight_maps(
    base_map: dict[str, float],
    overlay_map: dict[str, float],
    overlay_ratio: float,
) -> dict[str, float]:
    """두 가중치 맵을 비율로 혼합한다."""
    safe_ratio = clamp(overlay_ratio, 0.0, 1.0)
    if safe_ratio <= 0:
        return dict(base_map)
    if safe_ratio >= 1:
        return dict(overlay_map)

    blended: dict[str, float] = {}
    for name, value in base_map.items():
        blended[name] = blended.get(name, 0.0) + value * (1.0 - safe_ratio)
    for name, value in overlay_map.items():
        blended[name] = blended.get(name, 0.0) + value * safe_ratio
    return blended


def build_body_weight_map(normalized_height: float) -> dict[str, float]:
    """simpleSkinning과 유사한 높이 기반 몸통 가중치를 계산한다."""
    if normalized_height < 0.45:
        ratio = normalized_height / 0.45
        return {"Hips": 1.0 - ratio, "Spine": ratio}
    if normalized_height < 0.65:
        ratio = (normalized_height - 0.45) / 0.20
        return {"Spine": 1.0 - ratio, "Chest": ratio}
    if normalized_height < 0.85:
        ratio = (normalized_height - 0.65) / 0.20
        return {"Chest": 1.0 - ratio, "Neck": ratio}

    ratio = clamp((normalized_height - 0.85) / 0.15, 0.0, 1.0)
    return {"Neck": 1.0 - ratio, "Head": ratio}


def build_leg_weight_map(side: str, normalized_height: float) -> dict[str, float]:
    """하체 영역 정점용 보조 가중치를 계산한다."""
    upper_leg = f"{side}UpperLeg"
    lower_leg = f"{side}LowerLeg"
    foot = f"{side}Foot"

    if normalized_height < 0.10:
        ratio = normalized_height / 0.10
        return {foot: 1.0 - ratio, lower_leg: ratio}
    if normalized_height < 0.26:
        ratio = (normalized_height - 0.10) / 0.16
        return {lower_leg: 1.0 - ratio, upper_leg: ratio}

    ratio = clamp((normalized_height - 0.26) / 0.19, 0.0, 1.0)
    return {upper_leg: 1.0 - ratio, "Hips": ratio}


def build_arm_weight_map(side: str, normalized_height: float) -> dict[str, float]:
    """팔 영역 정점용 보조 가중치를 계산한다."""
    shoulder = f"{side}Shoulder"
    upper_arm = f"{side}UpperArm"
    lower_arm = f"{side}LowerArm"
    hand = f"{side}Hand"

    if normalized_height < 0.68:
        ratio = clamp((normalized_height - 0.55) / 0.13, 0.0, 1.0)
        return {hand: 1.0 - ratio, lower_arm: ratio}
    if normalized_height < 0.80:
        ratio = (normalized_height - 0.68) / 0.12
        return {lower_arm: 1.0 - ratio, upper_arm: ratio}

    ratio = clamp((normalized_height - 0.80) / 0.20, 0.0, 1.0)
    return {upper_arm: 1.0 - ratio, shoulder: ratio}


def ensure_armature_modifier(
    mesh_obj: bpy.types.Object,
    armature_obj: bpy.types.Object,
) -> None:
    """메시에 Armature modifier를 연결한다."""
    modifier = next(
        (entry for entry in mesh_obj.modifiers if entry.type == "ARMATURE"),
        None,
    )
    if modifier is None:
        modifier = mesh_obj.modifiers.new(name="GarmentArmature", type="ARMATURE")

    modifier.object = armature_obj
    mesh_obj.parent = armature_obj


def apply_manual_weights(
    armature_obj: bpy.types.Object,
    mesh_obj: bpy.types.Object,
) -> None:
    """Automatic Weights 실패 시 높이 기반 수동 웨이트를 적용한다."""
    clear_weight_data(mesh_obj)
    ensure_armature_modifier(mesh_obj, armature_obj)

    min_co, max_co = get_mesh_bounds(mesh_obj)
    center = (min_co + max_co) / 2
    safe_height = max(max_co.z - min_co.z, 0.0001)
    safe_width = max(max_co.x - min_co.x, 0.0001)

    group_map = {
        bone_name: mesh_obj.vertex_groups.new(name=bone_name)
        for bone_name in DEFORM_BONE_NAMES
    }

    for vertex in mesh_obj.data.vertices:
        world_co = mesh_obj.matrix_world @ vertex.co
        normalized_height = clamp((world_co.z - min_co.z) / safe_height, 0.0, 1.0)
        lateral_distance = abs(world_co.x - center.x)
        side = "Left" if world_co.x >= center.x else "Right"

        weights = build_body_weight_map(normalized_height)

        if normalized_height < 0.45:
            leg_ratio = clamp(
                (lateral_distance - safe_width * 0.08) / (safe_width * 0.18),
                0.0,
                1.0,
            )
            if leg_ratio > 0:
                weights = blend_weight_maps(
                    weights,
                    build_leg_weight_map(side, normalized_height),
                    leg_ratio,
                )

        if 0.55 <= normalized_height < 1.0:
            arm_ratio = clamp(
                (lateral_distance - safe_width * 0.18) / (safe_width * 0.30),
                0.0,
                1.0,
            )
            if arm_ratio > 0:
                weights = blend_weight_maps(
                    weights,
                    build_arm_weight_map(side, normalized_height),
                    arm_ratio,
                )

        normalized_weights = normalize_weight_map(weights)
        for bone_name, weight in normalized_weights.items():
            group_map[bone_name].add([vertex.index], weight, "REPLACE")

    LOGGER.info("높이 기반 수동 웨이트를 적용했습니다.")


def mesh_has_valid_weights(mesh_obj: bpy.types.Object) -> bool:
    """메시에 유효한 웨이트가 존재하는지 확인한다."""
    if not mesh_obj.vertex_groups:
        return False

    if not any(modifier.type == "ARMATURE" for modifier in mesh_obj.modifiers):
        return False

    weighted_vertex_count = 0
    for vertex in mesh_obj.data.vertices:
        if any(group.weight > 0 for group in vertex.groups):
            weighted_vertex_count += 1

    return weighted_vertex_count > 0


def count_weighted_vertices_by_group(mesh_obj: bpy.types.Object) -> dict[str, int]:
    """vertex group별로 실제 웨이트가 할당된 정점 수를 집계한다."""
    group_index_map = {
        vertex_group.index: vertex_group.name for vertex_group in mesh_obj.vertex_groups
    }
    weighted_counts: dict[str, int] = {}

    for vertex in mesh_obj.data.vertices:
        counted_groups: set[str] = set()
        for group in vertex.groups:
            if group.weight <= 1e-4:
                continue
            group_name = group_index_map.get(group.group)
            if group_name is None or group_name in counted_groups:
                continue
            weighted_counts[group_name] = weighted_counts.get(group_name, 0) + 1
            counted_groups.add(group_name)

    return weighted_counts


def count_dominant_bones(mesh_obj: bpy.types.Object) -> dict[str, int]:
    """정점별 최상위 웨이트 본 분포를 집계한다."""
    group_index_map = {
        vertex_group.index: vertex_group.name for vertex_group in mesh_obj.vertex_groups
    }
    dominant_counts: dict[str, int] = {}

    for vertex in mesh_obj.data.vertices:
        dominant_bone_name = ""
        dominant_weight = 0.0

        for group in vertex.groups:
            if group.weight <= dominant_weight:
                continue
            group_name = group_index_map.get(group.group)
            if group_name not in DEFORM_BONE_NAMES:
                continue
            dominant_bone_name = group_name
            dominant_weight = group.weight

        if dominant_bone_name:
            dominant_counts[dominant_bone_name] = (
                dominant_counts.get(dominant_bone_name, 0) + 1
            )

    return dominant_counts


def normalize_weights(mesh_obj: bpy.types.Object) -> None:
    """Blender 내부 정규화 연산을 수행한다."""
    ensure_object_mode()
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.mode_set(mode="OBJECT")


def bind_weights(
    armature_obj: bpy.types.Object,
    mesh_obj: bpy.types.Object,
) -> str:
    """Automatic Weights를 시도하고 실패 시 수동 웨이트로 폴백한다."""
    ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    armature_obj.select_set(True)
    bpy.context.view_layer.objects.active = armature_obj

    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        normalize_weights(mesh_obj)
        if mesh_has_valid_weights(mesh_obj):
            LOGGER.info("Automatic Weights 적용에 성공했습니다.")
            return "automatic"

        raise RuntimeError("자동 웨이트 결과가 비어 있습니다.")
    except RuntimeError as error:
        LOGGER.warning("Automatic Weights 실패: %s", error)
        apply_manual_weights(armature_obj, mesh_obj)
        normalize_weights(mesh_obj)
        if not mesh_has_valid_weights(mesh_obj):
            raise RuntimeError("수동 웨이트 적용 후에도 유효한 스키닝이 없습니다.")
        return "manual"


def verify_rig(armature_obj: bpy.types.Object, mesh_obj: bpy.types.Object) -> None:
    """본 수, modifier, 웨이트 상태를 검증한다."""
    bone_count = len(armature_obj.data.bones)
    vertex_group_count = len(mesh_obj.vertex_groups)
    vertex_count = count_vertices(mesh_obj)
    unweighted_count = sum(
        1 for vertex in mesh_obj.data.vertices if len(vertex.groups) == 0
    )
    has_armature_modifier = any(
        modifier.type == "ARMATURE" for modifier in mesh_obj.modifiers
    )
    weighted_counts = count_weighted_vertices_by_group(mesh_obj)
    dominant_bone_counts = count_dominant_bones(mesh_obj)
    active_category = ACTIVE_CATEGORY if ACTIVE_CATEGORY in CATEGORY_BONE_PROFILES else "dress"
    minimum_bones = MINIMUM_BONES_BY_CATEGORY.get(active_category, MINIMUM_REQUIRED_BONES)
    minimum_dominant_bones = min(
        MINIMUM_DOMINANT_BONES_BY_CATEGORY.get(active_category, 4),
        len(DEFORM_BONE_NAMES),
    )
    critical_bones = tuple(
        bone_name
        for bone_name in CRITICAL_BONES_BY_CATEGORY.get(active_category, ("Hips",))
        if bone_name in DEFORM_BONE_NAMES
    )
    allowed_unweighted_count = min(
        MAX_UNWEIGHTED_VERTEX_COUNT,
        max(4, int(vertex_count * MAX_UNWEIGHTED_VERTEX_RATIO)),
    )

    LOGGER.info("검증 결과를 확인합니다.")
    LOGGER.info(
        "본 수=%d, vertex group=%d, 미할당 정점=%d",
        bone_count,
        vertex_group_count,
        unweighted_count,
    )
    LOGGER.info(
        "지배 본 분포=%s",
        ", ".join(
            f"{bone_name}:{count}"
            for bone_name, count in sorted(
                dominant_bone_counts.items(),
                key=lambda item: item[1],
                reverse=True,
            )
        ) or "없음",
    )

    if bone_count < minimum_bones:
        raise RuntimeError(
            "생성된 본 개수가 너무 적습니다. "
            f"최소={minimum_bones}, 실제={bone_count}"
        )

    if not has_armature_modifier:
        raise RuntimeError("메시에 Armature modifier가 없습니다.")

    if vertex_group_count == 0:
        raise RuntimeError("메시에 생성된 vertex group이 없습니다.")

    if vertex_count > 0 and unweighted_count == vertex_count:
        raise RuntimeError("모든 정점이 미할당 상태입니다.")

    if unweighted_count > allowed_unweighted_count:
        raise RuntimeError(
            "미할당 정점이 허용치를 초과했습니다. "
            f"허용={allowed_unweighted_count}, 실제={unweighted_count}"
        )

    missing_critical_bones = [
        bone_name
        for bone_name in critical_bones
        if weighted_counts.get(bone_name, 0) == 0
    ]
    if missing_critical_bones:
        raise RuntimeError(
            "핵심 본에 웨이트가 배정되지 않았습니다. "
            f"카테고리={active_category}, 누락={', '.join(missing_critical_bones)}"
        )

    if len(dominant_bone_counts) < minimum_dominant_bones:
        raise RuntimeError(
            "정점 지배 본 다양성이 부족합니다. "
            f"필요={minimum_dominant_bones}, 실제={len(dominant_bone_counts)}"
        )


def export_glb(filepath: str) -> None:
    """Draco 압축을 적용해 GLB를 내보낸다."""
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=False,
        export_animations=False,
        export_skins=True,
        export_morph=False,
        export_apply=True,
        export_yup=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    LOGGER.info("최적화된 GLB를 저장했습니다: %s", filepath)


def format_size(byte_size: int) -> str:
    """바이트 단위를 읽기 쉬운 문자열로 변환한다."""
    size = float(byte_size)
    units = ("B", "KB", "MB", "GB")
    for unit in units:
        if size < 1024 or unit == units[-1]:
            return f"{size:.2f}{unit}"
        size /= 1024
    return f"{byte_size}B"


def main() -> None:
    """최적화 및 자동 리깅 파이프라인을 실행한다."""
    global ACTIVE_CATEGORY, DEFORM_BONE_NAMES, ALL_BONE_NAMES, MINIMUM_REQUIRED_BONES

    configure_logging()
    args = parse_args()

    # 카테고리에 따라 전역 본 목록을 교체한다
    category = getattr(args, "category", "dress")
    if category in CATEGORY_BONE_PROFILES:
        ACTIVE_CATEGORY = category
        DEFORM_BONE_NAMES = CATEGORY_BONE_PROFILES[category]
        ALL_BONE_NAMES = NON_DEFORM_BONE_NAMES + DEFORM_BONE_NAMES
        MINIMUM_REQUIRED_BONES = MINIMUM_BONES_BY_CATEGORY.get(category, 11)
        LOGGER.info("카테고리=%s, 본 프로파일=%d개", category, len(DEFORM_BONE_NAMES))

    input_path = os.path.abspath(args.input)
    output_path = os.path.abspath(args.output)
    output_dir = os.path.dirname(output_path)
    if output_dir:
        os.makedirs(output_dir, exist_ok=True)

    input_size = Path(input_path).stat().st_size
    LOGGER.info("입력 경로: %s", input_path)
    LOGGER.info("출력 경로: %s", output_path)
    LOGGER.info("목표 폴리곤 수: %d", args.target_faces)

    clear_scene()
    meshes = import_glb(input_path)
    input_vertex_count = sum(count_vertices(mesh_obj) for mesh_obj in meshes)
    apply_mesh_transforms(meshes)
    mesh_obj = join_meshes(meshes)
    original_face_count, optimized_face_count = apply_remesh(
        mesh_obj, args.target_faces
    )
    armature_obj = create_armature(mesh_obj)
    weight_mode = bind_weights(armature_obj, mesh_obj)
    verify_rig(armature_obj, mesh_obj)
    export_glb(output_path)

    output_size = Path(output_path).stat().st_size
    output_vertex_count = count_vertices(mesh_obj)
    LOGGER.info("작업이 완료되었습니다.")
    LOGGER.info("정점 수: %d -> %d", input_vertex_count, output_vertex_count)
    LOGGER.info("폴리곤 수: %d -> %d", original_face_count, optimized_face_count)
    LOGGER.info("본 수: %d", len(armature_obj.data.bones))
    LOGGER.info(
        "웨이트 방식: %s", "자동" if weight_mode == "automatic" else "수동 폴백"
    )
    LOGGER.info(
        "파일 크기: %s -> %s", format_size(input_size), format_size(output_size)
    )


if __name__ == "__main__":
    main()
