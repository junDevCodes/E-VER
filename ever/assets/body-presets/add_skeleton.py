#!/usr/bin/env python3
"""
바디 프리셋 GLB에 휴머노이드 스켈레톤을 추가하는 스크립트.

메쉬 기하학을 분석하여 20개 본(조인트)의 위치를 추정하고,
거리 기반 스키닝 가중치를 계산하여 glTF 2.0 호환 GLB로 출력한다.

사용법:
    python add_skeleton.py [--force] [--verbose]

의존성:
    pip install pygltflib numpy
"""

from __future__ import annotations

import argparse
import os
import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pygltflib
from pygltflib import (
    Accessor,
    BufferView,
    Node,
    Skin,
)

# ──────────────────────────────────────────────
# 상수 정의
# ──────────────────────────────────────────────

# glTF 컴포넌트 타입 상수
COMPONENT_FLOAT = 5126  # FLOAT
COMPONENT_UNSIGNED_BYTE = 5121  # UNSIGNED_BYTE

# 본 이름 목록 (의류 GLB와 동일한 순서)
JOINT_NAMES: list[str] = [
    "Root",
    "Hips",
    "Spine",
    "Chest",
    "Neck",
    "Head",
    "LeftShoulder",
    "LeftUpperArm",
    "LeftLowerArm",
    "LeftHand",
    "RightShoulder",
    "RightUpperArm",
    "RightLowerArm",
    "RightHand",
    "LeftUpperLeg",
    "LeftLowerLeg",
    "LeftFoot",
    "RightUpperLeg",
    "RightLowerLeg",
    "RightFoot",
]

# 부모-자식 관계 정의 (부모 본 이름 → 자식 본 이름 목록)
BONE_HIERARCHY: dict[str, list[str]] = {
    "Root": ["Hips"],
    "Hips": ["Spine", "LeftUpperLeg", "RightUpperLeg"],
    "Spine": ["Chest"],
    "Chest": ["Neck", "LeftShoulder", "RightShoulder"],
    "Neck": ["Head"],
    "Head": [],
    "LeftShoulder": ["LeftUpperArm"],
    "LeftUpperArm": ["LeftLowerArm"],
    "LeftLowerArm": ["LeftHand"],
    "LeftHand": [],
    "RightShoulder": ["RightUpperArm"],
    "RightUpperArm": ["RightLowerArm"],
    "RightLowerArm": ["RightHand"],
    "RightHand": [],
    "LeftUpperLeg": ["LeftLowerLeg"],
    "LeftLowerLeg": ["LeftFoot"],
    "LeftFoot": [],
    "RightUpperLeg": ["RightLowerLeg"],
    "RightLowerLeg": ["RightFoot"],
    "RightFoot": [],
}

# 각 본의 부모 매핑 (역참조)
BONE_PARENT: dict[str, str | None] = {}
for parent, children in BONE_HIERARCHY.items():
    if parent not in BONE_PARENT:
        BONE_PARENT[parent] = None
    for child in children:
        BONE_PARENT[child] = parent
# Root는 최상위 본
BONE_PARENT["Root"] = None

# 스키닝 가중치 계산에 사용할 최대 본 영향 수
MAX_BONE_INFLUENCES = 4

# 본별 영향 반경 배율 (기본 1.0 대비)
INFLUENCE_RADIUS_SCALE: dict[str, float] = {
    "Root": 0.5,
    "Hips": 1.6,
    "Spine": 1.5,
    "Chest": 1.5,
    "Neck": 0.8,
    "Head": 1.0,
    "LeftShoulder": 0.9,
    "LeftUpperArm": 0.8,
    "LeftLowerArm": 0.7,
    "LeftHand": 0.6,
    "RightShoulder": 0.9,
    "RightUpperArm": 0.8,
    "RightLowerArm": 0.7,
    "RightHand": 0.6,
    "LeftUpperLeg": 1.0,
    "LeftLowerLeg": 0.8,
    "LeftFoot": 0.7,
    "RightUpperLeg": 1.0,
    "RightLowerLeg": 0.8,
    "RightFoot": 0.7,
}


# ──────────────────────────────────────────────
# 데이터 구조 정의
# ──────────────────────────────────────────────


@dataclass
class BoneInfo:
    """단일 본의 위치 정보."""

    name: str
    # head(조인트 위치)와 tail(본 끝점)
    head: np.ndarray  # shape (3,)
    tail: np.ndarray  # shape (3,)
    parent: str | None = None
    children: list[str] = field(default_factory=list)


@dataclass
class MeshAnalysis:
    """메쉬 기하학 분석 결과."""

    positions: np.ndarray  # shape (N, 3)
    center_x: float
    center_z: float
    height: float
    min_y: float
    max_y: float
    # T-포즈 팔 끝까지 포함한 최대 X 반폭
    arm_extent: float
    # 몸통(Chest~Spine) 기준 어깨 조인트 반폭
    shoulder_half_width: float
    # 골반 부근의 좌우 다리 중심 X 오프셋
    leg_offset_x: float


# ──────────────────────────────────────────────
# 메쉬 분석 함수
# ──────────────────────────────────────────────


def analyze_mesh(positions: np.ndarray) -> MeshAnalysis:
    """
    정점 데이터에서 인체 해부학적 특징점을 추출한다.

    T-포즈 가정: 팔이 수평으로 벌려진 상태, Y축이 위, 발이 Y=0.
    """
    min_coords = positions.min(axis=0)
    max_coords = positions.max(axis=0)

    center_x = (min_coords[0] + max_coords[0]) / 2.0
    center_z = (min_coords[2] + max_coords[2]) / 2.0
    height = max_coords[1] - min_coords[1]

    # ── T-포즈 팔 끝까지 포함한 최대 X 반폭 (arm_extent) ──
    # 높이 40~80% 구간 (어깨~골반)의 최대 X 범위를 사용
    arm_band_lo = min_coords[1] + height * 0.40
    arm_band_hi = min_coords[1] + height * 0.80
    arm_mask = (positions[:, 1] > arm_band_lo) & (positions[:, 1] < arm_band_hi)
    arm_slice = positions[arm_mask]

    if len(arm_slice) > 10:
        arm_extent = max(
            abs(arm_slice[:, 0].min() - center_x),
            abs(arm_slice[:, 0].max() - center_x),
        )
    else:
        # 폴백: 전체 X 범위의 절반
        arm_extent = (max_coords[0] - min_coords[0]) / 2.0

    # ── 몸통(Spine~Chest 높이) 실제 너비로 어깨 반폭 추정 ──
    # 높이 56~68% 구간에서 중심 몸통 클러스터와 팔 클러스터를 분리한다.
    # T-포즈에서 이 구간은 몸통(|X|작음)과 팔(|X|큼) 두 클러스터로 분포한다.
    torso_lo = min_coords[1] + height * 0.56
    torso_hi = min_coords[1] + height * 0.68
    torso_mask = (positions[:, 1] > torso_lo) & (positions[:, 1] < torso_hi)
    torso_slice = positions[torso_mask]

    if len(torso_slice) > 10:
        # |X| 히스토그램에서 몸통-팔 사이의 저밀도 갭을 탐지한다.
        x_abs = np.abs(torso_slice[:, 0] - center_x)
        # 세밀한 히스토그램 (50구간)으로 밀도 분석
        num_bins = 50
        hist, bin_edges = np.histogram(x_abs, bins=num_bins)
        # 갭 탐지: arm_extent의 20~70% 범위에서 가장 밀도가 낮은 빈을 찾는다
        # (너무 안쪽이면 척추/중심 갭, 너무 바깥이면 팔 내부를 잡음)
        gap_lo_x = arm_extent * 0.20
        gap_hi_x = arm_extent * 0.70
        min_density = float("inf")
        gap_bin = None
        for b_idx in range(num_bins):
            bin_center = (bin_edges[b_idx] + bin_edges[b_idx + 1]) / 2.0
            if gap_lo_x <= bin_center <= gap_hi_x:
                if hist[b_idx] < min_density:
                    min_density = hist[b_idx]
                    gap_bin = b_idx

        if gap_bin is not None:
            # 갭의 왼쪽 경계 = 몸통의 최대 |X|
            torso_max_x = float(bin_edges[gap_bin])
            # 어깨 조인트는 몸통 가장자리보다 약간 바깥 (×1.05)
            shoulder_half_width = torso_max_x * 1.05
        else:
            # 갭이 없으면 (팔이 없는 메쉬) arm_extent의 30%를 폴백으로 사용
            shoulder_half_width = arm_extent * 0.30
    else:
        # 폴백: arm_extent의 30% (일반적 인체 비율)
        shoulder_half_width = arm_extent * 0.30

    # 골반 높이에서 좌우 다리 중심 X 오프셋 추정
    hip_y = min_coords[1] + height * 0.48
    hip_tol = height * 0.02
    hip_mask = (positions[:, 1] > hip_y - hip_tol) & (
        positions[:, 1] < hip_y + hip_tol
    )
    hip_slice = positions[hip_mask]

    if len(hip_slice) > 10:
        left_mask = hip_slice[:, 0] < center_x
        right_mask = hip_slice[:, 0] > center_x
        left_verts = hip_slice[left_mask]
        right_verts = hip_slice[right_mask]
        if len(left_verts) > 0 and len(right_verts) > 0:
            leg_offset_x = (
                abs(left_verts[:, 0].mean() - center_x)
                + abs(right_verts[:, 0].mean() - center_x)
            ) / 2.0
        else:
            leg_offset_x = shoulder_half_width * 0.6
    else:
        leg_offset_x = shoulder_half_width * 0.6

    return MeshAnalysis(
        positions=positions,
        center_x=center_x,
        center_z=center_z,
        height=height,
        min_y=min_coords[1],
        max_y=max_coords[1],
        arm_extent=arm_extent,
        shoulder_half_width=shoulder_half_width,
        leg_offset_x=leg_offset_x,
    )


# ──────────────────────────────────────────────
# 본 위치 계산
# ──────────────────────────────────────────────


def estimate_bone_positions(analysis: MeshAnalysis) -> dict[str, BoneInfo]:
    """
    메쉬 분석 결과를 기반으로 20개 본의 head/tail 위치를 추정한다.

    glTF 좌표계: Y-up, 오른손 좌표계
    인체 비율 기반으로 각 관절 위치를 결정한다.
    """
    cx = analysis.center_x
    cz = analysis.center_z
    h = analysis.height
    y0 = analysis.min_y  # 발바닥 Y 좌표

    # 핵심 높이 비율 (인체 표준 비율)
    root_y = y0
    hips_y = y0 + h * 0.48
    spine_y = y0 + h * 0.56
    chest_y = y0 + h * 0.66
    neck_y = y0 + h * 0.82
    head_top_y = y0 + h * 0.94
    shoulder_y = y0 + h * 0.78

    # 어깨 조인트 X 오프셋 (몸통 기준, 팔 끝이 아님)
    shoulder_x = analysis.shoulder_half_width

    # 팔 관절 위치 (T-포즈 기준, Y는 어깨 높이와 동일)
    # 어깨 끝에서 T-포즈 손끝까지를 팔 길이로 사용
    arm_extent = analysis.arm_extent
    arm_length = arm_extent - shoulder_x
    # 상완: 어깨에서 팔 전체 길이의 45% 지점
    upper_arm_x = shoulder_x + arm_length * 0.45
    # 하완: 어깨에서 팔 전체 길이의 75% 지점
    lower_arm_x = shoulder_x + arm_length * 0.75
    # 손: T-포즈 팔 끝점
    hand_x = arm_extent
    hand_tip_x = hand_x + arm_length * 0.15

    # 다리 관절 위치
    leg_x = analysis.leg_offset_x
    knee_y = y0 + h * 0.25
    ankle_y = y0 + h * 0.04
    foot_tip_z = cz + h * 0.06  # 발끝 방향 (앞쪽)

    # 본 세그먼트 길이를 위한 오프셋
    bone_tip_offset = h * 0.02

    bones: dict[str, BoneInfo] = {}

    def make_bone(
        name: str,
        head: tuple[float, float, float],
        tail: tuple[float, float, float],
    ) -> None:
        """본 정보를 생성하고 딕셔너리에 추가한다."""
        parent = BONE_PARENT.get(name)
        children = BONE_HIERARCHY.get(name, [])
        bones[name] = BoneInfo(
            name=name,
            head=np.array(head, dtype=np.float32),
            tail=np.array(tail, dtype=np.float32),
            parent=parent,
            children=children,
        )

    # === 중앙 몸통 체인 ===
    make_bone("Root", (cx, root_y, cz), (cx, hips_y, cz))
    make_bone("Hips", (cx, hips_y, cz), (cx, spine_y, cz))
    make_bone("Spine", (cx, spine_y, cz), (cx, chest_y, cz))
    make_bone("Chest", (cx, chest_y, cz), (cx, neck_y, cz))
    make_bone("Neck", (cx, neck_y, cz), (cx, neck_y + (head_top_y - neck_y) * 0.4, cz))
    make_bone(
        "Head",
        (cx, neck_y + (head_top_y - neck_y) * 0.4, cz),
        (cx, head_top_y, cz),
    )

    # === 왼팔 체인 (X 양수 방향) ===
    # 어깨 조인트는 몸통 가장자리에 위치해야 referenceWidth 계산이 정확하다.
    make_bone(
        "LeftShoulder",
        (cx + shoulder_x, shoulder_y, cz),
        (cx + upper_arm_x, shoulder_y, cz),
    )
    make_bone(
        "LeftUpperArm",
        (cx + upper_arm_x, shoulder_y, cz),
        (cx + lower_arm_x, shoulder_y, cz),
    )
    make_bone(
        "LeftLowerArm",
        (cx + lower_arm_x, shoulder_y, cz),
        (cx + hand_x, shoulder_y, cz),
    )
    make_bone(
        "LeftHand",
        (cx + hand_x, shoulder_y, cz),
        (cx + hand_tip_x, shoulder_y, cz),
    )

    # === 오른팔 체인 (X 음수 방향) ===
    make_bone(
        "RightShoulder",
        (cx - shoulder_x, shoulder_y, cz),
        (cx - upper_arm_x, shoulder_y, cz),
    )
    make_bone(
        "RightUpperArm",
        (cx - upper_arm_x, shoulder_y, cz),
        (cx - lower_arm_x, shoulder_y, cz),
    )
    make_bone(
        "RightLowerArm",
        (cx - lower_arm_x, shoulder_y, cz),
        (cx - hand_x, shoulder_y, cz),
    )
    make_bone(
        "RightHand",
        (cx - hand_x, shoulder_y, cz),
        (cx - hand_tip_x, shoulder_y, cz),
    )

    # === 왼다리 체인 (X 양수 방향, 아래로) ===
    make_bone(
        "LeftUpperLeg",
        (cx + leg_x, hips_y, cz),
        (cx + leg_x, knee_y, cz),
    )
    make_bone(
        "LeftLowerLeg",
        (cx + leg_x, knee_y, cz),
        (cx + leg_x, ankle_y, cz),
    )
    make_bone(
        "LeftFoot",
        (cx + leg_x, ankle_y, cz),
        (cx + leg_x, root_y, foot_tip_z),
    )

    # === 오른다리 체인 (X 음수 방향, 아래로) ===
    make_bone(
        "RightUpperLeg",
        (cx - leg_x, hips_y, cz),
        (cx - leg_x, knee_y, cz),
    )
    make_bone(
        "RightLowerLeg",
        (cx - leg_x, knee_y, cz),
        (cx - leg_x, ankle_y, cz),
    )
    make_bone(
        "RightFoot",
        (cx - leg_x, ankle_y, cz),
        (cx - leg_x, root_y, foot_tip_z),
    )

    return bones


# ──────────────────────────────────────────────
# 스키닝 가중치 계산
# ──────────────────────────────────────────────


def point_to_segment_distance(
    points: np.ndarray,
    seg_start: np.ndarray,
    seg_end: np.ndarray,
) -> np.ndarray:
    """
    점에서 선분(seg_start→seg_end)까지의 최단 거리를 벡터화하여 계산한다.

    points: shape (N, 3)
    seg_start, seg_end: shape (3,)
    반환: shape (N,) 거리 배열
    """
    seg = seg_end - seg_start
    seg_len_sq = np.dot(seg, seg)

    if seg_len_sq < 1e-10:
        # 선분 길이가 0에 가까우면 점까지의 거리로 계산
        return np.linalg.norm(points - seg_start, axis=1)

    # 각 점에서 선분 시작점까지의 벡터를 선분에 투영
    t = np.dot(points - seg_start, seg) / seg_len_sq
    # t를 [0, 1] 범위로 클램핑 (선분 위의 가장 가까운 점)
    t = np.clip(t, 0.0, 1.0)

    # 선분 위의 가장 가까운 점 좌표
    closest = seg_start + t[:, np.newaxis] * seg

    return np.linalg.norm(points - closest, axis=1)


def compute_skinning_weights(
    positions: np.ndarray,
    bones: dict[str, BoneInfo],
    base_radius: float,
) -> tuple[np.ndarray, np.ndarray]:
    """
    각 정점에서 본 세그먼트까지의 거리를 기반으로 스키닝 가중치를 계산한다.

    반환:
        joints: shape (N, 4) uint8 - 각 정점의 상위 4개 본 인덱스
        weights: shape (N, 4) float32 - 정규화된 가중치
    """
    num_verts = len(positions)
    num_bones = len(JOINT_NAMES)

    # 모든 본에 대한 거리 행렬 계산 (N x num_bones)
    all_distances = np.full((num_verts, num_bones), np.inf, dtype=np.float32)

    for bone_idx, bone_name in enumerate(JOINT_NAMES):
        bone = bones[bone_name]
        distances = point_to_segment_distance(positions, bone.head, bone.tail)
        all_distances[:, bone_idx] = distances

    # 본별 영향 반경 설정
    influence_radii = np.array(
        [
            base_radius * INFLUENCE_RADIUS_SCALE.get(name, 1.0)
            for name in JOINT_NAMES
        ],
        dtype=np.float32,
    )

    # 거리 기반 가중치 계산: weight = max(0, 1 - d / r)^2
    normalized_dist = all_distances / influence_radii[np.newaxis, :]
    raw_weights = np.maximum(0.0, 1.0 - normalized_dist) ** 2

    # 각 정점에서 상위 4개 본 선택
    joints_array = np.zeros((num_verts, MAX_BONE_INFLUENCES), dtype=np.uint8)
    weights_array = np.zeros((num_verts, MAX_BONE_INFLUENCES), dtype=np.float32)

    for v in range(num_verts):
        # 가중치가 큰 순서로 인덱스 정렬
        top_indices = np.argsort(raw_weights[v])[::-1][:MAX_BONE_INFLUENCES]
        top_weights = raw_weights[v, top_indices]

        # 가중치 합이 0인 경우 (어떤 본에도 속하지 않는 정점)
        # 가장 가까운 본에 100% 가중치 할당
        weight_sum = top_weights.sum()
        if weight_sum < 1e-8:
            nearest_bone = np.argmin(all_distances[v])
            joints_array[v, 0] = nearest_bone
            weights_array[v, 0] = 1.0
        else:
            # 가중치 정규화 (합 = 1.0)
            joints_array[v] = top_indices.astype(np.uint8)
            weights_array[v] = top_weights / weight_sum

    return joints_array, weights_array


# ──────────────────────────────────────────────
# 행렬 유틸리티
# ──────────────────────────────────────────────


def translation_matrix(tx: float, ty: float, tz: float) -> np.ndarray:
    """이동 변환 4x4 행렬을 생성한다."""
    mat = np.eye(4, dtype=np.float32)
    mat[0, 3] = tx
    mat[1, 3] = ty
    mat[2, 3] = tz
    return mat


def inverse_matrix_4x4(mat: np.ndarray) -> np.ndarray:
    """4x4 행렬의 역행렬을 계산한다."""
    return np.linalg.inv(mat).astype(np.float32)


def compute_inverse_bind_matrices(
    bones: dict[str, BoneInfo],
) -> np.ndarray:
    """
    각 본의 월드 변환 행렬의 역행렬(inverseBindMatrix)을 계산한다.

    glTF 스펙: inverseBindMatrix는 메쉬 정점을 본 로컬 공간으로 변환한다.
    본의 월드 위치(head)를 이동 변환으로 사용한다.

    반환: shape (num_bones, 16) float32 - 열 우선(column-major) 순서
    """
    num_bones = len(JOINT_NAMES)
    ibm_data = np.zeros((num_bones, 16), dtype=np.float32)

    for idx, bone_name in enumerate(JOINT_NAMES):
        bone = bones[bone_name]
        # 본의 월드 변환 = 본 head 위치로의 이동
        world_mat = translation_matrix(bone.head[0], bone.head[1], bone.head[2])
        # 역바인드 행렬 = 월드 변환의 역
        inv_bind = inverse_matrix_4x4(world_mat)
        # glTF는 열 우선(column-major) 순서로 저장
        ibm_data[idx] = inv_bind.T.flatten()

    return ibm_data


# ──────────────────────────────────────────────
# GLB 빌드 함수
# ──────────────────────────────────────────────


def align_to_4(offset: int) -> int:
    """glTF 버퍼 정렬 (4바이트 경계)."""
    remainder = offset % 4
    if remainder == 0:
        return offset
    return offset + (4 - remainder)


def _strip_existing_skin(gltf: pygltflib.GLTF2, verbose: bool = False) -> None:
    """
    기존 GLB에서 스킨/조인트 노드를 제거하여 원본 메쉬 상태로 되돌린다.

    --force 재생성 시 이전 스켈레톤을 깨끗이 제거하기 위해 사용한다.
    """
    if len(gltf.skins) == 0:
        return

    skin = gltf.skins[0]
    joint_node_indices = set(skin.joints or [])

    # 스킨이 참조하는 IBM accessor/bufferView 인덱스 기록
    ibm_acc_idx = skin.inverseBindMatrices

    # 메쉬 프리미티브에서 JOINTS_0 / WEIGHTS_0 어트리뷰트 제거
    for mesh in gltf.meshes:
        for prim in mesh.primitives:
            if prim.attributes.JOINTS_0 is not None:
                prim.attributes.JOINTS_0 = None
            if prim.attributes.WEIGHTS_0 is not None:
                prim.attributes.WEIGHTS_0 = None

    # 메쉬 노드에서 skin 참조 제거
    for node in gltf.nodes:
        if node.skin is not None:
            node.skin = None

    # 아머추어 루트 노드 인덱스 탐지 (이름이 "BodyArmature"인 노드)
    armature_idx = None
    for idx, node in enumerate(gltf.nodes):
        if node.name == "BodyArmature":
            armature_idx = idx
            break

    # 씬 루트에서 아머추어 노드 참조 제거
    if armature_idx is not None and gltf.scenes:
        scene = gltf.scenes[gltf.scene or 0]
        if scene.nodes and armature_idx in scene.nodes:
            scene.nodes.remove(armature_idx)

    # 조인트 노드 + 아머추어 노드를 제거해야 하지만,
    # 노드 인덱스가 변경되면 다른 참조가 깨질 수 있으므로
    # 노드 자체는 유지하되, 스킨만 제거한다.
    # (pygltflib의 노드 삭제는 인덱스 재매핑이 복잡하므로 안전한 방법 사용)
    # 대신, 노드 목록에서 조인트 노드와 아머추어 노드를 역순으로 제거
    remove_indices = sorted(joint_node_indices, reverse=True)
    if armature_idx is not None:
        remove_indices = sorted(set(remove_indices) | {armature_idx}, reverse=True)

    # 제거할 노드 인덱스의 최솟값 (이 이상의 인덱스만 제거)
    # 기존 메쉬 노드는 이보다 작은 인덱스를 가짐
    min_remove = min(remove_indices) if remove_indices else len(gltf.nodes)

    # 다른 노드의 children에서 제거 대상 참조를 정리
    for node in gltf.nodes:
        if node.children:
            node.children = [
                c for c in node.children if c not in remove_indices
            ]
            if not node.children:
                node.children = None

    # 역순으로 노드 제거 (인덱스 유지를 위해)
    for idx in remove_indices:
        if idx < len(gltf.nodes):
            del gltf.nodes[idx]

    # 노드 제거 후, 남은 노드의 children 인덱스를 재매핑
    # min_remove 이상의 인덱스를 가진 참조를 조정
    removed_set = set(remove_indices)
    index_map: dict[int, int] = {}
    new_idx = 0
    for old_idx in range(min_remove + len(removed_set) + 10):
        if old_idx in removed_set:
            continue
        if old_idx >= min_remove:
            index_map[old_idx] = new_idx
        new_idx += 1

    for node in gltf.nodes:
        if node.children:
            node.children = [
                index_map.get(c, c) for c in node.children
            ]

    # 씬 루트 노드도 재매핑
    if gltf.scenes:
        scene = gltf.scenes[gltf.scene or 0]
        if scene.nodes:
            scene.nodes = [index_map.get(n, n) for n in scene.nodes]

    # 스킨 목록 초기화
    gltf.skins = []

    if verbose:
        print(f"[add_skeleton] 기존 스킨 제거 완료 (조인트 {len(joint_node_indices)}개 노드 제거)")


def add_skeleton_to_glb(
    input_path: str,
    output_path: str,
    verbose: bool = False,
    force: bool = False,
) -> bool:
    """
    GLB 파일에 휴머노이드 스켈레톤을 추가한다.

    1. 기존 메쉬 데이터를 읽고 보존
    2. 정점 분석으로 본 위치 추정
    3. 스키닝 가중치 계산
    4. glTF 노드/스킨/어트리뷰트 추가
    5. 새 GLB로 저장

    반환: 성공 여부
    """
    if verbose:
        print(f"[add_skeleton] 입력: {input_path}")

    # GLB 로드
    gltf = pygltflib.GLTF2().load(input_path)
    blob = bytearray(gltf.binary_blob())

    # 기존 스킨이 있으면 force가 아닌 경우 건너뛰기
    if len(gltf.skins) > 0:
        if not force:
            print(f"[add_skeleton] 이미 스킨이 존재합니다. 건너뜁니다: {input_path}")
            return False
        # force 모드: 기존 스킨 제거 후 재생성
        if verbose:
            print(f"[add_skeleton] --force: 기존 스킨을 제거하고 재생성합니다.")
        _strip_existing_skin(gltf, verbose=verbose)
        # 바이너리 블롭은 기존 메쉬 데이터까지만 유지 (스킨 데이터 이후 자르기)
        # 안전하게 기존 버퍼 크기를 사용
        blob = bytearray(gltf.binary_blob())

    # 메쉬가 없으면 건너뛰기
    if len(gltf.meshes) == 0:
        print(f"[add_skeleton] 메쉬가 없습니다. 건너뜁니다: {input_path}")
        return False

    # ── 1단계: 정점 데이터 읽기 ──
    mesh = gltf.meshes[0]
    prim = mesh.primitives[0]
    pos_acc_idx = prim.attributes.POSITION

    if pos_acc_idx is None:
        print(f"[add_skeleton] POSITION 어트리뷰트가 없습니다: {input_path}")
        return False

    pos_acc = gltf.accessors[pos_acc_idx]
    pos_bv = gltf.bufferViews[pos_acc.bufferView]
    pos_offset = pos_bv.byteOffset + (pos_acc.byteOffset or 0)
    pos_data = blob[pos_offset : pos_offset + pos_bv.byteLength]
    positions = np.frombuffer(bytes(pos_data), dtype=np.float32).reshape(-1, 3)

    num_verts = len(positions)

    if verbose:
        print(f"[add_skeleton] 정점 수: {num_verts}")
        print(f"[add_skeleton] Y 범위: {positions[:, 1].min():.4f} ~ {positions[:, 1].max():.4f}")

    # ── 2단계: 메쉬 분석 및 본 위치 추정 ──
    analysis = analyze_mesh(positions)
    bones = estimate_bone_positions(analysis)

    if verbose:
        print(f"[add_skeleton] 높이: {analysis.height:.4f}")
        print(f"[add_skeleton] T-포즈 팔 끝 반폭: {analysis.arm_extent:.4f}")
        print(f"[add_skeleton] 어깨 반폭 (몸통 기준): {analysis.shoulder_half_width:.4f}")
        print(f"[add_skeleton] 다리 오프셋 X: {analysis.leg_offset_x:.4f}")
        for name in JOINT_NAMES:
            b = bones[name]
            print(
                f"  {name}: head=({b.head[0]:.4f}, {b.head[1]:.4f}, {b.head[2]:.4f})"
            )

    # ── 3단계: 스키닝 가중치 계산 ──
    # 기본 영향 반경: 높이의 20%
    base_radius = analysis.height * 0.20
    joints_array, weights_array = compute_skinning_weights(
        positions, bones, base_radius
    )

    if verbose:
        # 본별 영향받는 정점 수 통계
        for idx, name in enumerate(JOINT_NAMES):
            count = np.sum(np.any(joints_array == idx, axis=1) & np.any(weights_array > 0.01, axis=1))
            print(f"  {name}: {count}개 정점에 영향")

    # ── 4단계: 바이너리 데이터 준비 ──

    # 4-1. inverseBindMatrices 데이터 (20개 본 x 16 float = 1280 바이트)
    ibm_data = compute_inverse_bind_matrices(bones)
    ibm_bytes = ibm_data.astype(np.float32).tobytes()

    # 4-2. JOINTS_0 데이터 (N x 4 uint8)
    joints_bytes = joints_array.astype(np.uint8).tobytes()

    # 4-3. WEIGHTS_0 데이터 (N x 4 float32)
    weights_bytes = weights_array.astype(np.float32).tobytes()

    # ── 5단계: 버퍼에 데이터 추가 ──
    # 기존 버퍼 끝부터 새 데이터를 추가한다
    current_offset = len(blob)

    # 4바이트 정렬 보장
    ibm_offset = align_to_4(current_offset)
    # 패딩 추가
    if ibm_offset > current_offset:
        blob.extend(b"\x00" * (ibm_offset - current_offset))
    blob.extend(ibm_bytes)

    joints_offset = align_to_4(len(blob))
    if joints_offset > len(blob):
        blob.extend(b"\x00" * (joints_offset - len(blob)))
    blob.extend(joints_bytes)

    weights_offset = align_to_4(len(blob))
    if weights_offset > len(blob):
        blob.extend(b"\x00" * (weights_offset - len(blob)))
    blob.extend(weights_bytes)

    # 최종 버퍼 크기
    total_buffer_size = len(blob)

    # ── 6단계: glTF 구조 업데이트 ──

    # 버퍼 크기 업데이트
    gltf.buffers[0].byteLength = total_buffer_size

    # 6-1. BufferView 추가
    existing_bv_count = len(gltf.bufferViews)

    # inverseBindMatrices BufferView
    ibm_bv_idx = existing_bv_count
    gltf.bufferViews.append(
        BufferView(
            buffer=0,
            byteOffset=ibm_offset,
            byteLength=len(ibm_bytes),
        )
    )

    # JOINTS_0 BufferView
    joints_bv_idx = existing_bv_count + 1
    gltf.bufferViews.append(
        BufferView(
            buffer=0,
            byteOffset=joints_offset,
            byteLength=len(joints_bytes),
        )
    )

    # WEIGHTS_0 BufferView
    weights_bv_idx = existing_bv_count + 2
    gltf.bufferViews.append(
        BufferView(
            buffer=0,
            byteOffset=weights_offset,
            byteLength=len(weights_bytes),
        )
    )

    # 6-2. Accessor 추가
    existing_acc_count = len(gltf.accessors)

    # inverseBindMatrices Accessor
    ibm_acc_idx = existing_acc_count
    gltf.accessors.append(
        Accessor(
            bufferView=ibm_bv_idx,
            byteOffset=0,
            componentType=COMPONENT_FLOAT,
            count=len(JOINT_NAMES),
            type="MAT4",
        )
    )

    # JOINTS_0 Accessor
    joints_acc_idx = existing_acc_count + 1
    gltf.accessors.append(
        Accessor(
            bufferView=joints_bv_idx,
            byteOffset=0,
            componentType=COMPONENT_UNSIGNED_BYTE,
            count=num_verts,
            type="VEC4",
        )
    )

    # WEIGHTS_0 Accessor
    weights_acc_idx = existing_acc_count + 2
    gltf.accessors.append(
        Accessor(
            bufferView=weights_bv_idx,
            byteOffset=0,
            componentType=COMPONENT_FLOAT,
            count=num_verts,
            type="VEC4",
        )
    )

    # 6-3. 조인트 노드 생성
    existing_node_count = len(gltf.nodes)

    # 조인트 이름 → 노드 인덱스 매핑
    joint_node_indices: dict[str, int] = {}
    for idx, bone_name in enumerate(JOINT_NAMES):
        joint_node_indices[bone_name] = existing_node_count + idx

    # 아머추어 루트 노드 인덱스
    armature_node_idx = existing_node_count + len(JOINT_NAMES)

    # 각 조인트 노드 생성
    for bone_name in JOINT_NAMES:
        bone = bones[bone_name]
        children_indices = [
            joint_node_indices[child] for child in bone.children
        ]

        # 본의 위치 (부모 기준 로컬 좌표)
        if bone.parent is not None:
            parent_bone = bones[bone.parent]
            local_pos = bone.head - parent_bone.head
        else:
            local_pos = bone.head.copy()

        node = Node(
            name=bone_name,
            children=children_indices if children_indices else None,
            translation=[float(local_pos[0]), float(local_pos[1]), float(local_pos[2])],
        )
        gltf.nodes.append(node)

    # 아머추어 루트 노드 ("BodyArmature")
    root_joint_idx = joint_node_indices["Root"]
    armature_node = Node(
        name="BodyArmature",
        children=[root_joint_idx],
    )
    gltf.nodes.append(armature_node)

    # 6-4. Skin 생성
    # joints 배열: 모든 조인트 노드의 인덱스 목록
    joint_indices_list = [joint_node_indices[name] for name in JOINT_NAMES]

    skin = Skin(
        name="BodySkin",
        inverseBindMatrices=ibm_acc_idx,
        joints=joint_indices_list,
        skeleton=root_joint_idx,
    )
    gltf.skins.append(skin)

    # 6-5. 메쉬 노드에 skin 참조 추가
    # 기존 메쉬 노드를 찾아서 skin 인덱스를 설정한다
    mesh_node_idx = None
    for idx, node in enumerate(gltf.nodes[:existing_node_count]):
        if node.mesh is not None:
            mesh_node_idx = idx
            break

    if mesh_node_idx is not None:
        gltf.nodes[mesh_node_idx].skin = 0  # 첫 번째 스킨

    # 6-6. 프리미티브에 JOINTS_0, WEIGHTS_0 어트리뷰트 추가
    prim.attributes.JOINTS_0 = joints_acc_idx
    prim.attributes.WEIGHTS_0 = weights_acc_idx

    # 6-7. 씬 루트 노드에 아머추어 노드 추가
    if gltf.scenes and len(gltf.scenes) > 0:
        scene = gltf.scenes[gltf.scene or 0]
        if armature_node_idx not in (scene.nodes or []):
            if scene.nodes is None:
                scene.nodes = []
            scene.nodes.append(armature_node_idx)

    # ── 7단계: 바이너리 블롭 업데이트 후 저장 ──
    gltf.set_binary_blob(bytes(blob))

    # 출력 디렉토리 확인
    output_dir = os.path.dirname(output_path)
    if output_dir:
        os.makedirs(output_dir, exist_ok=True)

    gltf.save(output_path)

    if verbose:
        print(f"[add_skeleton] 저장 완료: {output_path}")
        print(f"[add_skeleton] 버퍼 크기: {total_buffer_size} 바이트")

    return True


# ──────────────────────────────────────────────
# 검증 함수
# ──────────────────────────────────────────────


def verify_output(output_path: str, verbose: bool = False) -> bool:
    """
    생성된 GLB 파일을 다시 로드하여 스킨 데이터가 올바른지 검증한다.
    """
    try:
        gltf = pygltflib.GLTF2().load(output_path)

        # 스킨 존재 확인
        if len(gltf.skins) == 0:
            print(f"[검증 실패] 스킨이 없습니다: {output_path}")
            return False

        skin = gltf.skins[0]

        # 조인트 수 확인
        if len(skin.joints) != len(JOINT_NAMES):
            print(
                f"[검증 실패] 조인트 수 불일치: "
                f"기대 {len(JOINT_NAMES)}, 실제 {len(skin.joints)}"
            )
            return False

        # 조인트 이름 확인
        for idx, joint_node_idx in enumerate(skin.joints):
            node = gltf.nodes[joint_node_idx]
            expected = JOINT_NAMES[idx]
            if node.name != expected:
                print(
                    f"[검증 실패] 조인트 이름 불일치: "
                    f"인덱스 {idx}, 기대 '{expected}', 실제 '{node.name}'"
                )
                return False

        # inverseBindMatrices 확인
        if skin.inverseBindMatrices is None:
            print(f"[검증 실패] inverseBindMatrices가 없습니다")
            return False

        ibm_acc = gltf.accessors[skin.inverseBindMatrices]
        if ibm_acc.count != len(JOINT_NAMES):
            print(
                f"[검증 실패] IBM 수 불일치: "
                f"기대 {len(JOINT_NAMES)}, 실제 {ibm_acc.count}"
            )
            return False

        # JOINTS_0, WEIGHTS_0 어트리뷰트 확인
        mesh = gltf.meshes[0]
        prim = mesh.primitives[0]

        if prim.attributes.JOINTS_0 is None:
            print(f"[검증 실패] JOINTS_0 어트리뷰트가 없습니다")
            return False

        if prim.attributes.WEIGHTS_0 is None:
            print(f"[검증 실패] WEIGHTS_0 어트리뷰트가 없습니다")
            return False

        # JOINTS_0 타입 확인
        joints_acc = gltf.accessors[prim.attributes.JOINTS_0]
        if joints_acc.componentType != COMPONENT_UNSIGNED_BYTE:
            print(
                f"[검증 실패] JOINTS_0 componentType 불일치: "
                f"기대 {COMPONENT_UNSIGNED_BYTE}, 실제 {joints_acc.componentType}"
            )
            return False

        if joints_acc.type != "VEC4":
            print(f"[검증 실패] JOINTS_0 type 불일치: 기대 VEC4, 실제 {joints_acc.type}")
            return False

        # WEIGHTS_0 타입 확인
        weights_acc = gltf.accessors[prim.attributes.WEIGHTS_0]
        if weights_acc.componentType != COMPONENT_FLOAT:
            print(
                f"[검증 실패] WEIGHTS_0 componentType 불일치: "
                f"기대 {COMPONENT_FLOAT}, 실제 {weights_acc.componentType}"
            )
            return False

        # 메쉬 노드의 skin 참조 확인
        skin_found = False
        for node in gltf.nodes:
            if node.mesh is not None and node.skin is not None:
                skin_found = True
                break

        if not skin_found:
            print(f"[검증 실패] 메쉬 노드에 skin 참조가 없습니다")
            return False

        if verbose:
            print(f"[검증 통과] {output_path}")
            print(f"  - 조인트 {len(skin.joints)}개")
            print(f"  - IBM Accessor: count={ibm_acc.count}, type={ibm_acc.type}")
            print(f"  - JOINTS_0: count={joints_acc.count}, type={joints_acc.type}")
            print(f"  - WEIGHTS_0: count={weights_acc.count}, type={weights_acc.type}")

        return True

    except Exception as e:
        print(f"[검증 실패] 파일 로드 에러: {e}")
        return False


# ──────────────────────────────────────────────
# CLI 진입점
# ──────────────────────────────────────────────


def parse_args() -> argparse.Namespace:
    """커맨드라인 인수를 파싱한다."""
    parser = argparse.ArgumentParser(
        description="바디 프리셋 GLB에 휴머노이드 스켈레톤을 추가한다.",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="기존 파일을 덮어쓴다 (기본: _rigged.glb 접미사로 저장)",
    )
    parser.add_argument(
        "--verbose",
        "-v",
        action="store_true",
        help="상세 로그를 출력한다",
    )
    parser.add_argument(
        "--input",
        type=str,
        default=None,
        help="특정 GLB 파일만 처리한다 (미지정 시 디렉토리 내 모든 .glb)",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="기존 출력 파일의 검증만 수행한다",
    )
    return parser.parse_args()


def main() -> None:
    """메인 실행 함수."""
    args = parse_args()

    # 스크립트 위치 기준 디렉토리
    script_dir = Path(__file__).parent.resolve()

    # 처리 대상 파일 목록 결정
    if args.input:
        input_path = Path(args.input).resolve()
        if not input_path.exists():
            print(f"[오류] 파일을 찾을 수 없습니다: {input_path}")
            sys.exit(1)
        glb_files = [input_path]
    else:
        # 디렉토리 내 모든 .glb 파일 (이미 _rigged 접미사가 붙은 파일은 제외)
        glb_files = sorted(
            p
            for p in script_dir.glob("*.glb")
            if not p.stem.endswith("_rigged")
        )

    if not glb_files:
        print("[오류] 처리할 GLB 파일이 없습니다.")
        sys.exit(1)

    print(f"[add_skeleton] 총 {len(glb_files)}개 파일을 처리합니다.")

    success_count = 0
    skip_count = 0
    fail_count = 0

    for glb_path in glb_files:
        # 출력 경로 결정
        if args.force:
            output_path = glb_path
        else:
            output_path = glb_path.with_stem(glb_path.stem + "_rigged")

        # 검증 전용 모드
        if args.verify_only:
            check_path = output_path if output_path.exists() else glb_path
            if verify_output(str(check_path), verbose=args.verbose):
                success_count += 1
            else:
                fail_count += 1
            continue

        print(f"\n[add_skeleton] 처리 중: {glb_path.name}")

        try:
            result = add_skeleton_to_glb(
                str(glb_path),
                str(output_path),
                verbose=args.verbose,
                force=args.force,
            )

            if result:
                # 결과 검증
                if verify_output(str(output_path), verbose=args.verbose):
                    success_count += 1
                    print(f"  완료: {output_path.name}")
                else:
                    fail_count += 1
                    print(f"  [경고] 검증 실패: {output_path.name}")
            else:
                skip_count += 1

        except Exception as e:
            fail_count += 1
            print(f"  [오류] {glb_path.name}: {e}")
            if args.verbose:
                import traceback
                traceback.print_exc()

    # 결과 요약
    print(f"\n[add_skeleton] 결과 요약:")
    print(f"  성공: {success_count}개")
    print(f"  건너뜀: {skip_count}개")
    print(f"  실패: {fail_count}개")

    if fail_count > 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
