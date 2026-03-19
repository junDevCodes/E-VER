"""
Clothing Mask Phase 1: Skeleton weight-based vertex color alpha.

Reads UniRig rigged GLB → adds COLOR_0 with alpha mask → outputs GLB.
Upper body clothing bones → alpha=1 (visible)
Head/legs/hands/feet bones → alpha=0 (invisible)
Boundary → alpha=1 (conservative: keep when in doubt)

Uses alphaMode: "MASK" + alphaCutoff: 0.5 (no depth sorting issues)
"""
import json, struct, sys, os
import numpy as np

def read_glb(path):
    with open(path, 'rb') as f:
        struct.unpack('<III', f.read(12))
        cl, _ = struct.unpack('<II', f.read(8))
        gltf = json.loads(f.read(cl).decode('utf-8'))
        cl2, _ = struct.unpack('<II', f.read(8))
        buf = f.read(cl2)
    return gltf, buf

def read_acc(gltf, buf, idx):
    a = gltf['accessors'][idx]
    bv = gltf['bufferViews'][a['bufferView']]
    dt = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a['componentType']]
    nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    n = a['count']
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    d = np.frombuffer(buf, dtype=dt, count=n * nc, offset=off)
    return d.reshape(n, nc) if nc > 1 else d

def main():
    input_path = sys.argv[1] if len(sys.argv) > 1 else r'C:\Users\SSAFY\Downloads\rigged_output.glb'
    output_path = sys.argv[2] if len(sys.argv) > 2 else r'C:\Users\SSAFY\Downloads\rigged_clothing.glb'

    print("=== Clothing Mask (Skeleton Weight Phase 1) ===")

    gltf, buf = read_glb(input_path)
    buf = bytearray(bytes(buf))  # detach from numpy views

    prim = gltf['meshes'][0]['primitives'][0]
    attrs = prim['attributes']
    verts = read_acc(gltf, buf, attrs['POSITION'])
    joints = read_acc(gltf, buf, attrs['JOINTS_0'])
    weights = read_acc(gltf, buf, attrs['WEIGHTS_0'])

    skin = gltf['skins'][0]
    n_joints = len(skin['joints'])
    joint_names = [gltf['nodes'][j].get('name', f'bone_{i}') for i, j in enumerate(skin['joints'])]

    N = len(verts)
    print(f"  Vertices: {N:,}, Joints: {n_joints}")

    # ── Bone classification from KNOWN UniRig 52-bone structure ──
    # Verified from bone position analysis:
    #   0=root, 1=spine_lo, 2=spine_up, 3=chest
    #   4=neck, 5=head
    #   6=L_clavicle, 7=L_shoulder, 8=L_elbow, 9=L_wrist, 10-24=L_fingers
    #   25=R_clavicle, 26=R_shoulder, 27=R_elbow, 28=R_wrist, 29-43=R_fingers
    #   44=L_hip, 45=L_knee, 46=L_ankle, 47=L_toe
    #   48=R_hip, 49=R_knee, 50=R_ankle, 51=R_toe

    KEEP = 1
    HIDE = 0

    # Upper body clothing: spine + chest + clavicles + shoulders
    # bone_0 (root) handled separately with Y-position filter
    KEEP_BONES = {1, 2, 3, 6, 7, 25, 26}
    MIXED_BONES = {0}  # root: KEEP above waist, HIDE below

    bone_class = np.array([KEEP if i in KEEP_BONES else HIDE for i in range(n_joints)])

    print("\n  Bone classification:")
    for i in range(n_joints):
        label = "KEEP" if bone_class[i] == KEEP else "HIDE"
        print(f"    {i:2d} {joint_names[i]:15s} → {label}")

    keep_bones = set(np.where(bone_class == KEEP)[0])
    hide_bones = set(np.where(bone_class == HIDE)[0])
    print(f"\n  KEEP: {len(keep_bones)} bones, HIDE: {len(hide_bones)} bones")

    # ── Per-vertex alpha from bone weights ──
    alpha = np.zeros(N, dtype=np.float32)

    # Y threshold for root bone: shirt bottom ≈ mid-body
    y_vals = verts[:, 1]
    y_mid = (y_vals.min() + y_vals.max()) / 2
    # Waist line: slightly below center (shirts hang below waist)
    waist_y = y_mid - (y_vals.max() - y_vals.min()) * 0.05

    mixed_bones = set(MIXED_BONES)

    for i in range(N):
        keep_w = 0.0
        hide_w = 0.0
        mixed_w = 0.0
        for k in range(4):
            ji = int(joints[i, k])
            w = float(weights[i, k])
            if ji in keep_bones:
                keep_w += w
            elif ji in mixed_bones:
                mixed_w += w
            elif ji in hide_bones:
                hide_w += w

        # Mixed bone (root): keep if above waist, hide if below
        if mixed_w > 0:
            if y_vals[i] > waist_y:
                keep_w += mixed_w  # shirt bottom area
            else:
                hide_w += mixed_w  # pants area

        # Decision
        if keep_w >= 0.5:
            alpha[i] = 1.0
        elif hide_w >= 0.5:
            alpha[i] = 0.0
        else:
            alpha[i] = 1.0 if keep_w > hide_w else 0.0

    # ── Boundary smoothing via mesh adjacency ──
    # Build adjacency from faces, then do majority voting rounds
    # to smooth the jagged bone-weight boundary
    faces = read_acc(gltf, buf, prim['indices']).reshape(-1, 3).astype(np.int32) if prim.get('indices') else None

    if faces is not None:
        print("\n  Smoothing boundary (adjacency voting)...")
        # Build adjacency: co-located vertex groups share neighbors
        # First, group by position
        eps = 1e-4
        pos_keys = np.round(verts / eps).astype(np.int64)
        key_hash = pos_keys[:, 0] * 10000000000 + pos_keys[:, 1] * 100000 + pos_keys[:, 2]
        _, inverse = np.unique(key_hash, return_inverse=True)

        # Build adjacency on position groups (not individual vertices)
        from collections import defaultdict
        group_adj = defaultdict(set)
        for f in faces:
            g0, g1, g2 = inverse[f[0]], inverse[f[1]], inverse[f[2]]
            group_adj[g0].add(g1); group_adj[g0].add(g2)
            group_adj[g1].add(g0); group_adj[g1].add(g2)
            group_adj[g2].add(g0); group_adj[g2].add(g1)

        # Group alpha: average alpha of co-located vertices
        n_groups = inverse.max() + 1
        group_alpha = np.zeros(n_groups)
        group_count = np.zeros(n_groups)
        np.add.at(group_alpha, inverse, alpha)
        np.add.at(group_count, inverse, 1)
        group_alpha /= np.maximum(group_count, 1)
        group_alpha = (group_alpha > 0.5).astype(np.float32)

        # Majority voting: 5 rounds
        for round_i in range(5):
            new_alpha = group_alpha.copy()
            for g in range(n_groups):
                if g not in group_adj:
                    continue
                neighbors = list(group_adj[g])
                if not neighbors:
                    continue
                # Include self + neighbors
                all_vals = [group_alpha[g]] + [group_alpha[n] for n in neighbors]
                keep_count = sum(1 for v in all_vals if v > 0.5)
                hide_count = len(all_vals) - keep_count
                # Supermajority needed to change state (conservative)
                if keep_count > hide_count * 2:
                    new_alpha[g] = 1.0
                elif hide_count > keep_count * 2:
                    new_alpha[g] = 0.0
                # else: keep current state
            group_alpha = new_alpha

        # Map back to vertices
        alpha = group_alpha[inverse]

    n_visible = (alpha > 0.5).sum()
    n_hidden = (alpha < 0.5).sum()
    print(f"\n  Visible: {n_visible:,} ({100*n_visible/N:.1f}%)")
    print(f"  Hidden:  {n_hidden:,} ({100*n_hidden/N:.1f}%)")

    # ── Write COLOR_0 attribute ──
    # VEC4 UNSIGNED_BYTE normalized: [R=255, G=255, B=255, A=0 or 255]
    colors = np.ones((N, 4), dtype=np.uint8) * 255
    colors[:, 3] = (alpha * 255).astype(np.uint8)

    color_bytes = colors.tobytes()

    # Detach buffer from any numpy views before extending
    buf = bytearray(bytes(buf))

    # Append to buffer
    pad = (4 - len(buf) % 4) % 4
    buf.extend(b'\x00' * pad)
    color_offset = len(buf)
    buf.extend(color_bytes)

    # Add bufferView
    bv_idx = len(gltf['bufferViews'])
    gltf['bufferViews'].append({
        "buffer": 0,
        "byteOffset": color_offset,
        "byteLength": len(color_bytes),
        "target": 34962,  # ARRAY_BUFFER
    })

    # Add accessor
    acc_idx = len(gltf['accessors'])
    gltf['accessors'].append({
        "bufferView": bv_idx,
        "componentType": 5121,  # UNSIGNED_BYTE
        "count": N,
        "type": "VEC4",
        "normalized": True,
    })

    # Set COLOR_0 on primitive
    prim['attributes']['COLOR_0'] = acc_idx

    # Set material: alphaMode MASK + alphaCutoff 0.5
    if gltf.get('materials'):
        mat = gltf['materials'][0]
        mat['alphaMode'] = 'MASK'
        mat['alphaCutoff'] = 0.5
        mat['doubleSided'] = True

    # Update buffer size
    gltf['buffers'][0]['byteLength'] = len(buf)

    # Write GLB
    jb = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    while len(jb) % 4: jb += b' '
    bd = bytes(buf)
    while len(bd) % 4: bd += b'\x00'
    total = 12 + 8 + len(jb) + 8 + len(bd)
    with open(output_path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(jb), 0x4E4F534A))
        f.write(jb)
        f.write(struct.pack('<II', len(bd), 0x004E4942))
        f.write(bd)

    print(f"\n  Output: {output_path} ({os.path.getsize(output_path)/1024:.0f} KB)")
    print("  Done!")

if __name__ == '__main__':
    main()
