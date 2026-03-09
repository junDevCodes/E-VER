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

# Arms-down rest pose: matches Hunyuan3D garment output (sleeves hang down)
# Bone positions placed at actual sleeve center axis (from mesh cross-section analysis)
GARMENT_REST_POSITIONS = np.array(
    [
        [0.0, 0.9, 0.0],        # hips
        [0.0, 1.05, 0.0],       # spine
        [0.0, 1.2, 0.0],        # chest
        [0.0, 1.35, 0.0],       # upperChest
        [0.0, 1.48, 0.0],       # neck
        [0.0, 1.58, 0.0],       # head
        [-0.15, 1.15, -0.02],   # leftUpperArm  (upper sleeve center)
        [-0.19, 0.98, 0.0],     # leftLowerArm  (mid sleeve center)
        [-0.19, 0.80, 0.02],    # leftHand       (cuff center)
        [0.15, 1.15, -0.02],    # rightUpperArm  (upper sleeve center)
        [0.19, 0.98, 0.0],      # rightLowerArm  (mid sleeve center)
        [0.19, 0.80, 0.02],     # rightHand       (cuff center)
        [-0.09, 0.85, 0.0],     # leftUpperLeg
        [-0.09, 0.48, 0.0],     # leftLowerLeg
        [-0.09, 0.05, 0.0],     # leftFoot
        [0.09, 0.85, 0.0],      # rightUpperLeg
        [0.09, 0.48, 0.0],      # rightLowerLeg
        [0.09, 0.05, 0.0],      # rightFoot
    ],
    dtype=np.float32,
)


def auto_rig_garment(
    garment_mesh: MeshResult,
    body_vertices: np.ndarray | None = None,
    body_weights: list[BoneWeight] | None = None,
    rest_pose: str = "auto",
) -> RiggedMesh:
    """
    Transfer bone weights from a VRM body mesh to the garment mesh.

    If body_vertices/body_weights are not provided, uses height-band based
    torso rigging for garments without T-pose arm geometry.

    Args:
        garment_mesh: The garment mesh from 2D→3D conversion
        body_vertices: VRM body mesh vertices (N_body, 3) — optional
        body_weights: Per-vertex bone weights for the body — optional
        rest_pose: "tpose" for T-pose, "armsdown" for arms-down, "auto" to detect

    Returns:
        RiggedMesh with skeleton binding ready for GLB export
    """
    from scipy.spatial import KDTree

    garment_verts = garment_mesh.vertices

    # Determine bone positions based on rest_pose
    if rest_pose == "auto":
        # Auto-detect: if mesh X extent is wide relative to Y, it's T-pose
        x_extent = garment_verts[:, 0].max() - garment_verts[:, 0].min()
        y_extent = garment_verts[:, 1].max() - garment_verts[:, 1].min()
        is_tpose = x_extent / y_extent > 1.2
        bone_positions = VRM_BONE_POSITIONS if is_tpose else GARMENT_REST_POSITIONS
        logger.info(f"Auto-detected rest pose: {'T-pose' if is_tpose else 'arms-down'} "
                     f"(X/Y ratio: {x_extent/y_extent:.2f})")
    elif rest_pose == "tpose":
        bone_positions = VRM_BONE_POSITIONS
    else:
        bone_positions = GARMENT_REST_POSITIONS

    if body_vertices is not None and body_weights is not None:
        # Method 1: KD-Tree weight transfer from body mesh
        logger.info("Rigging via KD-Tree weight transfer from body mesh")
        tree = KDTree(body_vertices)
        weights = _transfer_weights_from_body(
            tree, body_vertices, body_weights, garment_verts
        )
    else:
        # Method 2: Topology-based segmentation
        logger.info("Rigging via topology segmentation (garment-aware)")
        weights = _assign_weights_segmented(garment_verts, garment_mesh.faces,
                                            bone_positions)

    skeleton = _build_skeleton(bone_positions)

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


def _segment_mesh(
    vertices: np.ndarray,
    faces: np.ndarray,
    bone_positions: np.ndarray,
) -> tuple[set[int], set[int], set[int]]:
    """
    Segment garment mesh into left_sleeve, right_sleeve, torso via BFS.

    Adapts seed/stop thresholds based on bone positions (T-pose vs arms-down).
    """
    from collections import deque

    nv = len(vertices)
    # Build adjacency from faces
    adj: list[set[int]] = [set() for _ in range(nv)]
    for f in faces:
        adj[f[0]].add(f[1]); adj[f[0]].add(f[2])
        adj[f[1]].add(f[0]); adj[f[1]].add(f[2])
        adj[f[2]].add(f[0]); adj[f[2]].add(f[1])

    # Detect T-pose vs arms-down from bone positions
    # T-pose: leftHand(idx=8) X is far from center, Y ~ same as upperChest
    left_hand_pos = bone_positions[8]   # leftHand
    right_hand_pos = bone_positions[11] # rightHand
    upper_chest_pos = bone_positions[3] # upperChest
    is_tpose = abs(left_hand_pos[0]) > 0.4 and abs(left_hand_pos[1] - upper_chest_pos[1]) < 0.1

    if is_tpose:
        # T-pose: arms extend horizontally at chest height
        # Seed: vertices far from center X, around arm Y height
        arm_y = upper_chest_pos[1]  # ~1.35
        SEED_Y_MIN = arm_y - 0.15
        SEED_Y_MAX = arm_y + 0.15
        SEED_X_THRESH = 0.20
        STOP_X_THRESH = 0.13
        logger.info(f"T-pose segmentation: seed Y=[{SEED_Y_MIN:.2f},{SEED_Y_MAX:.2f}], X>{SEED_X_THRESH}")
    else:
        # Arms-down: sleeves hang below shoulders
        SEED_Y_MIN, SEED_Y_MAX = 0.85, 1.05
        SEED_X_THRESH = 0.20
        STOP_X_THRESH = 0.12
        logger.info(f"Arms-down segmentation: seed Y=[{SEED_Y_MIN},{SEED_Y_MAX}], X>{SEED_X_THRESH}")

    left_seeds: set[int] = set()
    right_seeds: set[int] = set()
    for i in range(nv):
        if SEED_Y_MIN < vertices[i, 1] < SEED_Y_MAX:
            if vertices[i, 0] < -SEED_X_THRESH:
                left_seeds.add(i)
            elif vertices[i, 0] > SEED_X_THRESH:
                right_seeds.add(i)

    def bfs(seeds: set[int], sign: int) -> set[int]:
        visited = set(seeds)
        queue = deque(seeds)
        while queue:
            vi = queue.popleft()
            for ni in adj[vi]:
                if ni in visited:
                    continue
                # Stop before torso body (|x| < torso half-width)
                if abs(vertices[ni, 0]) < STOP_X_THRESH:
                    continue
                # Don't cross to opposite side
                if sign < 0 and vertices[ni, 0] > 0.02:
                    continue
                if sign > 0 and vertices[ni, 0] < -0.02:
                    continue
                visited.add(ni)
                queue.append(ni)
        return visited

    left_sleeve = bfs(left_seeds, -1)
    right_sleeve = bfs(right_seeds, 1)
    torso = set(range(nv)) - left_sleeve - right_sleeve

    logger.info(
        f"Segmentation: L_sleeve={len(left_sleeve)}, "
        f"R_sleeve={len(right_sleeve)}, Torso={len(torso)}"
    )
    return left_sleeve, right_sleeve, torso


def _assign_weights_segmented(
    vertices: np.ndarray,
    faces: np.ndarray,
    bone_positions: np.ndarray,
) -> list[BoneWeight]:
    """
    Topology-segmented weight assignment + Laplacian smoothing.

    1. BFS separates mesh into left_sleeve / right_sleeve / torso
    2. Hard assignment: torso → torso bones, sleeve → arm bones
    3. Laplacian smoothing blends weights across the boundary
    """
    left_sleeve, right_sleeve, torso = _segment_mesh(vertices, faces, bone_positions)

    num_verts = len(vertices)
    num_bones = len(VRM_BONE_NAMES)  # 18

    TORSO_BONE_IDS = [0, 1, 2, 3, 4]  # hips, spine, chest, upperChest, neck
    LEFT_ARM_IDS = [6, 7, 8]
    RIGHT_ARM_IDS = [9, 10, 11]

    torso_positions = bone_positions[TORSO_BONE_IDS]
    left_arm_positions = bone_positions[LEFT_ARM_IDS]
    right_arm_positions = bone_positions[RIGHT_ARM_IDS]
    sigma = 0.12

    # --- Step 1: Hard assignment into dense weight matrix ---
    W = np.zeros((num_verts, num_bones), dtype=np.float32)

    for i in range(num_verts):
        vy = vertices[i, 1]

        if i in left_sleeve:
            for j, bone_id in enumerate(LEFT_ARM_IDS):
                dist = float(np.linalg.norm(vertices[i] - left_arm_positions[j]))
                W[i, bone_id] = 1.0 / (dist + 1e-4)
        elif i in right_sleeve:
            for j, bone_id in enumerate(RIGHT_ARM_IDS):
                dist = float(np.linalg.norm(vertices[i] - right_arm_positions[j]))
                W[i, bone_id] = 1.0 / (dist + 1e-4)
        else:
            for idx, bone_id in enumerate(TORSO_BONE_IDS):
                dy = vy - torso_positions[idx, 1]
                W[i, bone_id] = float(np.exp(-0.5 * (dy / sigma) ** 2))

    # Normalize rows
    row_sums = W.sum(axis=1, keepdims=True)
    row_sums = np.maximum(row_sums, 1e-8)
    W /= row_sums

    # --- Step 2: Laplacian smoothing (blends across armpit boundary) ---
    adj = [set() for _ in range(num_verts)]
    for f in faces:
        adj[f[0]].add(f[1]); adj[f[0]].add(f[2])
        adj[f[1]].add(f[0]); adj[f[1]].add(f[2])
        adj[f[2]].add(f[0]); adj[f[2]].add(f[1])

    SMOOTH_ITERS = 3
    SMOOTH_ALPHA = 0.4  # blend: (1-α)*self + α*neighbor_avg

    for _ in range(SMOOTH_ITERS):
        W_new = W.copy()
        for i in range(num_verts):
            neighbors = adj[i]
            if not neighbors:
                continue
            neighbor_avg = W[list(neighbors)].mean(axis=0)
            W_new[i] = (1.0 - SMOOTH_ALPHA) * W[i] + SMOOTH_ALPHA * neighbor_avg
        # Re-normalize
        row_sums = W_new.sum(axis=1, keepdims=True)
        row_sums = np.maximum(row_sums, 1e-8)
        W = W_new / row_sums

    # --- Step 3: Convert dense matrix to BoneWeight list (top 4 per vertex) ---
    result: list[BoneWeight] = []
    for i in range(num_verts):
        top4 = np.argsort(W[i])[-4:][::-1]
        top4_w = W[i, top4]
        # Filter out near-zero
        mask = top4_w > 1e-4
        if not mask.any():
            result.append(BoneWeight(bone_indices=[0], bone_weights=[1.0]))
            continue
        indices = top4[mask].tolist()
        weights = top4_w[mask]
        weights = weights / weights.sum()
        result.append(BoneWeight(
            bone_indices=indices,
            bone_weights=weights.tolist(),
        ))

    return result


def _build_skeleton(bone_positions: np.ndarray) -> Skeleton:
    """Build VRM skeleton with given bone positions."""
    num_bones = len(VRM_BONE_NAMES)
    inverse_bind = np.zeros((num_bones, 4, 4), dtype=np.float32)

    for i in range(num_bones):
        mat = np.eye(4, dtype=np.float32)
        mat[0, 3] = -bone_positions[i, 0]
        mat[1, 3] = -bone_positions[i, 1]
        mat[2, 3] = -bone_positions[i, 2]
        inverse_bind[i] = mat

    return Skeleton(
        bone_names=VRM_BONE_NAMES,
        bone_positions=bone_positions,
        bone_parents=VRM_BONE_PARENTS,
        inverse_bind_matrices=inverse_bind,
    )
