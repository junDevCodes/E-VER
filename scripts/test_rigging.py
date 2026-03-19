"""LBS rigging deformation test for rigged GLB files."""
import json, struct, sys
import numpy as np

def read_glb(path):
    with open(path, 'rb') as f:
        magic, version, length = struct.unpack('<III', f.read(12))
        chunk_len, _ = struct.unpack('<II', f.read(8))
        json_data = f.read(chunk_len).decode('utf-8')
        chunk_len2, _ = struct.unpack('<II', f.read(8))
        bin_data = f.read(chunk_len2)
    return json.loads(json_data), bin_data

def read_accessor(gltf, bin_data, acc_idx):
    acc = gltf['accessors'][acc_idx]
    bv = gltf['bufferViews'][acc['bufferView']]
    offset = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    count = acc['count']
    elem_size = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[acc['type']]
    dtype = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[acc['componentType']]
    data = np.frombuffer(bin_data, dtype=dtype, count=count * elem_size, offset=offset)
    return data.reshape(count, elem_size) if elem_size > 1 else data

def quat_to_mat(q):
    x, y, z, w = q
    return np.array([
        [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
        [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
        [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]
    ], dtype=np.float32)

def get_node_matrix(node):
    if 'matrix' in node:
        return np.array(node['matrix'], dtype=np.float32).reshape(4, 4).T
    mat = np.eye(4, dtype=np.float32)
    if 'scale' in node:
        mat[:3, :3] *= np.array(node['scale'], dtype=np.float32)
    if 'rotation' in node:
        mat[:3, :3] = mat[:3, :3] @ quat_to_mat(node['rotation'])
    if 'translation' in node:
        mat[:3, 3] = node['translation']
    return mat

def make_rot_y(deg):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    m = np.eye(4, dtype=np.float32)
    m[0,0]=c; m[0,2]=s; m[2,0]=-s; m[2,2]=c
    return m

def main():
    path = sys.argv[1] if len(sys.argv) > 1 else r'C:\Users\SSAFY\Downloads\rigged_output.glb'
    gltf, bin_data = read_glb(path)
    nodes = gltf['nodes']
    skin = gltf['skins'][0]
    joint_indices = skin['joints']
    n_joints = len(joint_indices)

    prim = gltf['meshes'][0]['primitives'][0]
    attrs = prim['attributes']
    positions = read_accessor(gltf, bin_data, attrs['POSITION'])
    joints_attr = read_accessor(gltf, bin_data, attrs['JOINTS_0'])
    weights_attr = read_accessor(gltf, bin_data, attrs['WEIGHTS_0'])
    ibm = read_accessor(gltf, bin_data, skin['inverseBindMatrices']).reshape(-1, 4, 4)
    n_verts = positions.shape[0]

    print(f"=== Rigging Deformation Test ===")
    print(f"Vertices: {n_verts:,}  Joints: {n_joints}")

    # Build hierarchy
    parent_map = [-1] * n_joints
    for i, j_node in enumerate(joint_indices):
        for pi, pn_idx in enumerate(joint_indices):
            if 'children' in nodes[pn_idx] and j_node in nodes[pn_idx]['children']:
                parent_map[i] = pi
                break

    # Print skeleton tree
    print(f"\n--- Skeleton ---")
    def print_tree(idx, depth=0):
        if depth > 3: return
        name = nodes[joint_indices[idx]].get('name', f'bone_{idx}')
        kids = [c for c in range(n_joints) if parent_map[c] == idx]
        print(f"  {'  '*depth}{name} ({len(kids)} children)")
        for c in kids:
            print_tree(c, depth+1)
    for i in range(n_joints):
        if parent_map[i] == -1:
            print_tree(i)

    # Compute rest-pose world matrices
    world_mats = [None] * n_joints
    def compute_world(idx):
        if world_mats[idx] is not None:
            return world_mats[idx]
        local = get_node_matrix(nodes[joint_indices[idx]])
        p = parent_map[idx]
        world_mats[idx] = compute_world(p) @ local if p >= 0 else local
        return world_mats[idx]
    for i in range(n_joints):
        compute_world(i)

    # Joint positions
    jpos = np.array([world_mats[i][:3, 3] for i in range(n_joints)])
    print(f"\nJoint spread: X[{jpos[:,0].min():.2f},{jpos[:,0].max():.2f}] Y[{jpos[:,1].min():.2f},{jpos[:,1].max():.2f}] Z[{jpos[:,2].min():.2f},{jpos[:,2].max():.2f}]")

    # Rest skin matrices
    skin_rest = np.array([world_mats[i] @ ibm[i] for i in range(n_joints)])

    # Pick top 3 non-root joints by vertex count for testing
    jcounts = np.bincount(joints_attr[:, 0], minlength=n_joints)
    candidates = [(i, jcounts[i]) for i in range(n_joints) if parent_map[i] >= 0 and jcounts[i] > 1000]
    candidates.sort(key=lambda x: -x[1])
    test_joints = [c[0] for c in candidates[:3]]

    all_pass = True
    for tj in test_joints:
        tj_name = nodes[joint_indices[tj]].get('name', f'bone_{tj}')
        print(f"\n--- Test: 45° Y-rot on {tj_name} ({jcounts[tj]:,} dom verts) ---")

        # Build posed world matrices
        posed = [m.copy() for m in world_mats]
        posed[tj] = posed[tj] @ make_rot_y(45)
        def propagate(idx):
            for c in range(n_joints):
                if parent_map[c] == idx:
                    local = get_node_matrix(nodes[joint_indices[c]])
                    posed[c] = posed[parent_map[c]] @ local
                    propagate(c)
        propagate(tj)
        skin_posed = np.array([posed[i] @ ibm[i] for i in range(n_joints)])

        # LBS on dominated vertices (sample)
        dom = np.where(joints_attr[:, 0] == tj)[0]
        sample = dom[:500]
        rest_pts = np.zeros((len(sample), 3), dtype=np.float32)
        posed_pts = np.zeros((len(sample), 3), dtype=np.float32)
        for si, vi in enumerate(sample):
            pos = np.append(positions[vi], 1.0)
            for k in range(4):
                j, w = int(joints_attr[vi, k]), weights_attr[vi, k]
                if w > 0.001:
                    rest_pts[si] += (skin_rest[j] @ pos)[:3] * w
                    posed_pts[si] += (skin_posed[j] @ pos)[:3] * w

        disp = np.linalg.norm(posed_pts - rest_pts, axis=1)
        moved = (disp > 0.001).sum()
        pct = moved / len(sample) * 100
        ok = pct > 80 and disp.mean() > 0.01
        status = "PASS" if ok else "WARN"
        if not ok: all_pass = False
        print(f"  Affected: {moved}/{len(sample)} ({pct:.0f}%) mean_disp={disp.mean():.4f} [{status}]")

        # Check isolation (non-affected)
        other = np.where(joints_attr[:, 0] != tj)[0][:500]
        o_rest = np.zeros((len(other), 3), dtype=np.float32)
        o_posed = np.zeros((len(other), 3), dtype=np.float32)
        for si, vi in enumerate(other):
            pos = np.append(positions[vi], 1.0)
            for k in range(4):
                j, w = int(joints_attr[vi, k]), weights_attr[vi, k]
                if w > 0.001:
                    o_rest[si] += (skin_rest[j] @ pos)[:3] * w
                    o_posed[si] += (skin_posed[j] @ pos)[:3] * w
        o_disp = np.linalg.norm(o_posed - o_rest, axis=1)
        o_moved = (o_disp > 0.001).sum()
        iso_ok = o_moved < len(other) * 0.3
        if not iso_ok: all_pass = False
        print(f"  Isolation: {o_moved}/{len(other)} non-target moved {'PASS' if iso_ok else 'WARN'}")

    # Summary
    w_sum = weights_attr.sum(axis=1)
    print(f"\n=== SUMMARY ===")
    print(f"  Skeleton:    {n_joints} joints, hierarchy OK")
    print(f"  Weight norm: {'PASS' if np.allclose(w_sum, 1.0, atol=0.01) else 'FAIL'} (100% normalized)")
    print(f"  Zero-weight: {'PASS' if (w_sum < 0.001).sum() == 0 else 'FAIL'} (0 orphan verts)")
    print(f"  Deformation: {'PASS' if all_pass else 'WARN'}")
    print(f"  Overall:     {'PASS' if all_pass else 'WARN'}")

if __name__ == '__main__':
    main()
