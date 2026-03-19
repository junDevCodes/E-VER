"""
Weight Transfer v2: SAM3D Body skeleton → Clothing mesh
Adapted from S14P21M104 production pipeline (weight_transfer.py v5 + RSWT).

Key improvements over v1:
- Arm-span alignment instead of height ratio
- PCA sleeve detection + body arm rotation to match clothing pose
- BFS segmentation (torso/left_sleeve/right_sleeve) + soft joint whitelisting
- Laplacian smoothing (8 iters)
- body_world wrapper node for correct IBM bind-space
"""
import json, struct, sys, os
import numpy as np
from scipy.spatial import cKDTree
from collections import deque

# ─── GLB I/O ───

def read_glb(path):
    with open(path, 'rb') as f:
        magic, ver, length = struct.unpack('<III', f.read(12))
        jlen, _ = struct.unpack('<II', f.read(8))
        gltf = json.loads(f.read(jlen).decode('utf-8'))
        blen, _ = struct.unpack('<II', f.read(8))
        buf = f.read(blen)
    return gltf, buf

COMP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
TCNT = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}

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
    bin_pad = bin_data
    while len(bin_pad) % 4 != 0:
        bin_pad += b'\x00'
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_pad)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack('<II', len(bin_pad), 0x004E4942))
        f.write(bin_pad)

# ─── Joint Region Definitions (rigged_avatar.glb ordering) ───

TORSO_JOINTS = list(range(0, 1)) + list(range(33, 37)) + list(range(109, 126))
LEFT_ARM_JOINTS = list(range(73, 109))
RIGHT_ARM_JOINTS = list(range(37, 73))
LEFT_LEG_JOINTS = list(range(1, 17))
RIGHT_LEG_JOINTS = list(range(17, 33))
J_L_UPARM = 74
J_R_UPARM = 38
J_C_HEAD = 112

# ─── Geometry Utilities ───

def calc_normals(v, f):
    n = np.zeros_like(v, dtype=np.float32)
    for face in f:
        fn = np.cross(v[face[1]] - v[face[0]], v[face[2]] - v[face[0]])
        n[face[0]] += fn
        n[face[1]] += fn
        n[face[2]] += fn
    l = np.linalg.norm(n, axis=1, keepdims=True)
    return n / np.maximum(l, 1e-8)

def build_adj(faces, nv):
    adj = [[] for _ in range(nv)]
    seen = [set() for _ in range(nv)]
    for f in faces:
        for i in range(len(f)):
            for j in range(i + 1, len(f)):
                a, b = int(f[i]), int(f[j])
                if b not in seen[a]:
                    seen[a].add(b)
                    seen[b].add(a)
                    adj[a].append(b)
                    adj[b].append(a)
    return adj

def lap_smooth(W, adj, iters, alpha):
    for _ in range(iters):
        Wn = W.copy()
        for i in range(len(W)):
            if adj[i]:
                Wn[i] = (1 - alpha) * W[i] + alpha * np.mean(W[adj[i]], axis=0)
        rs = Wn.sum(1, keepdims=True)
        W = Wn / np.maximum(rs, 1e-8)
    return W

# ─── Arm Pose Matching ───

def rotation_between(v1, v2):
    v1 = v1 / np.linalg.norm(v1)
    v2 = v2 / np.linalg.norm(v2)
    cross = np.cross(v1, v2)
    sin_a = np.linalg.norm(cross)
    cos_a = np.dot(v1, v2)
    if sin_a < 1e-6:
        return np.eye(3)
    axis = cross / sin_a
    K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + sin_a * K + (1 - cos_a) * (K @ K)

def detect_sleeve_dir(cloth_v, shoulder_pos, sign):
    if sign > 0:
        arm_verts = cloth_v[cloth_v[:, 0] > shoulder_pos[0] + 0.1]
        if len(arm_verts) < 20:
            arm_verts = cloth_v[cloth_v[:, 0] > 0]
        thresh = np.percentile(arm_verts[:, 0], 95)
        tips = arm_verts[arm_verts[:, 0] >= thresh]
    else:
        arm_verts = cloth_v[cloth_v[:, 0] < shoulder_pos[0] - 0.1]
        if len(arm_verts) < 20:
            arm_verts = cloth_v[cloth_v[:, 0] < 0]
        thresh = np.percentile(arm_verts[:, 0], 5)
        tips = arm_verts[arm_verts[:, 0] <= thresh]
    tip_center = tips.mean(axis=0)
    d = tip_center - shoulder_pos
    return d / max(np.linalg.norm(d), 1e-8)

def body_arm_direction(bone_pos, arm_joints, shoulder_idx):
    pivot = bone_pos[shoulder_idx]
    arm_bp = bone_pos[arm_joints]
    dists = np.linalg.norm(arm_bp - pivot, axis=1)
    far_idx = np.argsort(dists)[-min(3, len(arm_bp)):]
    tip = arm_bp[far_idx].mean(axis=0)
    d = tip - pivot
    return d / np.linalg.norm(d)

def pose_match_arms(body_v, body_W, bone_pos, cloth_v):
    modified = body_v.copy()
    for name, arm_joints, j_shoulder, sign in [
        ("Left", LEFT_ARM_JOINTS, J_L_UPARM, +1),
        ("Right", RIGHT_ARM_JOINTS, J_R_UPARM, -1),
    ]:
        pivot = bone_pos[j_shoulder]
        sleeve_dir = detect_sleeve_dir(cloth_v, pivot, sign)
        body_dir = body_arm_direction(bone_pos, arm_joints, j_shoulder)
        R = rotation_between(body_dir, sleeve_dir)
        angle = np.degrees(np.arccos(np.clip(np.dot(body_dir, sleeve_dir), -1, 1)))
        print(f"    {name}: body→sleeve = {angle:.1f} deg")

        arm_mask = np.zeros(body_W.shape[1], dtype=bool)
        arm_mask[arm_joints] = True
        arm_w = body_W[:, arm_mask].sum(axis=1)
        for i in range(len(body_v)):
            w = arm_w[i]
            if w < 0.05:
                continue
            blend = min(w, 1.0)
            off = body_v[i] - pivot
            rotated = R @ off
            modified[i] = pivot + (1 - blend) * off + blend * rotated
    return modified

# ─── Alignment ───

def align_clothing(cloth_v, body_v, bone_pos):
    a = cloth_v.copy()
    body_ext = body_v.max(0) - body_v.min(0)
    body_center = (body_v.min(0) + body_v.max(0)) / 2
    shoulder_y = (bone_pos[J_L_UPARM, 1] + bone_pos[J_R_UPARM, 1]) / 2
    cloth_ext = a.max(0) - a.min(0)

    a -= (a.min(0) + a.max(0)) / 2
    scale = body_ext[0] / cloth_ext[0] * 0.90
    a *= scale
    print(f"    Scale: {scale:.3f} (arm span * 0.90)")

    l_shoulder_x = bone_pos[J_L_UPARM, 0]
    near_shoulder = a[(np.abs(a[:, 0] - l_shoulder_x) < 0.06) |
                      (np.abs(a[:, 0] + l_shoulder_x) < 0.06)]
    if len(near_shoulder) > 20:
        cloth_shoulder_y = np.percentile(near_shoulder[:, 1], 95)
    else:
        cloth_shoulder_y = np.percentile(a[:, 1], 85)

    a[:, 0] += body_center[0]
    a[:, 1] += shoulder_y - cloth_shoulder_y
    a[:, 2] += body_center[2]
    print(f"    Aligned: X[{a[:, 0].min():.3f},{a[:, 0].max():.3f}] Y[{a[:, 1].min():.3f},{a[:, 1].max():.3f}]")
    return a.astype(np.float32)

# ─── Segmentation ───

def segment_clothing(cloth_v, cloth_f, bone_pos):
    N = len(cloth_v)
    adj = [set() for _ in range(N)]
    for f in cloth_f:
        adj[int(f[0])].add(int(f[1]))
        adj[int(f[0])].add(int(f[2]))
        adj[int(f[1])].add(int(f[0]))
        adj[int(f[1])].add(int(f[2]))
        adj[int(f[2])].add(int(f[0]))
        adj[int(f[2])].add(int(f[1]))

    shoulder_y = (bone_pos[J_L_UPARM, 1] + bone_pos[J_R_UPARM, 1]) / 2
    shoulder_half_x = abs(bone_pos[J_L_UPARM, 0])
    SEED_Y_MIN = shoulder_y - 0.15
    SEED_Y_MAX = shoulder_y + 0.15
    SEED_X = shoulder_half_x * 1.2
    STOP_X = shoulder_half_x * 0.7

    left_seeds, right_seeds = set(), set()
    for i in range(N):
        if SEED_Y_MIN < cloth_v[i, 1] < SEED_Y_MAX:
            if cloth_v[i, 0] > SEED_X:
                left_seeds.add(i)
            elif cloth_v[i, 0] < -SEED_X:
                right_seeds.add(i)

    def bfs(seeds, sign):
        visited = set(seeds)
        queue = deque(seeds)
        while queue:
            vi = queue.popleft()
            for ni in adj[vi]:
                if ni in visited:
                    continue
                if abs(cloth_v[ni, 0]) < STOP_X:
                    continue
                if sign > 0 and cloth_v[ni, 0] < -0.02:
                    continue
                if sign < 0 and cloth_v[ni, 0] > 0.02:
                    continue
                visited.add(ni)
                queue.append(ni)
        return visited

    left_sleeve = bfs(left_seeds, +1)
    right_sleeve = bfs(right_seeds, -1)
    torso = set(range(N)) - left_sleeve - right_sleeve
    print(f"    Segments: L={len(left_sleeve)} R={len(right_sleeve)} T={len(torso)}")
    return left_sleeve, right_sleeve, torso

# ─── Weight Transfer ───

def transfer_weights(body_v, body_W, cloth_v, cloth_f, bone_pos, num_joints, segments):
    N = len(cloth_v)
    adj_list = build_adj(cloth_f, N)
    left_sleeve, right_sleeve, torso = segments

    # Soft whitelists
    whitelist = {}
    for vi in left_sleeve:
        whitelist[vi] = set(LEFT_ARM_JOINTS + TORSO_JOINTS)
    for vi in right_sleeve:
        whitelist[vi] = set(RIGHT_ARM_JOINTS + TORSO_JOINTS)
    for vi in torso:
        whitelist[vi] = set(TORSO_JOINTS + LEFT_LEG_JOINTS + RIGHT_LEG_JOINTS +
                            LEFT_ARM_JOINTS[:5] + RIGHT_ARM_JOINTS[:5])

    # KD-tree transfer
    print("    KDTree (k=16, dist<0.30)...")
    tree = cKDTree(body_v)
    dist, idx = tree.query(cloth_v, k=16)

    W = np.zeros((N, num_joints), np.float32)
    confident = np.zeros(N, dtype=bool)

    for i in range(N):
        tw = 0.0
        for j in range(16):
            d = dist[i][j]
            if d > 0.30:
                continue
            w = 1.0 / (d + 0.01) ** 2
            tw += w
            W[i] += body_W[idx[i][j]] * w
        if tw > 0:
            W[i] /= tw
            wl = whitelist.get(i)
            if wl is not None:
                for ji in range(num_joints):
                    if ji not in wl:
                        W[i, ji] *= 0.1
                s = W[i].sum()
                if s > 1e-6:
                    W[i] /= s
            confident[i] = True

    print(f"    Confident: {confident.sum()}/{N} ({100 * confident.sum() / N:.1f}%)")

    # BFS inpainting
    print("    Inpainting...")
    for iteration in range(50):
        newly = 0
        Wn = W.copy()
        for i in range(N):
            if confident[i]:
                continue
            conf_n = [n for n in adj_list[i] if confident[n]]
            if not conf_n:
                continue
            avg = np.mean(W[conf_n], axis=0)
            s = avg.sum()
            if s > 1e-6:
                Wn[i] = avg / s
                confident[i] = True
                newly += 1
        W = Wn
        if newly == 0:
            break

    # Fallback
    remaining = (~confident).sum()
    if remaining > 0:
        print(f"    Fallback: {remaining} vertices")
        for i in range(N):
            if confident[i]:
                continue
            tw = 0.0
            for j in range(min(8, 16)):
                d = dist[i][j]
                w = 1.0 / (d + 0.05) ** 2
                tw += w
                W[i] += body_W[idx[i][j]] * w
            if tw > 0:
                W[i] /= tw
            else:
                W[i, 0] = 1.0

    # Laplacian smoothing
    print("    Smoothing (8 iters, alpha=0.5)...")
    W = lap_smooth(W, adj_list, 8, 0.5)

    # Top-4 clamp + normalize
    Ws = np.zeros_like(W)
    for i in range(N):
        t4 = np.argsort(W[i])[-4:][::-1]
        tw = W[i, t4]
        m = tw > 1e-4
        if m.any():
            Ws[i, t4[m]] = tw[m]
        else:
            Ws[i, 0] = 1.0
    rs = Ws.sum(1, keepdims=True)
    Ws /= np.maximum(rs, 1e-8)
    return Ws

# ─── GLB Construction ───

def add_buffer_view(gltf, offset, length, target=None):
    bv = {"buffer": 0, "byteOffset": offset, "byteLength": length}
    if target:
        bv["target"] = target
    gltf['bufferViews'].append(bv)
    return len(gltf['bufferViews']) - 1

def add_accessor(gltf, bv_idx, byte_offset, comp_type, count, acc_type, min_val=None, max_val=None):
    a = {"bufferView": bv_idx, "byteOffset": byte_offset,
         "componentType": comp_type, "count": count, "type": acc_type}
    if min_val is not None:
        a["min"] = min_val
    if max_val is not None:
        a["max"] = max_val
    gltf['accessors'].append(a)
    return len(gltf['accessors']) - 1

# ─── Main ───

def main():
    body_path = sys.argv[1] if len(sys.argv) > 1 else \
        r'C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference\test_output\render\rigged_avatar.glb'
    cloth_path = sys.argv[2] if len(sys.argv) > 2 else \
        r'C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference\test_output\render\decimated_clothing_v4.glb'
    out_path = sys.argv[3] if len(sys.argv) > 3 else \
        r'C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference\test_output\render\rigged_clothing_wt.glb'

    print("=== Weight Transfer v2 ===")

    # ── 1. Load body ──
    print("\n[1] Loading body...")
    bg, bb = read_glb(body_path)
    bprim = bg['meshes'][0]['primitives'][0]
    battrs = bprim['attributes']
    body_v = read_acc(bg, bb, battrs['POSITION']).copy()
    body_j = read_acc(bg, bb, battrs['JOINTS_0'])
    body_w = read_acc(bg, bb, battrs['WEIGHTS_0'])
    body_f = read_acc(bg, bb, bprim['indices']).reshape(-1, 3) if bprim.get('indices') is not None else None

    skin = bg['skins'][0]
    n_joints = len(skin['joints'])
    ibm_raw = read_acc(bg, bb, skin['inverseBindMatrices']).astype(np.float32)
    ibm = ibm_raw.reshape(n_joints, 4, 4)

    # Expand body weights to dense (N, n_joints)
    body_W = np.zeros((len(body_v), n_joints), np.float32)
    for i in range(len(body_v)):
        for k in range(4):
            ji = int(body_j[i, k])
            body_W[i, ji] += body_w[i, k]

    # Bone positions from IBM (column-major → row-major → inv → position)
    ibm_rm = ibm_raw.reshape(n_joints, 4, 4).transpose(0, 2, 1)
    bone_world = np.linalg.inv(ibm_rm)
    bone_pos = bone_world[:, :3, 3].astype(np.float32)
    joint_names = [bg['nodes'][j].get('name', '') for j in skin['joints']]

    print(f"  {len(body_v):,} verts, {n_joints} joints")
    print(f"  l_uparm[{J_L_UPARM}]: ({bone_pos[J_L_UPARM, 0]:+.3f},{bone_pos[J_L_UPARM, 1]:+.3f},{bone_pos[J_L_UPARM, 2]:+.3f})")
    print(f"  r_uparm[{J_R_UPARM}]: ({bone_pos[J_R_UPARM, 0]:+.3f},{bone_pos[J_R_UPARM, 1]:+.3f},{bone_pos[J_R_UPARM, 2]:+.3f})")

    # ── 2. Load clothing ──
    print("\n[2] Loading clothing...")
    cg, cb = read_glb(cloth_path)
    cprim = cg['meshes'][0]['primitives'][0]
    cattrs = cprim['attributes']
    cloth_v_orig = read_acc(cg, cb, cattrs['POSITION']).copy()
    cloth_norm = read_acc(cg, cb, cattrs['NORMAL']).copy() if 'NORMAL' in cattrs else None
    cloth_uv = read_acc(cg, cb, cattrs['TEXCOORD_0']).copy() if 'TEXCOORD_0' in cattrs else None
    cloth_indices = read_acc(cg, cb, cprim['indices']).copy() if cprim.get('indices') is not None else None
    cloth_f = cloth_indices.reshape(-1, 3) if cloth_indices is not None else None

    # Extract texture
    cloth_images_data = []
    if cg.get('images'):
        for img in cg['images']:
            if 'bufferView' in img:
                ibv = cg['bufferViews'][img['bufferView']]
                cloth_images_data.append(cb[ibv.get('byteOffset', 0):ibv.get('byteOffset', 0) + ibv['byteLength']])

    n_cloth = len(cloth_v_orig)
    print(f"  {n_cloth:,} verts")

    # ── 3. Align ──
    print("\n[3] Aligning clothing to body...")
    cloth_v = align_clothing(cloth_v_orig, body_v, bone_pos)

    # ── 4. Segment + Arm Pose Match ──
    print("\n[4] Segmenting + arm pose matching...")
    segments = segment_clothing(cloth_v, cloth_f, bone_pos)
    print("  Rotating body arms to match sleeve angles...")
    body_v_posed = pose_match_arms(body_v, body_W, bone_pos, cloth_v)

    # ── 5. Transfer weights ──
    print("\n[5] Transferring weights...")
    cw = transfer_weights(body_v_posed, body_W, cloth_v, cloth_f, bone_pos, n_joints, segments)

    active = (cw > 0.01).sum(1)
    print(f"    Active joints: min={active.min()} avg={active.mean():.1f} max={active.max()}")
    unique_j = np.unique(np.where(cw > 0.01)[1])
    print(f"    Joint coverage: {len(unique_j)}/{n_joints}")

    # ── 6. Build output GLB ──
    print("\n[6] Building GLB...")

    bin_parts = []
    bin_offset = 0

    def append_data(data_bytes):
        nonlocal bin_offset
        pad = (4 - len(data_bytes) % 4) % 4
        padded = data_bytes + b'\x00' * pad
        bin_parts.append(padded)
        offset = bin_offset
        bin_offset += len(padded)
        return offset, len(data_bytes)

    out_gltf = {
        "asset": {"version": "2.0", "generator": "weight_transfer_v2.py"},
        "scene": 0, "scenes": [{"nodes": []}],
        "nodes": [], "meshes": [], "skins": [],
        "accessors": [], "bufferViews": [], "buffers": [],
        "materials": [], "textures": [], "images": [], "samplers": [],
    }

    # ── Skeleton nodes ──
    body_joint_node_indices = skin['joints']
    body_nodes = bg['nodes']

    # Find body_world wrapper
    body_world_node = None
    root_joint_body_idx = body_joint_node_indices[0]
    for ni, node in enumerate(body_nodes):
        if 'children' in node and root_joint_body_idx in node['children']:
            if ni not in body_joint_node_indices:
                body_world_node = node
                print(f"  Found body_world: {node.get('name', 'unnamed')}")
                break

    ARMATURE_IDX = 0
    MESH_IDX = 1
    JOINT_OFFSET = 2
    node_map = {}

    joint_nodes_out = []
    for i, bni in enumerate(body_joint_node_indices):
        bn = body_nodes[bni]
        out_node = {"name": bn.get("name", f"joint_{i}")}
        for key in ["translation", "rotation", "scale", "matrix"]:
            if key in bn:
                out_node[key] = bn[key]
        node_map[bni] = i + JOINT_OFFSET
        joint_nodes_out.append(out_node)

    for i, bni in enumerate(body_joint_node_indices):
        bn = body_nodes[bni]
        if "children" in bn:
            children = [node_map[c] for c in bn["children"] if c in node_map]
            if children:
                joint_nodes_out[i]["children"] = children

    all_children = set()
    for i, bni in enumerate(body_joint_node_indices):
        bn = body_nodes[bni]
        if "children" in bn:
            for c in bn["children"]:
                if c in node_map:
                    all_children.add(node_map[c])
    root_joints = [i + JOINT_OFFSET for i in range(n_joints) if (i + JOINT_OFFSET) not in all_children]

    # Armature node with body_world transform
    armature_node = {"name": "Armature", "children": [MESH_IDX] + root_joints}
    if body_world_node:
        for key in ["rotation", "scale", "translation"]:
            if key in body_world_node:
                armature_node[key] = body_world_node[key]

    mesh_node = {"name": "ClothMesh", "mesh": 0, "skin": 0}
    out_gltf['nodes'] = [armature_node, mesh_node] + joint_nodes_out
    out_gltf['scenes'][0]['nodes'] = [ARMATURE_IDX]

    # ── Skin ──
    ibm_bytes = ibm.astype(np.float32).tobytes()
    ibm_off, ibm_len = append_data(ibm_bytes)
    ibm_bv = add_buffer_view(out_gltf, ibm_off, ibm_len)
    ibm_acc = add_accessor(out_gltf, ibm_bv, 0, 5126, n_joints, "MAT4")

    joint_node_indices = list(range(JOINT_OFFSET, JOINT_OFFSET + n_joints))
    out_gltf['skins'].append({
        "inverseBindMatrices": ibm_acc,
        "joints": joint_node_indices,
        "skeleton": root_joints[0] if root_joints else JOINT_OFFSET,
        "name": "SAM3DBody_Skeleton"
    })

    # ── Mesh data ──
    pos_bytes = cloth_v.astype(np.float32).tobytes()
    pos_off, pos_len = append_data(pos_bytes)
    pos_bv = add_buffer_view(out_gltf, pos_off, pos_len, target=34962)
    pos_acc = add_accessor(out_gltf, pos_bv, 0, 5126, n_cloth, "VEC3",
                           cloth_v.min(0).tolist(), cloth_v.max(0).tolist())
    prim_attrs = {"POSITION": pos_acc}

    if cloth_norm is not None:
        n_bytes = cloth_norm.astype(np.float32).tobytes()
        n_off, n_len = append_data(n_bytes)
        n_bv = add_buffer_view(out_gltf, n_off, n_len, target=34962)
        prim_attrs["NORMAL"] = add_accessor(out_gltf, n_bv, 0, 5126, n_cloth, "VEC3")

    if cloth_uv is not None:
        u_bytes = cloth_uv.astype(np.float32).tobytes()
        u_off, u_len = append_data(u_bytes)
        u_bv = add_buffer_view(out_gltf, u_off, u_len, target=34962)
        prim_attrs["TEXCOORD_0"] = add_accessor(out_gltf, u_bv, 0, 5126, n_cloth, "VEC2")

    # JOINTS_0 + WEIGHTS_0 from cw (dense → top4 sparse)
    ja = np.zeros((n_cloth, 4), np.uint8)
    wa = np.zeros((n_cloth, 4), np.float32)
    for i in range(n_cloth):
        t4 = np.argsort(cw[i])[-4:][::-1]
        for k in range(4):
            if cw[i, t4[k]] > 1e-6:
                ja[i, k] = t4[k]
                wa[i, k] = cw[i, t4[k]]
    ws = wa.sum(1, keepdims=True)
    wa /= np.maximum(ws, 1e-8)

    j_bytes = ja.tobytes()
    j_off, j_len = append_data(j_bytes)
    j_bv = add_buffer_view(out_gltf, j_off, j_len, target=34962)
    prim_attrs["JOINTS_0"] = add_accessor(out_gltf, j_bv, 0, 5121, n_cloth, "VEC4")

    w_bytes = wa.astype(np.float32).tobytes()
    w_off, w_len = append_data(w_bytes)
    w_bv = add_buffer_view(out_gltf, w_off, w_len, target=34962)
    prim_attrs["WEIGHTS_0"] = add_accessor(out_gltf, w_bv, 0, 5126, n_cloth, "VEC4")

    # Indices
    prim = {"attributes": prim_attrs, "mode": 4}
    if cloth_indices is not None:
        idx_data = cloth_indices.astype(np.uint32)
        idx_bytes = idx_data.tobytes()
        i_off, i_len = append_data(idx_bytes)
        i_bv = add_buffer_view(out_gltf, i_off, i_len, target=34963)
        prim["indices"] = add_accessor(out_gltf, i_bv, 0, 5125, len(idx_data), "SCALAR")

    # Texture
    if cloth_images_data:
        img_bytes = cloth_images_data[0]
        img_off, img_len = append_data(img_bytes)
        img_bv = add_buffer_view(out_gltf, img_off, img_len)
        mime = "image/jpeg" if img_bytes[:3] == b'\xff\xd8\xff' else "image/png"
        out_gltf['images'].append({"bufferView": img_bv, "mimeType": mime})
        out_gltf['samplers'].append({"magFilter": 9729, "minFilter": 9987})
        out_gltf['textures'].append({"sampler": 0, "source": 0})
        out_gltf['materials'].append({
            "name": "Cloth", "doubleSided": True,
            "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.0, "roughnessFactor": 0.8}
        })
        prim["material"] = 0

    out_gltf['meshes'].append({"name": "ClothMesh", "primitives": [prim]})

    for key in ['textures', 'images', 'samplers']:
        if not out_gltf[key]:
            del out_gltf[key]

    final_bin = b''.join(bin_parts)
    out_gltf['buffers'] = [{"byteLength": len(final_bin)}]

    write_glb(out_gltf, final_bin, out_path)
    print(f"\nOutput: {out_path}")
    print(f"  Size: {os.path.getsize(out_path) / 1024:.0f} KB")
    print(f"  Mesh: {n_cloth:,} verts, Skeleton: {n_joints} joints")
    print("Done!")

if __name__ == '__main__':
    main()
