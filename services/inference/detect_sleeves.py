"""
Phase 1: Automatic sleeve direction detection via voxel skeletonization.

Approach: mesh → decimate → voxelize → fill → skeletonize → graph → branches
Lateral branches with high |X| = sleeves. Direction = branch endpoint trajectory.
"""
import numpy as np
import trimesh
from skimage.morphology import skeletonize
from scipy import ndimage
from collections import deque
import json, sys
from pathlib import Path

def detect_sleeve_directions(mesh_path, coordinate_system='y_up'):
    """
    Detect sleeve direction vectors from a closed clothing mesh.
    Returns: (left_dir, right_dir, left_root, right_root) in Y-up coords.
    """
    print("=" * 50)
    print("  Sleeve Direction Detection")
    print("=" * 50)

    # ── 1. Load and decimate ──
    print("\n[1] Loading mesh...")
    mesh = trimesh.load(mesh_path, force='mesh')
    print(f"  Original: {len(mesh.vertices)} verts, {len(mesh.faces)} faces")

    # No decimation needed for voxelization — pitch controls resolution

    # ── 2. Voxelize ──
    print("\n[2] Voxelizing...")
    pitch = max(mesh.extents) / 80  # ~80 voxels along longest axis
    vox = mesh.voxelized(pitch=pitch)
    vox = vox.fill()  # fill interior (watertight mesh)
    matrix = vox.matrix.astype(bool)
    print(f"  Voxel grid: {matrix.shape}, pitch={pitch:.4f}m")
    print(f"  Filled voxels: {matrix.sum()}")

    # ── 3. Skeletonize ──
    print("\n[3] Skeletonizing...")
    skel = skeletonize(matrix)
    skel_coords = np.argwhere(skel)
    print(f"  Skeleton voxels: {len(skel_coords)}")

    if len(skel_coords) < 10:
        print("  ERROR: too few skeleton voxels")
        return None

    # Convert voxel indices to world coordinates
    origin = vox.transform[:3, 3]
    world_coords = skel_coords * pitch + origin

    # ── 4. Build skeleton graph ──
    print("\n[4] Building skeleton graph...")
    # 26-connectivity adjacency
    adj = {}
    coord_to_idx = {}
    for i, (z, y, x) in enumerate(skel_coords):
        coord_to_idx[(z, y, x)] = i
        adj[i] = []

    for i, (z, y, x) in enumerate(skel_coords):
        for dz in [-1, 0, 1]:
            for dy in [-1, 0, 1]:
                for dx in [-1, 0, 1]:
                    if dz == 0 and dy == 0 and dx == 0:
                        continue
                    nb = (z + dz, y + dy, x + dx)
                    if nb in coord_to_idx:
                        j = coord_to_idx[nb]
                        adj[i].append(j)

    # Find endpoints (degree 1) and branch points (degree >= 3)
    endpoints = [i for i in adj if len(adj[i]) == 1]
    branchpoints = [i for i in adj if len(adj[i]) >= 3]
    print(f"  Endpoints: {len(endpoints)}, Branch points: {len(branchpoints)}")

    # ── 5. Identify sleeve branches ──
    print("\n[5] Identifying sleeve branches...")
    # Endpoints with largest |X| are likely sleeve tips
    # In voxel space, need to figure out which axis is X (left-right)
    # Use world coordinates
    ep_world = world_coords[endpoints]

    # Find the two endpoints with largest |X| (one positive, one negative)
    x_vals = ep_world[:, 0]  # world X
    left_idx = endpoints[np.argmin(x_vals)]   # most negative X
    right_idx = endpoints[np.argmax(x_vals)]  # most positive X

    left_tip = world_coords[left_idx]
    right_tip = world_coords[right_idx]
    print(f"  Left sleeve tip:  ({left_tip[0]:+.3f}, {left_tip[1]:+.3f}, {left_tip[2]:+.3f})")
    print(f"  Right sleeve tip: ({right_tip[0]:+.3f}, {right_tip[1]:+.3f}, {right_tip[2]:+.3f})")

    # ── 6. Trace paths from sleeve tips to nearest branch point ──
    def trace_to_branchpoint(start):
        """BFS from endpoint to nearest branch point. Returns path."""
        visited = {start}
        queue = deque([(start, [start])])
        while queue:
            node, path = queue.popleft()
            if len(adj[node]) >= 3 and node != start:
                return path  # reached a branch point
            for nb in adj[node]:
                if nb not in visited:
                    visited.add(nb)
                    queue.append((nb, path + [nb]))
        return None  # no branch point found

    left_path = trace_to_branchpoint(left_idx)
    right_path = trace_to_branchpoint(right_idx)

    if left_path is None or right_path is None:
        print("  ERROR: could not trace path to branch point")
        # Fallback: use tip-to-centroid direction
        centroid = world_coords.mean(axis=0)
        left_dir = left_tip - centroid
        right_dir = right_tip - centroid
        left_dir /= np.linalg.norm(left_dir)
        right_dir /= np.linalg.norm(right_dir)
        return left_dir, right_dir, centroid, centroid

    # ── 7. Compute sleeve direction from path ──
    print("\n[6] Computing sleeve directions...")
    left_pts = world_coords[left_path]
    right_pts = world_coords[right_path]

    # Branch point (root) = last element of path
    left_root = left_pts[-1]
    right_root = right_pts[-1]

    # Direction = root → tip (use first half of path for upper arm direction)
    n_use = max(3, len(left_pts) // 2)
    left_upper = left_pts[:n_use]
    right_upper = right_pts[:n_use]

    # PCA on path points for robust direction
    def path_direction(pts):
        centered = pts - pts.mean(axis=0)
        cov = np.cov(centered.T)
        eigvals, eigvecs = np.linalg.eigh(cov)
        return eigvecs[:, np.argmax(eigvals)]

    left_dir = path_direction(left_upper)
    right_dir = path_direction(right_upper)

    # Ensure directions point outward (away from center)
    center = world_coords.mean(axis=0)
    if np.dot(left_dir, left_tip - center) < 0:
        left_dir = -left_dir
    if np.dot(right_dir, right_tip - center) < 0:
        right_dir = -right_dir

    # Compute angles
    left_angle = np.degrees(np.arctan2(-left_dir[1], abs(left_dir[0])))
    right_angle = np.degrees(np.arctan2(-right_dir[1], abs(right_dir[0])))

    print(f"  Left  dir: ({left_dir[0]:+.3f},{left_dir[1]:+.3f},{left_dir[2]:+.3f}), "
          f"angle={left_angle:.1f}° below horizontal")
    print(f"  Right dir: ({right_dir[0]:+.3f},{right_dir[1]:+.3f},{right_dir[2]:+.3f}), "
          f"angle={right_angle:.1f}° below horizontal")
    print(f"  Left  root: ({left_root[0]:+.3f},{left_root[1]:+.3f},{left_root[2]:+.3f})")
    print(f"  Right root: ({right_root[0]:+.3f},{right_root[1]:+.3f},{right_root[2]:+.3f})")
    print(f"  Path lengths: L={len(left_path)}, R={len(right_path)} voxels")

    return left_dir, right_dir, left_root, right_root


if __name__ == "__main__":
    import platform
    if 'microsoft' in platform.uname().release.lower() or platform.system() == 'Linux':
        BASE = Path("/mnt/c/Users/SSAFY/Desktop/gitlab/3DTest/S14P21M104/services/inference")
    else:
        BASE = Path(r"C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference")

    CLOTH = str(BASE / "test_output/render/trellis2_output_7_review/attempts/trellis2_output (7).glb")

    result = detect_sleeve_directions(CLOTH)
    if result:
        left_dir, right_dir, left_root, right_root = result

        # Compare with body arm direction (from weight_transfer.py)
        # body l_uparm at (+0.176, +1.419, -0.032), arm ~40° below horizontal
        body_arm_angle = 40.7  # from previous analysis
        left_angle = np.degrees(np.arctan2(-left_dir[1], abs(left_dir[0])))
        right_angle = np.degrees(np.arctan2(-right_dir[1], abs(right_dir[0])))

        print(f"\n{'='*50}")
        print(f"  Body arm angle: ~{body_arm_angle:.1f}° below horizontal")
        print(f"  Sleeve angles:  L={left_angle:.1f}°, R={right_angle:.1f}°")
        print(f"  Delta:          L={body_arm_angle - left_angle:+.1f}°, R={body_arm_angle - right_angle:+.1f}°")
        print(f"  → Avatar arms need to rotate {abs(body_arm_angle - left_angle):.1f}° to match sleeves")

        # Save to JSON for blender_weights.py
        import json
        result_data = {
            "left_dir": left_dir.tolist(),
            "right_dir": right_dir.tolist(),
            "left_root": left_root.tolist(),
            "right_root": right_root.tolist(),
            "left_angle_deg": float(left_angle),
            "right_angle_deg": float(right_angle),
            "delta_deg": float(body_arm_angle - left_angle),
        }
        out = BASE / "test_output/render/sleeve_detection.json"
        out.write_text(json.dumps(result_data, indent=2))
        print(f"\n  Saved: {out}")
