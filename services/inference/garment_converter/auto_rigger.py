"""
Automatic rigging: transfers VRM skeleton bone weights to a garment mesh.

Uses KD-Tree nearest-neighbor lookup to find the closest VRM body vertices
for each garment vertex, then copies/interpolates bone weights.

Reference: CLOTH_SIMULATION.md Section 2.3 "Method 2: Runtime Weight Computation"
"""

from __future__ import annotations

import io
import json
import logging
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .config import RIGGING_KNN_K, RIGGING_MAX_DISTANCE
from .converter import MeshResult

logger = logging.getLogger(__name__)


@dataclass
class BoneWeight:
    """Bone weight for a single vertex."""

    bone_indices: list[int] = field(default_factory=list)  # up to 4 bones
    bone_weights: list[float] = field(default_factory=list)  # corresponding weights


@dataclass
class Skeleton:
    """Simplified skeleton for GLB export."""

    bone_names: list[str]
    bone_positions: np.ndarray  # (num_bones, 3)
    bone_parents: list[int]  # parent index (-1 for root)
    inverse_bind_matrices: np.ndarray  # (num_bones, 4, 4)


@dataclass
class RiggedMesh:
    """A mesh with skeleton binding, ready for GLB export."""

    vertices: np.ndarray  # (N, 3) float32
    faces: np.ndarray  # (M, 3) int32
    uvs: np.ndarray | None  # (N, 2) float32
    normals: np.ndarray | None  # (N, 3) float32
    bone_weights: list[BoneWeight]  # per-vertex weights
    skeleton: Skeleton


# Default VRM humanoid skeleton bones
VRM_BONE_NAMES = [
    "hips",
    "spine",
    "chest",
    "upperChest",
    "neck",
    "head",
    "leftUpperArm",
    "leftLowerArm",
    "leftHand",
    "rightUpperArm",
    "rightLowerArm",
    "rightHand",
    "leftUpperLeg",
    "leftLowerLeg",
    "leftFoot",
    "rightUpperLeg",
    "rightLowerLeg",
    "rightFoot",
]

VRM_BONE_PARENTS = [
    -1,  # hips (root)
    0,   # spine → hips
    1,   # chest → spine
    2,   # upperChest → chest
    3,   # neck → upperChest
    4,   # head → neck
    3,   # leftUpperArm → upperChest
    6,   # leftLowerArm → leftUpperArm
    7,   # leftHand → leftLowerArm
    3,   # rightUpperArm → upperChest
    9,   # rightLowerArm → rightUpperArm
    10,  # rightHand → rightLowerArm
    0,   # leftUpperLeg → hips
    12,  # leftLowerLeg → leftUpperLeg
    13,  # leftFoot → leftLowerLeg
    0,   # rightUpperLeg → hips
    15,  # rightLowerLeg → rightUpperLeg
    16,  # rightFoot → rightLowerLeg
]

# Default VRM T-pose bone positions (approximate, in meters)
VRM_BONE_POSITIONS = np.array(
    [
        [0.0, 0.9, 0.0],       # hips
        [0.0, 1.05, 0.0],      # spine
        [0.0, 1.2, 0.0],       # chest
        [0.0, 1.35, 0.0],      # upperChest
        [0.0, 1.48, 0.0],      # neck
        [0.0, 1.58, 0.0],      # head
        [-0.15, 1.35, 0.0],    # leftUpperArm
        [-0.40, 1.35, 0.0],    # leftLowerArm
        [-0.62, 1.35, 0.0],    # leftHand
        [0.15, 1.35, 0.0],     # rightUpperArm
        [0.40, 1.35, 0.0],     # rightLowerArm
        [0.62, 1.35, 0.0],     # rightHand
        [-0.09, 0.85, 0.0],    # leftUpperLeg
        [-0.09, 0.48, 0.0],    # leftLowerLeg
        [-0.09, 0.05, 0.0],    # leftFoot
        [0.09, 0.85, 0.0],     # rightUpperLeg
        [0.09, 0.48, 0.0],     # rightLowerLeg
        [0.09, 0.05, 0.0],     # rightFoot
    ],
    dtype=np.float32,
)


def auto_rig_garment(
    garment_mesh: MeshResult,
    body_vertices: np.ndarray | None = None,
    body_weights: list[BoneWeight] | None = None,
) -> RiggedMesh:
    """
    Transfer bone weights from a VRM body mesh to the garment mesh.

    If body_vertices/body_weights are not provided, uses a simplified
    distance-based assignment to the nearest bones.

    Args:
        garment_mesh: The garment mesh from 2D→3D conversion
        body_vertices: VRM body mesh vertices (N_body, 3) — optional
        body_weights: Per-vertex bone weights for the body — optional

    Returns:
        RiggedMesh with skeleton binding ready for GLB export
    """
    from scipy.spatial import KDTree

    garment_verts = garment_mesh.vertices

    if body_vertices is not None and body_weights is not None:
        # Method 1: KD-Tree weight transfer from body mesh
        logger.info("Rigging via KD-Tree weight transfer from body mesh")
        tree = KDTree(body_vertices)
        weights = _transfer_weights_from_body(
            tree, body_vertices, body_weights, garment_verts
        )
    else:
        # Method 2: Distance-based assignment to nearest bones
        logger.info("Rigging via distance-based bone assignment (no body mesh)")
        weights = _assign_weights_by_distance(garment_verts)

    # Build skeleton
    skeleton = _build_vrm_skeleton()

    return RiggedMesh(
        vertices=garment_mesh.vertices,
        faces=garment_mesh.faces,
        uvs=garment_mesh.uvs,
        normals=garment_mesh.normals,
        bone_weights=weights,
        skeleton=skeleton,
    )


def _transfer_weights_from_body(
    tree: "KDTree",
    body_vertices: np.ndarray,
    body_weights: list[BoneWeight],
    garment_vertices: np.ndarray,
) -> list[BoneWeight]:
    """
    For each garment vertex, find K nearest body vertices and
    interpolate their bone weights by inverse distance.
    """
    distances, indices = tree.query(garment_vertices, k=RIGGING_KNN_K)
    result: list[BoneWeight] = []

    for i in range(len(garment_vertices)):
        # Collect weighted bone contributions from nearest body vertices
        bone_accumulator: dict[int, float] = {}
        total_weight = 0.0

        for j in range(RIGGING_KNN_K):
            dist = float(distances[i][j])
            if dist > RIGGING_MAX_DISTANCE:
                continue

            # Inverse distance weighting
            w = 1.0 / (dist + 1e-6)
            total_weight += w

            body_idx = int(indices[i][j])
            bw = body_weights[body_idx]
            for bi, bwt in zip(bw.bone_indices, bw.bone_weights):
                bone_accumulator[bi] = bone_accumulator.get(bi, 0.0) + bwt * w

        # Normalize and keep top 4 bones
        if total_weight > 0 and bone_accumulator:
            for bi in bone_accumulator:
                bone_accumulator[bi] /= total_weight

            sorted_bones = sorted(
                bone_accumulator.items(), key=lambda x: x[1], reverse=True
            )[:4]
            norm = sum(w for _, w in sorted_bones)

            result.append(
                BoneWeight(
                    bone_indices=[bi for bi, _ in sorted_bones],
                    bone_weights=[w / norm for _, w in sorted_bones],
                )
            )
        else:
            # Default to hips if no match
            result.append(BoneWeight(bone_indices=[0], bone_weights=[1.0]))

    return result


def _assign_weights_by_distance(
    garment_vertices: np.ndarray,
) -> list[BoneWeight]:
    """
    Assign bone weights based on distance to bone positions.
    Used when no body mesh is available.
    """
    from scipy.spatial import KDTree

    tree = KDTree(VRM_BONE_POSITIONS)
    distances, indices = tree.query(garment_vertices, k=RIGGING_KNN_K)
    result: list[BoneWeight] = []

    for i in range(len(garment_vertices)):
        bone_indices_list: list[int] = []
        bone_weights_list: list[float] = []
        total = 0.0

        for j in range(RIGGING_KNN_K):
            dist = float(distances[i][j])
            w = 1.0 / (dist + 1e-6)
            bone_indices_list.append(int(indices[i][j]))
            bone_weights_list.append(w)
            total += w

        # Normalize
        bone_weights_list = [w / total for w in bone_weights_list]

        result.append(
            BoneWeight(
                bone_indices=bone_indices_list,
                bone_weights=bone_weights_list,
            )
        )

    return result


def _build_vrm_skeleton() -> Skeleton:
    """Build the standard VRM humanoid skeleton."""
    num_bones = len(VRM_BONE_NAMES)
    inverse_bind = np.zeros((num_bones, 4, 4), dtype=np.float32)

    for i in range(num_bones):
        # Inverse bind matrix = inverse of bone world transform
        mat = np.eye(4, dtype=np.float32)
        mat[0, 3] = -VRM_BONE_POSITIONS[i, 0]
        mat[1, 3] = -VRM_BONE_POSITIONS[i, 1]
        mat[2, 3] = -VRM_BONE_POSITIONS[i, 2]
        inverse_bind[i] = mat

    return Skeleton(
        bone_names=VRM_BONE_NAMES,
        bone_positions=VRM_BONE_POSITIONS,
        bone_parents=VRM_BONE_PARENTS,
        inverse_bind_matrices=inverse_bind,
    )
