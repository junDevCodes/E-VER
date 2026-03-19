"""
Rigging Quality Fix: Phase 1 + Phase 2

Phase 1: Armpit ROI weight smoothing (cotangent Laplacian, zero runtime cost)
Phase 2: Corrective morph targets for extreme poses (Delta Mush bake → GLB morph targets)

Input:  UniRig rigged GLB (52 joints, standard LBS)
Output: Improved GLB (smoothed weights + 4-8 corrective morph targets)
"""
import json, struct, sys, os, time
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import csc_matrix, eye as speye
from scipy.sparse.linalg import spsolve
import robust_laplacian

# ─── GLB I/O ───

COMP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
TCNT = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}

def read_glb(path):
    with open(path, 'rb') as f:
        magic, ver, length = struct.unpack('<III', f.read(12))
        jlen, _ = struct.unpack('<II', f.read(8))
        gltf = json.loads(f.read(jlen).decode('utf-8'))
        blen, _ = struct.unpack('<II', f.read(8))
        buf = f.read(blen)
    return gltf, buf

def read_acc(gltf, buf, idx):
    a = gltf['accessors'][idx]
    bv = gltf['bufferViews'][a['bufferView']]
    dt = COMP[a['componentType']]
    nc = TCNT[a['type']]
    n = a['count']
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    st = bv.get('byteStride', np.dtype(dt).itemsize * nc)
    if st == np.dtype(dt).itemsize * nc:
        arr = np.frombuffer(buf, dtype=dt, count=n * nc, offset=off)
    else:
        arr = np.zeros(n * nc, dtype=dt)
        for i in range(n):
            arr[i * nc:(i + 1) * nc] = np.frombuffer(buf, dtype=dt, count=nc, offset=off + i * st)
    return arr.reshape(n, nc) if nc > 1 else arr

def write_glb(gltf, bin_data, path):
    json_bytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    while len(json_bytes) % 4 != 0:
        json_bytes += b' '
    while len(bin_data) % 4 != 0:
        bin_data += b'\x00'
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack('<II', len(bin_data), 0x004E4942))
        f.write(bin_data)

# ─── Quaternion / Rotation helpers ───

def quat_to_mat3(q):
    """Quaternion (x,y,z,w) → 3x3 rotation matrix."""
    x, y, z, w = q
    return np.array([
        [1 - 2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
        [2*(x*y+z*w), 1 - 2*(x*x+z*z), 2*(y*z-x*w)],
        [2*(x*z-y*w), 2*(y*z+x*w), 1 - 2*(x*x+y*y)]
    ], dtype=np.float64)

def axis_angle_to_mat3(axis, angle_rad):
    """Axis-angle → 3x3 rotation (Rodrigues)."""
    axis = np.asarray(axis, dtype=np.float64)
    axis = axis / np.linalg.norm(axis)
    c, s = np.cos(angle_rad), np.sin(angle_rad)
    K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + s * K + (1 - c) * (K @ K)

def mat4_from_trs(t=None, r=None, s=None):
    """Build 4x4 from glTF TRS."""
    M = np.eye(4, dtype=np.float64)
    if s is not None:
        M[:3, :3] *= np.array(s)
    if r is not None:
        M[:3, :3] = M[:3, :3] @ quat_to_mat3(r) if s is None else np.diag(s) @ quat_to_mat3(r)
        # Correct: Scale * Rotation
        M[:3, :3] = np.diag(s if s is not None else [1,1,1]) @ quat_to_mat3(r)
    if t is not None:
        M[:3, 3] = t
    return M

# ─── Phase 1: Armpit ROI Weight Smoothing ───

def compute_joint_world_positions(gltf, buf, skin):
    """Compute joint world positions from IBM."""
    ibm_raw = read_acc(gltf, buf, skin['inverseBindMatrices']).astype(np.float64)
    ibm = ibm_raw.reshape(-1, 4, 4).transpose(0, 2, 1)  # col-major → row-major
    bone_world = np.linalg.inv(ibm)
    return bone_world[:, :3, 3].astype(np.float32)

def detect_armpit_roi(verts, faces, joint_positions, joint_names, n_joints):
    """
    Auto-detect armpit/groin ROI vertices.
    Strategy: vertices near shoulder joints that have high stretch potential.
    """
    N = len(verts)
    roi_mask = np.zeros(N, dtype=np.float32)  # 0~1 blend mask

    # Find shoulder joints
    shoulder_joints = []
    for i, name in enumerate(joint_names):
        name_l = name.lower()
        if any(k in name_l for k in ['uparm', 'upperarm', 'shoulder', 'clavicle']):
            shoulder_joints.append(i)
        if any(k in name_l for k in ['upleg', 'upperleg', 'hip']):
            shoulder_joints.append(i)

    if not shoulder_joints:
        print("  WARNING: No shoulder/hip joints found by name. Using positional heuristic.")
        # Fallback: use joints at top 30% Y height, outer X
        y_thresh = joint_positions[:, 1].max() * 0.6
        for i in range(n_joints):
            if joint_positions[i, 1] > y_thresh and abs(joint_positions[i, 0]) > 0.05:
                shoulder_joints.append(i)

    print(f"  ROI anchor joints: {[joint_names[j] for j in shoulder_joints[:6]]}")

    # For each anchor joint, mark nearby vertices with distance falloff
    for ji in shoulder_joints:
        jp = joint_positions[ji]
        dists = np.linalg.norm(verts - jp, axis=1)

        # Adaptive radius: based on mesh extent
        mesh_height = verts[:, 1].ptp()
        radius_inner = mesh_height * 0.06  # fully inside ROI
        radius_outer = mesh_height * 0.12  # falloff zone

        inner_mask = dists < radius_inner
        outer_mask = (dists >= radius_inner) & (dists < radius_outer)

        roi_mask[inner_mask] = 1.0
        # Smooth falloff in outer zone
        if outer_mask.any():
            t = (dists[outer_mask] - radius_inner) / (radius_outer - radius_inner)
            roi_mask[outer_mask] = np.maximum(roi_mask[outer_mask], 1.0 - t)

    n_roi = (roi_mask > 0.01).sum()
    print(f"  ROI vertices: {n_roi:,} / {N:,} ({100*n_roi/N:.1f}%)")
    return roi_mask

def phase1_smooth_weights(verts, faces, joints_attr, weights_attr, n_joints,
                          joint_positions, joint_names, roi_mask,
                          n_iters=12, lam=0.5):
    """
    Cotangent Laplacian implicit smoothing on weight arrays, ROI-only.
    Uses robust_laplacian for non-manifold mesh support.
    """
    print("\n=== Phase 1: Armpit Weight Smoothing ===")
    t0 = time.time()
    N = len(verts)

    # Expand to dense weight matrix (N, n_joints)
    W = np.zeros((N, n_joints), dtype=np.float64)
    for i in range(N):
        for k in range(4):
            ji = int(joints_attr[i, k])
            W[i, ji] += weights_attr[i, k]

    W_original = W.copy()

    # Build cotangent Laplacian
    print("  Building cotangent Laplacian...")
    L, M = robust_laplacian.mesh_laplacian(verts.astype(np.float64), faces.astype(np.int32))
    L = csc_matrix(L)
    M = csc_matrix(M)

    # Implicit smoothing: solve (M + λL) w_new = M w_old per bone
    # Only for ROI vertices (others keep original)
    print(f"  Implicit smoothing ({n_iters} iters, λ={lam})...")

    # Find which joints are active in ROI
    roi_verts = np.where(roi_mask > 0.01)[0]
    active_joints = set()
    for vi in roi_verts:
        for k in range(4):
            ji = int(joints_attr[vi, k])
            if weights_attr[vi, k] > 0.001:
                active_joints.add(ji)
    active_joints = sorted(active_joints)
    print(f"  Active joints in ROI: {len(active_joints)}")

    A = M + lam * L

    for iteration in range(n_iters):
        for ji in active_joints:
            rhs = M @ W[:, ji]
            W[:, ji] = spsolve(A, rhs)
            # Clamp to non-negative
            W[:, ji] = np.maximum(W[:, ji], 0)

    # Blend: ROI uses smoothed, outside uses original
    for i in range(N):
        blend = roi_mask[i]
        if blend < 0.01:
            W[i] = W_original[i]
        elif blend < 0.99:
            W[i] = (1 - blend) * W_original[i] + blend * W[i]

    # Re-normalize (partition of unity)
    row_sums = W.sum(axis=1, keepdims=True)
    W = W / np.maximum(row_sums, 1e-10)

    # Top-4 prune
    W_out = np.zeros_like(W)
    for i in range(N):
        t4 = np.argsort(W[i])[-4:][::-1]
        tw = W[i, t4]
        m = tw > 1e-5
        if m.any():
            W_out[i, t4[m]] = tw[m]
        else:
            W_out[i, 0] = 1.0
    row_sums = W_out.sum(axis=1, keepdims=True)
    W_out = W_out / np.maximum(row_sums, 1e-10)

    # Stats
    changed = np.linalg.norm(W_out - W_original, axis=1)
    n_changed = (changed > 0.001).sum()
    print(f"  Changed vertices: {n_changed:,} / {N:,}")
    print(f"  Phase 1 done in {time.time()-t0:.1f}s")

    # Convert back to sparse (joints_idx, weights)
    new_joints = np.zeros((N, 4), dtype=np.uint8)
    new_weights = np.zeros((N, 4), dtype=np.float32)
    for i in range(N):
        t4 = np.argsort(W_out[i])[-4:][::-1]
        for k in range(4):
            if W_out[i, t4[k]] > 1e-6:
                new_joints[i, k] = t4[k]
                new_weights[i, k] = W_out[i, t4[k]]

    return new_joints, new_weights

# ─── Phase 2: Corrective Morph Targets ───

def lbs_pose(verts, joints_attr, weights_attr, bone_transforms):
    """Apply LBS with given bone transforms. bone_transforms: (n_joints, 4, 4)."""
    N = len(verts)
    out = np.zeros((N, 3), dtype=np.float64)
    for i in range(N):
        pos = np.append(verts[i], 1.0)
        for k in range(4):
            ji = int(joints_attr[i, k])
            w = weights_attr[i, k]
            if w > 0.001:
                out[i] += (bone_transforms[ji] @ pos)[:3] * w
    return out.astype(np.float32)

def delta_mush_smooth(verts, faces, n_iters=10, lam=0.5):
    """
    Simplified Delta Mush: Laplacian smooth the posed mesh, preserving detail via tangent-space deltas.
    Returns smoothed vertex positions.
    """
    L, M = robust_laplacian.mesh_laplacian(verts.astype(np.float64), faces.astype(np.int32))
    L = csc_matrix(L)
    M = csc_matrix(M)
    A = M + lam * L

    smoothed = verts.copy().astype(np.float64)
    for _ in range(n_iters):
        for axis in range(3):
            rhs = M @ smoothed[:, axis]
            smoothed[:, axis] = spsolve(A, rhs)

    return smoothed.astype(np.float32)

def compute_rest_pose_transforms(gltf, buf, skin):
    """Compute rest-pose bone transforms (world matrices) from node hierarchy."""
    nodes = gltf['nodes']
    joint_indices = skin['joints']
    n_joints = len(joint_indices)

    # Build world matrices by traversing hierarchy
    def get_local_mat(node):
        if 'matrix' in node:
            return np.array(node['matrix'], dtype=np.float64).reshape(4, 4).T
        M = np.eye(4, dtype=np.float64)
        if 'scale' in node:
            M[:3, :3] = np.diag(node['scale'])
        if 'rotation' in node:
            M[:3, :3] = M[:3, :3] @ quat_to_mat3(node['rotation'])
        if 'translation' in node:
            M[:3, 3] = node['translation']
        return M

    # Find parent map
    parent_of = {}
    for ni, node in enumerate(nodes):
        for c in node.get('children', []):
            parent_of[c] = ni

    def world_mat(ni):
        M = get_local_mat(nodes[ni])
        if ni in parent_of:
            M = world_mat(parent_of[ni]) @ M
        return M

    transforms = np.zeros((n_joints, 4, 4), dtype=np.float64)
    for i, ji in enumerate(joint_indices):
        transforms[i] = world_mat(ji)

    return transforms

def make_posed_transforms(rest_transforms, ibm, joint_idx, axis, angle_deg):
    """
    Create posed bone transforms by rotating one joint.
    Returns skin matrices: posed_world @ ibm for each joint.
    """
    n_joints = len(rest_transforms)
    posed = rest_transforms.copy()

    # Apply rotation to the target joint
    R = np.eye(4, dtype=np.float64)
    R[:3, :3] = axis_angle_to_mat3(axis, np.radians(angle_deg))
    posed[joint_idx] = posed[joint_idx] @ R

    # Compute skin matrices
    skin_mats = np.zeros((n_joints, 4, 4), dtype=np.float64)
    for i in range(n_joints):
        skin_mats[i] = posed[i] @ ibm[i]
    return skin_mats

def phase2_corrective_morphs(verts, faces, joints_attr, weights_attr,
                              gltf, buf, skin, joint_names, roi_mask,
                              joint_world_positions=None):
    """
    Generate corrective morph targets for extreme shoulder poses.
    Uses Delta Mush smoothing to compute "desired shape" at each pose.
    """
    print("\n=== Phase 2: Corrective Morph Targets ===")
    t0 = time.time()

    n_joints = len(skin['joints'])
    ibm_raw = read_acc(gltf, buf, skin['inverseBindMatrices']).astype(np.float64)
    ibm = ibm_raw.reshape(-1, 4, 4).transpose(0, 2, 1)
    joint_positions = joint_world_positions if joint_world_positions is not None else \
        np.linalg.inv(ibm)[:, :3, 3].astype(np.float32)

    rest_transforms = compute_rest_pose_transforms(gltf, buf, skin)

    # Find shoulder joints by POSITION (UniRig uses generic bone_N names)
    # Shoulder = joints at high Y, outer X (left: +X, right: -X)
    jp = joint_positions
    y_range = jp[:, 1].ptp()
    y_top_thresh = jp[:, 1].min() + y_range * 0.65  # top 35%

    upper_joints = [(i, jp[i]) for i in range(n_joints) if jp[i, 1] > y_top_thresh]
    if not upper_joints:
        print("  WARNING: No upper joints found.")
        return []

    # Find left/right arm joints (outermost X in upper body)
    upper_joints.sort(key=lambda x: x[1][0])  # sort by X
    right_shoulder = upper_joints[0]   # most negative X
    left_shoulder = upper_joints[-1]   # most positive X

    print(f"  Left shoulder: {joint_names[left_shoulder[0]]} pos=({left_shoulder[1][0]:+.3f},{left_shoulder[1][1]:+.3f})")
    print(f"  Right shoulder: {joint_names[right_shoulder[0]]} pos=({right_shoulder[1][0]:+.3f},{right_shoulder[1][1]:+.3f})")

    pose_configs = [
        (left_shoulder[0],  joint_names[left_shoulder[0]],  [0, 0, 1], 90),   # L abduction
        (right_shoulder[0], joint_names[right_shoulder[0]], [0, 0, -1], 90),   # R abduction
        (left_shoulder[0],  joint_names[left_shoulder[0]],  [1, 0, 0], 75),   # L flexion
        (right_shoulder[0], joint_names[right_shoulder[0]], [1, 0, 0], 75),   # R flexion
    ]

    print(f"  Generating {len(pose_configs)} corrective targets...")

    morphs = []
    for ji, jname, axis, angle in pose_configs:
        print(f"    {jname} @ {angle}° ({['X','Y','Z'][[1,0,0].index(1) if 1 in axis else 2]})...")

        # 1. Compute LBS result at this pose
        skin_mats = make_posed_transforms(rest_transforms, ibm, ji, axis, angle)
        posed_verts = lbs_pose(verts, joints_attr, weights_attr, skin_mats)

        # 2. Apply Delta Mush smoothing to get "desired" shape
        smoothed = delta_mush_smooth(posed_verts, faces, n_iters=8, lam=0.3)

        # 3. Compute delta (correction) in posed space
        delta_posed = smoothed - posed_verts

        # 4. Mask to ROI only (with falloff)
        for i in range(len(verts)):
            delta_posed[i] *= roi_mask[i]

        # 5. Transform delta back to rest space
        # For LBS: posed_pos = sum(w_k * M_k * rest_pos)
        # Delta in rest space ≈ sum(w_k * inv(M_k)) * delta_posed (approximate)
        # Simpler: since delta is small, just store as-is and apply after LBS
        # glTF morph targets are applied BEFORE skinning, so we need rest-space delta
        # Approximate: inv(blended_transform) * delta
        delta_rest = np.zeros_like(delta_posed)
        for i in range(len(verts)):
            if np.linalg.norm(delta_posed[i]) < 1e-6:
                continue
            # Compute blended transform for this vertex
            M_blend = np.zeros((4, 4), dtype=np.float64)
            for k in range(4):
                jk = int(joints_attr[i, k])
                w = weights_attr[i, k]
                if w > 0.001:
                    M_blend += w * skin_mats[jk]
            # Inverse of rotation part only (translation doesn't affect delta)
            R = M_blend[:3, :3]
            try:
                R_inv = np.linalg.inv(R)
                delta_rest[i] = R_inv @ delta_posed[i]
            except np.linalg.LinAlgError:
                delta_rest[i] = delta_posed[i]

        # Stats
        n_affected = (np.linalg.norm(delta_rest, axis=1) > 0.0001).sum()
        max_disp = np.linalg.norm(delta_rest, axis=1).max()
        print(f"      Affected: {n_affected:,} verts, max displacement: {max_disp:.4f}")

        morphs.append({
            'name': f"{jname}_{angle}deg",
            'delta': delta_rest.astype(np.float32),
        })

    print(f"  Phase 2 done in {time.time()-t0:.1f}s ({len(morphs)} morphs)")
    return morphs

# ─── GLB Rewrite ───

def rewrite_glb_with_fixes(input_path, output_path, new_joints, new_weights, morphs):
    """
    Rewrite the GLB file with:
    1. Updated JOINTS_0 / WEIGHTS_0 (Phase 1)
    2. Morph targets added to the mesh (Phase 2)
    """
    print("\n=== Rewriting GLB ===")

    gltf, buf = read_glb(input_path)
    buf = bytearray(buf)

    prim = gltf['meshes'][0]['primitives'][0]
    attrs = prim['attributes']

    # --- Update JOINTS_0 in-place ---
    j_acc = gltf['accessors'][attrs['JOINTS_0']]
    j_bv = gltf['bufferViews'][j_acc['bufferView']]
    j_off = j_bv.get('byteOffset', 0) + j_acc.get('byteOffset', 0)
    j_bytes = new_joints.tobytes()
    buf[j_off:j_off + len(j_bytes)] = j_bytes
    print(f"  Updated JOINTS_0 ({len(j_bytes)} bytes)")

    # --- Update WEIGHTS_0 in-place ---
    w_acc = gltf['accessors'][attrs['WEIGHTS_0']]
    w_bv = gltf['bufferViews'][w_acc['bufferView']]
    w_off = w_bv.get('byteOffset', 0) + w_acc.get('byteOffset', 0)
    w_bytes = new_weights.tobytes()
    buf[w_off:w_off + len(w_bytes)] = w_bytes
    print(f"  Updated WEIGHTS_0 ({len(w_bytes)} bytes)")

    # --- Add morph targets (append to buffer) ---
    if morphs:
        targets = []
        for morph in morphs:
            delta = morph['delta']
            # Append delta position data
            pad = (4 - len(buf) % 4) % 4
            buf.extend(b'\x00' * pad)
            offset = len(buf)
            delta_bytes = delta.astype(np.float32).tobytes()
            buf.extend(delta_bytes)

            bv_idx = len(gltf['bufferViews'])
            gltf['bufferViews'].append({
                "buffer": 0,
                "byteOffset": offset,
                "byteLength": len(delta_bytes),
            })

            acc_idx = len(gltf['accessors'])
            gltf['accessors'].append({
                "bufferView": bv_idx,
                "componentType": 5126,
                "count": len(delta),
                "type": "VEC3",
                "min": delta.min(axis=0).tolist(),
                "max": delta.max(axis=0).tolist(),
            })

            targets.append({"POSITION": acc_idx})

        prim['targets'] = targets

        # Add target names
        mesh = gltf['meshes'][0]
        mesh['extras'] = {"targetNames": [m['name'] for m in morphs]}

        # Default weights = 0 (all off at rest)
        mesh['weights'] = [0.0] * len(morphs)

        print(f"  Added {len(morphs)} morph targets")

    # Update buffer size
    gltf['buffers'][0]['byteLength'] = len(buf)

    write_glb(gltf, bytes(buf), output_path)
    print(f"  Output: {output_path} ({os.path.getsize(output_path) / 1024:.0f} KB)")

# ─── Main ───

def main():
    input_path = sys.argv[1] if len(sys.argv) > 1 else \
        r'C:\Users\SSAFY\Downloads\rigged_output.glb'
    output_path = sys.argv[2] if len(sys.argv) > 2 else \
        r'C:\Users\SSAFY\Downloads\rigged_fixed.glb'

    print("=" * 60)
    print("  Rigging Quality Fix (Phase 1 + Phase 2)")
    print("=" * 60)

    # Load
    print("\nLoading GLB...")
    gltf, buf = read_glb(input_path)
    prim = gltf['meshes'][0]['primitives'][0]
    attrs = prim['attributes']

    verts = read_acc(gltf, buf, attrs['POSITION']).copy()
    faces_raw = read_acc(gltf, buf, prim['indices']) if prim.get('indices') else None
    faces = faces_raw.reshape(-1, 3).astype(np.int32) if faces_raw is not None else None
    joints_attr = read_acc(gltf, buf, attrs['JOINTS_0']).copy()
    weights_attr = read_acc(gltf, buf, attrs['WEIGHTS_0']).copy()

    skin = gltf['skins'][0]
    n_joints = len(skin['joints'])
    joint_names = [gltf['nodes'][j].get('name', f'bone_{i}') for i, j in enumerate(skin['joints'])]

    print(f"  Vertices: {len(verts):,}, Joints: {n_joints}, Faces: {len(faces):,}")

    # Joint world positions
    joint_positions = compute_joint_world_positions(gltf, buf, skin)

    # Detect ROI
    print("\nDetecting armpit/groin ROI...")
    roi_mask = detect_armpit_roi(verts, faces, joint_positions, joint_names, n_joints)

    # Phase 1: Weight smoothing
    new_joints, new_weights = phase1_smooth_weights(
        verts, faces, joints_attr, weights_attr, n_joints,
        joint_positions, joint_names, roi_mask,
        n_iters=12, lam=0.5
    )

    # Phase 2: Corrective morphs
    morphs = phase2_corrective_morphs(
        verts, faces, new_joints, new_weights,
        gltf, buf, skin, joint_names, roi_mask,
        joint_world_positions=joint_positions
    )

    # Rewrite GLB
    rewrite_glb_with_fixes(input_path, output_path, new_joints, new_weights, morphs)

    print("\nDone!")
    print(f"  Input:  {input_path}")
    print(f"  Output: {output_path}")
    print(f"  Phase 1: Cotangent Laplacian weight smoothing (12 iters, λ=0.5)")
    print(f"  Phase 2: {len(morphs)} corrective morph targets (Delta Mush bake)")

if __name__ == '__main__':
    main()
