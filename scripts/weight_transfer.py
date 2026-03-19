"""
Weight Transfer: SAM3D Body skeleton → Clothing mesh
Reads body GLB (rigged) + clothing GLB (unrigged) → outputs rigged clothing GLB
"""
import json, struct, sys, os
import numpy as np
from scipy.spatial import cKDTree

# ─── GLB read/write helpers ───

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
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    emap = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
    dmap = {5120: np.int8, 5121: np.uint8, 5122: np.int16,
            5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    es = emap[a['type']]
    dt = dmap[a['componentType']]
    d = np.frombuffer(buf, dtype=dt, count=a['count'] * es, offset=off)
    return d.reshape(a['count'], es) if es > 1 else d

def write_glb(gltf, bin_data, path):
    json_bytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    # Pad JSON to 4-byte boundary
    while len(json_bytes) % 4 != 0:
        json_bytes += b' '
    # Pad BIN to 4-byte boundary
    bin_pad = bin_data
    while len(bin_pad) % 4 != 0:
        bin_pad += b'\x00'
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_pad)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))  # header
        f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))  # JSON chunk
        f.write(json_bytes)
        f.write(struct.pack('<II', len(bin_pad), 0x004E4942))  # BIN chunk
        f.write(bin_pad)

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

    print("=== Weight Transfer: SAM3D Body → Clothing ===")

    # ─── Load body ───
    print("\nLoading body...")
    bg, bb = read_glb(body_path)
    bprim = bg['meshes'][0]['primitives'][0]
    battrs = bprim['attributes']
    body_pos = read_acc(bg, bb, battrs['POSITION'])       # (Nb, 3)
    body_joints = read_acc(bg, bb, battrs['JOINTS_0'])     # (Nb, 4) uint8/16
    body_weights = read_acc(bg, bb, battrs['WEIGHTS_0'])   # (Nb, 4) float32

    skin = bg['skins'][0]
    n_joints = len(skin['joints'])
    ibm = read_acc(bg, bb, skin['inverseBindMatrices']).reshape(-1, 4, 4)
    joint_names = [bg['nodes'][j].get('name', f'joint_{i}') for i, j in enumerate(skin['joints'])]
    print(f"  {body_pos.shape[0]:,} verts, {n_joints} joints")

    # ─── Load clothing ───
    print("Loading clothing...")
    cg, cb = read_glb(cloth_path)
    cprim = cg['meshes'][0]['primitives'][0]
    cattrs = cprim['attributes']
    cloth_pos = read_acc(cg, cb, cattrs['POSITION']).copy()  # (Nc, 3) - mutable
    cloth_norm = read_acc(cg, cb, cattrs['NORMAL']).copy() if 'NORMAL' in cattrs else None
    cloth_uv = read_acc(cg, cb, cattrs['TEXCOORD_0']).copy() if 'TEXCOORD_0' in cattrs else None

    # Read indices
    cloth_indices = None
    if cprim.get('indices') is not None:
        cloth_indices = read_acc(cg, cb, cprim['indices']).copy()

    n_cloth = cloth_pos.shape[0]
    print(f"  {n_cloth:,} verts")

    # ─── Read clothing textures/materials from original binary ───
    # We'll extract image data if present
    cloth_images_data = []
    if cg.get('images'):
        for img in cg['images']:
            if 'bufferView' in img:
                ibv = cg['bufferViews'][img['bufferView']]
                ioff = ibv.get('byteOffset', 0)
                ilen = ibv['byteLength']
                cloth_images_data.append(cb[ioff:ioff + ilen])

    # ─── Align clothing to body ───
    print("\nAligning meshes...")
    body_height = body_pos[:, 1].ptp()
    cloth_height = cloth_pos[:, 1].ptp()
    scale = body_height / cloth_height
    print(f"  Scale: {scale:.3f}x")

    # Scale clothing
    cloth_center = cloth_pos.mean(axis=0)
    cloth_pos = (cloth_pos - cloth_center) * scale

    # Translate to match body center
    body_center_y = (body_pos[:, 1].min() + body_pos[:, 1].max()) / 2
    cloth_center_y = (cloth_pos[:, 1].min() + cloth_pos[:, 1].max()) / 2
    cloth_pos[:, 1] += (body_center_y - cloth_center_y)

    # Also align X and Z centers
    cloth_pos[:, 0] += (body_pos[:, 0].mean() - cloth_pos[:, 0].mean())
    cloth_pos[:, 2] += (body_pos[:, 2].mean() - cloth_pos[:, 2].mean())

    print(f"  Body  Y: [{body_pos[:,1].min():.3f}, {body_pos[:,1].max():.3f}]")
    print(f"  Cloth Y: [{cloth_pos[:,1].min():.3f}, {cloth_pos[:,1].max():.3f}]")
    print(f"  Body  X: [{body_pos[:,0].min():.3f}, {body_pos[:,0].max():.3f}]")
    print(f"  Cloth X: [{cloth_pos[:,0].min():.3f}, {cloth_pos[:,0].max():.3f}]")

    # ─── Weight transfer via KD-tree ───
    print("\nTransferring weights (KD-tree, k=8)...")
    tree = cKDTree(body_pos)
    K = 8  # number of nearest neighbors
    dists, idxs = tree.query(cloth_pos, k=K)

    # Distance-weighted blending
    # Avoid division by zero
    dists = np.maximum(dists, 1e-8)
    inv_dists = 1.0 / dists
    blend_weights = inv_dists / inv_dists.sum(axis=1, keepdims=True)  # (Nc, K)

    # For each cloth vertex, blend the K nearest body vertices' joint weights
    # Body has 4 influences per vertex, we accumulate into n_joints bins then pick top 4
    print("  Accumulating joint weights...")
    # Accumulate in chunks to save memory
    chunk_size = 50000
    cloth_joint_ids = np.zeros((n_cloth, 4), dtype=np.uint16)
    cloth_joint_wts = np.zeros((n_cloth, 4), dtype=np.float32)

    for start in range(0, n_cloth, chunk_size):
        end = min(start + chunk_size, n_cloth)
        chunk_n = end - start

        # Accumulate weights into per-joint buckets
        accum = np.zeros((chunk_n, n_joints), dtype=np.float32)
        for ki in range(K):
            nn_idx = idxs[start:end, ki]  # nearest body vertex indices
            bw = blend_weights[start:end, ki]  # distance blend weight

            for inf in range(4):  # 4 influences per body vertex
                j = body_joints[nn_idx, inf].astype(np.int32)
                w = body_weights[nn_idx, inf] * bw
                # Scatter add
                np.add.at(accum, (np.arange(chunk_n), j), w)

        # Pick top 4 joints per vertex
        top4 = np.argpartition(accum, -4, axis=1)[:, -4:]
        for ci in range(chunk_n):
            t4 = top4[ci]
            w4 = accum[ci, t4]
            # Sort descending
            order = np.argsort(-w4)
            t4 = t4[order]
            w4 = w4[order]
            # Normalize
            wsum = w4.sum()
            if wsum > 0:
                w4 /= wsum
            else:
                w4[0] = 1.0
            cloth_joint_ids[start + ci] = t4
            cloth_joint_wts[start + ci] = w4

        if start % 100000 == 0 and start > 0:
            print(f"    {start:,} / {n_cloth:,}")

    print(f"  Done. {n_cloth:,} vertices weighted.")

    # ─── Stats ───
    wsum = cloth_joint_wts.sum(axis=1)
    unique_j = np.unique(cloth_joint_ids[cloth_joint_wts > 0.01])
    nz = (cloth_joint_wts > 0.01).sum(axis=1)
    print(f"\n  Weight sum: min={wsum.min():.4f} max={wsum.max():.4f}")
    print(f"  Joint coverage: {len(unique_j)}/{n_joints}")
    print(f"  Avg influences: {nz.mean():.1f}")

    # ─── Build output GLB ───
    print("\nBuilding output GLB...")

    # We need to construct a new GLB with:
    # - Skeleton from body (nodes, skin, IBM)
    # - Mesh from clothing (positions, normals, UVs, indices, textures)
    # - New joint weights

    bin_parts = []
    bin_offset = 0

    def append_data(data_bytes):
        nonlocal bin_offset
        # Align to 4 bytes
        pad = (4 - len(data_bytes) % 4) % 4
        padded = data_bytes + b'\x00' * pad
        bin_parts.append(padded)
        offset = bin_offset
        bin_offset += len(padded)
        return offset, len(data_bytes)

    out_gltf = {
        "asset": {"version": "2.0", "generator": "weight_transfer.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [],
        "meshes": [],
        "skins": [],
        "accessors": [],
        "bufferViews": [],
        "buffers": [],
        "materials": [],
        "textures": [],
        "images": [],
        "samplers": [],
    }

    # ─── Build skeleton nodes from body ───
    # CRITICAL: Body GLB has a body_world wrapper node with scale=0.01 + rotX(90°).
    # The IBM encodes the full chain INCLUDING body_world. We must reproduce this
    # in the output, otherwise IBM * jointWorld != identity at rest pose → mesh explodes.
    body_joint_node_indices = skin['joints']
    body_nodes = bg['nodes']

    # Find body_world node (parent of root joint in body GLB)
    body_world_node = None
    root_joint_body_idx = body_joint_node_indices[0]  # root joint's body node index
    for ni, node in enumerate(body_nodes):
        if 'children' in node and root_joint_body_idx in node['children']:
            if ni not in body_joint_node_indices:
                body_world_node = node
                print(f"  Found body_world: node {ni} ({node.get('name', 'unnamed')})")
                break

    # Output node layout:
    #   [0] armature (body_world transform) — children: [1 (mesh), 2..N+1 (joints)]
    #   [1] mesh node (skin ref)
    #   [2..N+1] joint nodes
    ARMATURE_IDX = 0
    MESH_IDX = 1
    JOINT_OFFSET = 2  # joint i is at index i + JOINT_OFFSET

    # Map: body node index → output node index
    node_map = {}

    # Add joint nodes
    joint_nodes_out = []
    for i, bni in enumerate(body_joint_node_indices):
        bn = body_nodes[bni]
        out_node = {"name": bn.get("name", f"joint_{i}")}
        if "translation" in bn:
            out_node["translation"] = bn["translation"]
        if "rotation" in bn:
            out_node["rotation"] = bn["rotation"]
        if "scale" in bn:
            out_node["scale"] = bn["scale"]
        if "matrix" in bn:
            out_node["matrix"] = bn["matrix"]
        node_map[bni] = i + JOINT_OFFSET
        joint_nodes_out.append(out_node)

    # Fix children references (only keep joint-to-joint links)
    for i, bni in enumerate(body_joint_node_indices):
        bn = body_nodes[bni]
        if "children" in bn:
            children = []
            for c in bn["children"]:
                if c in node_map:
                    children.append(node_map[c])
            if children:
                joint_nodes_out[i]["children"] = children

    # Find root joints (no parent among joint nodes)
    all_children = set()
    for i, bni in enumerate(body_joint_node_indices):
        bn = body_nodes[bni]
        if "children" in bn:
            for c in bn["children"]:
                if c in node_map:
                    all_children.add(node_map[c])
    root_joints = [i + JOINT_OFFSET for i in range(n_joints) if (i + JOINT_OFFSET) not in all_children]

    # Build armature node (body_world wrapper)
    armature_node = {"name": "Armature", "children": [MESH_IDX] + root_joints}
    if body_world_node:
        if "rotation" in body_world_node:
            armature_node["rotation"] = body_world_node["rotation"]
        if "scale" in body_world_node:
            armature_node["scale"] = body_world_node["scale"]
        if "translation" in body_world_node:
            armature_node["translation"] = body_world_node["translation"]

    # Mesh node
    mesh_node = {"name": "ClothMesh", "mesh": 0, "skin": 0}

    # Assemble nodes: [armature, mesh, joint_0, joint_1, ...]
    out_gltf['nodes'] = [armature_node, mesh_node] + joint_nodes_out

    # Scene has single root = armature
    out_gltf['scenes'][0]['nodes'] = [ARMATURE_IDX]

    # ─── Skin ───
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

    # ─── Mesh data ───
    # Positions (scaled+aligned)
    pos_bytes = cloth_pos.astype(np.float32).tobytes()
    pos_off, pos_len = append_data(pos_bytes)
    pos_bv = add_buffer_view(out_gltf, pos_off, pos_len, target=34962)
    pos_min = cloth_pos.min(axis=0).tolist()
    pos_max = cloth_pos.max(axis=0).tolist()
    pos_acc = add_accessor(out_gltf, pos_bv, 0, 5126, n_cloth, "VEC3", pos_min, pos_max)

    prim_attrs = {"POSITION": pos_acc}

    # Normals
    if cloth_norm is not None:
        norm_bytes = cloth_norm.astype(np.float32).tobytes()
        n_off, n_len = append_data(norm_bytes)
        n_bv = add_buffer_view(out_gltf, n_off, n_len, target=34962)
        n_acc = add_accessor(out_gltf, n_bv, 0, 5126, n_cloth, "VEC3")
        prim_attrs["NORMAL"] = n_acc

    # UVs
    if cloth_uv is not None:
        uv_bytes = cloth_uv.astype(np.float32).tobytes()
        u_off, u_len = append_data(uv_bytes)
        u_bv = add_buffer_view(out_gltf, u_off, u_len, target=34962)
        u_acc = add_accessor(out_gltf, u_bv, 0, 5126, n_cloth, "VEC2")
        prim_attrs["TEXCOORD_0"] = u_acc

    # JOINTS_0 (uint16 to support >255 joints)
    j_bytes = cloth_joint_ids.astype(np.uint16).tobytes()
    j_off, j_len = append_data(j_bytes)
    j_bv = add_buffer_view(out_gltf, j_off, j_len, target=34962)
    j_acc = add_accessor(out_gltf, j_bv, 0, 5123, n_cloth, "VEC4")
    prim_attrs["JOINTS_0"] = j_acc

    # WEIGHTS_0
    w_bytes = cloth_joint_wts.astype(np.float32).tobytes()
    w_off, w_len = append_data(w_bytes)
    w_bv = add_buffer_view(out_gltf, w_off, w_len, target=34962)
    w_acc = add_accessor(out_gltf, w_bv, 0, 5126, n_cloth, "VEC4")
    prim_attrs["WEIGHTS_0"] = w_acc

    # Indices
    prim = {"attributes": prim_attrs, "mode": 4}
    if cloth_indices is not None:
        # Use uint32 for large meshes
        idx_data = cloth_indices.astype(np.uint32)
        idx_bytes = idx_data.tobytes()
        i_off, i_len = append_data(idx_bytes)
        i_bv = add_buffer_view(out_gltf, i_off, i_len, target=34963)
        i_acc = add_accessor(out_gltf, i_bv, 0, 5125, len(idx_data), "SCALAR")
        prim["indices"] = i_acc

    # ─── Material & Texture ───
    if cloth_images_data:
        img_bytes = cloth_images_data[0]
        img_off, img_len = append_data(img_bytes)
        img_bv = add_buffer_view(out_gltf, img_off, img_len)

        # Determine mime type
        mime = "image/png"
        if img_bytes[:3] == b'\xff\xd8\xff':
            mime = "image/jpeg"
        elif img_bytes[:4] == b'\x89PNG':
            mime = "image/png"

        out_gltf['images'].append({"bufferView": img_bv, "mimeType": mime})
        out_gltf['samplers'].append({"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497})
        out_gltf['textures'].append({"sampler": 0, "source": 0})
        out_gltf['materials'].append({
            "name": "ClothMaterial",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 0},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.8
            },
            "doubleSided": True
        })
        prim["material"] = 0
    elif cg.get('materials'):
        # Copy material without texture
        out_gltf['materials'].append({
            "name": "ClothMaterial",
            "pbrMetallicRoughness": {"metallicFactor": 0.0, "roughnessFactor": 0.8},
            "doubleSided": True
        })
        prim["material"] = 0

    out_gltf['meshes'].append({"name": "ClothMesh", "primitives": [prim]})

    # ─── Finalize buffer ───
    final_bin = b''.join(bin_parts)
    out_gltf['buffers'] = [{"byteLength": len(final_bin)}]

    # Clean empty arrays
    for key in ['textures', 'images', 'samplers']:
        if not out_gltf[key]:
            del out_gltf[key]

    # Write
    write_glb(out_gltf, final_bin, out_path)
    out_size = os.path.getsize(out_path)
    print(f"\nOutput: {out_path}")
    print(f"  Size: {out_size / 1024:.0f} KB")
    print(f"  Mesh: {n_cloth:,} verts")
    print(f"  Skeleton: {n_joints} joints (SAM3D Body)")
    print(f"  Texture: {'YES' if cloth_images_data else 'NO'}")
    print("\nDone!")

if __name__ == '__main__':
    main()
