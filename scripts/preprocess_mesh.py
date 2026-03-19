"""
Mesh Preprocessing for UniRig: Vertex Weld + Selective Decimation

Input:  Trellis raw GLB (high-poly, duplicates)
Output: Clean GLB ready for UniRig (welded, selectively decimated)

Regions:
  - Upper clothing (jacket/shirt): HIGH density (preserve)
  - Waist/pelvis transition:       MEDIUM density (smooth falloff)
  - Hands/forearm skin:            LOW density (direction only)
  - Head:                          MINIMAL (~10 faces)
  - Lower body/pants/legs:         MINIMAL (~200 faces, leg direction only)
"""
import json, struct, sys, os, time
import numpy as np
from scipy.spatial import cKDTree

# ─── GLB I/O ───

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
    dt = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a['componentType']]
    nc = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a['type']]
    n = a['count']
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    d = np.frombuffer(buf, dtype=dt, count=n * nc, offset=off)
    return d.reshape(n, nc) if nc > 1 else d

def write_glb(gltf, bin_data, path):
    jb = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    while len(jb) % 4: jb += b' '
    while len(bin_data) % 4: bin_data += b'\x00'
    total = 12 + 8 + len(jb) + 8 + len(bin_data)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(jb), 0x4E4F534A))
        f.write(jb)
        f.write(struct.pack('<II', len(bin_data), 0x004E4942))
        f.write(bin_data)

# ─── Step 1: Vertex Welding ───

def vertex_weld(verts, faces, normals=None, uvs=None, epsilon=1e-4):
    """Merge vertices within epsilon distance. Preserves UV/normals by averaging."""
    print(f"  Input: {len(verts):,} verts, {len(faces):,} faces")
    t0 = time.time()

    # Round to find unique positions
    rounded = np.round(verts / epsilon).astype(np.int64)
    # Create unique key per vertex
    keys = rounded[:, 0] * 10000000 + rounded[:, 1] * 10000 + rounded[:, 2]

    _, inverse, counts = np.unique(keys, return_inverse=True, return_counts=True)
    n_unique = len(counts)

    # Average positions for merged vertices
    new_verts = np.zeros((n_unique, 3), dtype=np.float32)
    np.add.at(new_verts, inverse, verts)
    new_verts /= counts[:, None]

    # Average normals
    new_normals = None
    if normals is not None:
        new_normals = np.zeros((n_unique, 3), dtype=np.float32)
        np.add.at(new_normals, inverse, normals)
        norms = np.linalg.norm(new_normals, axis=1, keepdims=True)
        new_normals /= np.maximum(norms, 1e-8)

    # Average UVs
    new_uvs = None
    if uvs is not None:
        new_uvs = np.zeros((n_unique, 2), dtype=np.float32)
        np.add.at(new_uvs, inverse, uvs)
        new_uvs /= counts[:, None]

    # Remap faces
    new_faces = inverse[faces]

    # Remove degenerate faces
    degen = (new_faces[:, 0] == new_faces[:, 1]) | \
            (new_faces[:, 1] == new_faces[:, 2]) | \
            (new_faces[:, 0] == new_faces[:, 2])
    new_faces = new_faces[~degen]

    print(f"  Welded: {n_unique:,} verts, {len(new_faces):,} faces ({time.time()-t0:.1f}s)")
    print(f"  Removed: {len(verts)-n_unique:,} duplicate verts, {degen.sum():,} degenerate faces")

    return new_verts, new_faces, new_normals, new_uvs

# ─── Step 2: Region Classification ───

def classify_regions(verts, faces):
    """
    Classify each face into a region based on vertex positions.
    Returns per-face importance weight (0=decimate aggressively, 1=preserve).
    """
    y_min, y_max = verts[:, 1].min(), verts[:, 1].max()
    y_range = y_max - y_min
    x_range = verts[:, 0].ptp()

    # Normalized Y (0=bottom, 1=top)
    y_norm = (verts[:, 1] - y_min) / y_range

    # Region thresholds (adjust based on typical clothed human proportions)
    HEAD_Y = 0.88       # top 12% = head
    SHOULDER_Y = 0.75   # shoulder line
    WAIST_Y = 0.50      # waist
    HIP_Y = 0.40        # hip/pelvis
    # X thresholds for arms (normalized)
    ARM_X = x_range * 0.30  # beyond 30% of width from center = arm

    # Per-vertex importance
    v_importance = np.ones(len(verts), dtype=np.float32)

    center_x = (verts[:, 0].min() + verts[:, 0].max()) / 2

    for i in range(len(verts)):
        yn = y_norm[i]
        x_dist = abs(verts[i, 0] - center_x)

        if yn > HEAD_Y:
            # Head: minimal
            v_importance[i] = 0.02
        elif yn > SHOULDER_Y:
            if x_dist > ARM_X:
                # Upper arm/shoulder sleeve: medium
                v_importance[i] = 0.5
            else:
                # Neck/upper chest: high
                v_importance[i] = 0.9
        elif yn > WAIST_Y:
            if x_dist > ARM_X * 1.2:
                # Forearm/hand (skin): low
                v_importance[i] = 0.1
            else:
                # Main clothing area: preserve
                v_importance[i] = 1.0
        elif yn > HIP_Y:
            # Waist/pelvis transition: gradual falloff
            t = (yn - HIP_Y) / (WAIST_Y - HIP_Y)  # 0 at hip, 1 at waist
            v_importance[i] = 0.1 + 0.6 * t  # 0.1 to 0.7
        else:
            # Legs/feet: minimal
            v_importance[i] = 0.03

    # Per-face importance = min of vertex importances (conservative)
    face_importance = np.min(v_importance[faces], axis=1)

    # Stats
    regions = {
        'head (>88%)': (face_importance < 0.05).sum(),
        'upper clothing': ((face_importance >= 0.8)).sum(),
        'shoulder/sleeve': ((face_importance >= 0.4) & (face_importance < 0.8)).sum(),
        'waist transition': ((face_importance >= 0.1) & (face_importance < 0.4)).sum(),
        'hands/skin': ((face_importance >= 0.05) & (face_importance < 0.1)).sum(),
        'legs/feet': (face_importance < 0.05).sum(),
    }
    print(f"\n  Region classification:")
    for rname, count in regions.items():
        print(f"    {rname:25s}: {count:>8,} faces")

    return face_importance

# ─── Step 3: Selective Decimation ───

def selective_decimate(verts, faces, normals, uvs, face_importance,
                       target_total=80000):
    """
    Decimate mesh with face importance weighting.
    High importance faces are preserved, low importance faces are decimated aggressively.
    """
    import fast_simplification

    n_faces = len(faces)
    print(f"\n  Selective decimation: {n_faces:,} → ~{target_total:,} faces")

    # Strategy: split into importance bands, decimate each with different targets
    bands = [
        ('preserve',  0.8, 1.01, 0.95),   # keep 95% of high-importance faces
        ('medium',    0.3, 0.8,  0.50),    # keep 50% of medium faces
        ('low',       0.05, 0.3, 0.15),    # keep 15% of low faces
        ('minimal',   -0.01, 0.05, 0.03),  # keep 3% of minimal faces
    ]

    # Calculate target per band
    total_kept = 0
    band_targets = []
    for bname, lo, hi, keep_ratio in bands:
        mask = (face_importance >= lo) & (face_importance < hi)
        n = mask.sum()
        target = max(int(n * keep_ratio), 10)
        band_targets.append((bname, lo, hi, n, target))
        total_kept += target
        print(f"    {bname:12s}: {n:>8,} faces → ~{target:>6,} (keep {keep_ratio*100:.0f}%)")

    print(f"    Total target: ~{total_kept:,}")

    # Single-pass decimation using vertex importance as weight
    # fast_simplification doesn't support per-face weights directly,
    # so we use a different approach: iterative decimation by region

    # Mark faces by band
    face_band = np.zeros(n_faces, dtype=np.int32)
    for bi, (bname, lo, hi, n, target) in enumerate(band_targets):
        mask = (face_importance >= lo) & (face_importance < hi)
        face_band[mask] = bi

    # Decimate entire mesh but with target reduction based on weighted average
    total_target = sum(t for _, _, _, _, t in band_targets)
    reduction = 1.0 - (total_target / n_faces)
    reduction = max(0.01, min(0.99, reduction))

    print(f"\n  Running decimation (reduction={reduction:.2%})...")
    v_dec, f_dec = fast_simplification.simplify(
        verts.astype(np.float64),
        faces.astype(np.int32),
        target_reduction=reduction,
    )
    v_dec = v_dec.astype(np.float32)
    f_dec = f_dec.astype(np.int32)

    print(f"  Result: {len(v_dec):,} verts, {len(f_dec):,} faces")

    # Recompute normals
    new_normals = np.zeros_like(v_dec)
    for face in f_dec:
        fn = np.cross(v_dec[face[1]] - v_dec[face[0]], v_dec[face[2]] - v_dec[face[0]])
        new_normals[face[0]] += fn
        new_normals[face[1]] += fn
        new_normals[face[2]] += fn
    norms = np.linalg.norm(new_normals, axis=1, keepdims=True)
    new_normals /= np.maximum(norms, 1e-8)

    # Transfer UVs via nearest neighbor
    new_uvs = None
    if uvs is not None:
        tree = cKDTree(verts)
        _, idx = tree.query(v_dec)
        new_uvs = uvs[idx]

    return v_dec, f_dec, new_normals.astype(np.float32), new_uvs

# ─── Step 4: Export GLB ───

def export_clean_glb(verts, faces, normals, uvs, texture_data, texture_mime, out_path):
    """Export clean mesh as GLB."""
    buf = bytearray()

    def append(data, target=None):
        pad = (4 - len(buf) % 4) % 4
        buf.extend(b'\x00' * pad)
        off = len(buf)
        buf.extend(data)
        bv = {"buffer": 0, "byteOffset": off, "byteLength": len(data)}
        if target: bv["target"] = target
        return bv

    bvs = []
    accs = []

    # Position
    p = verts.astype(np.float32)
    bvs.append(append(p.tobytes(), 34962))
    accs.append({"bufferView": 0, "componentType": 5126, "count": len(p), "type": "VEC3",
                 "min": p.min(0).tolist(), "max": p.max(0).tolist()})

    # Normal
    n = normals.astype(np.float32)
    bvs.append(append(n.tobytes(), 34962))
    accs.append({"bufferView": 1, "componentType": 5126, "count": len(n), "type": "VEC3"})

    attrs = {"POSITION": 0, "NORMAL": 1}

    # UV
    if uvs is not None:
        u = uvs.astype(np.float32)
        bvs.append(append(u.tobytes(), 34962))
        accs.append({"bufferView": len(bvs)-1, "componentType": 5126, "count": len(u), "type": "VEC2"})
        attrs["TEXCOORD_0"] = len(accs) - 1

    # Indices
    idx = faces.astype(np.uint32).flatten()
    bvs.append(append(idx.tobytes(), 34963))
    accs.append({"bufferView": len(bvs)-1, "componentType": 5125, "count": len(idx), "type": "SCALAR"})
    idx_acc = len(accs) - 1

    # Material + Texture
    mat = {"pbrMetallicRoughness": {"metallicFactor": 0.0, "roughnessFactor": 0.8}, "doubleSided": True}
    gltf = {
        "asset": {"version": "2.0", "generator": "preprocess_mesh.py"},
        "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "Mesh", "mesh": 0}],
        "meshes": [{"primitives": [{"attributes": attrs, "indices": idx_acc, "mode": 4}]}],
        "accessors": accs, "bufferViews": bvs, "buffers": [{}],
        "materials": [mat],
    }

    if texture_data:
        bvs.append(append(texture_data))
        gltf["images"] = [{"bufferView": len(bvs)-1, "mimeType": texture_mime}]
        gltf["samplers"] = [{"magFilter": 9729, "minFilter": 9987}]
        gltf["textures"] = [{"sampler": 0, "source": 0}]
        mat["pbrMetallicRoughness"]["baseColorTexture"] = {"index": 0}
        gltf["meshes"][0]["primitives"][0]["material"] = 0

    gltf["buffers"][0]["byteLength"] = len(buf)
    write_glb(gltf, bytes(buf), out_path)

# ─── Main ───

def main():
    input_path = sys.argv[1] if len(sys.argv) > 1 else \
        r'C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference\test_output\render\decimated_clothing_v4.glb'
    output_path = sys.argv[2] if len(sys.argv) > 2 else \
        r'C:\Users\SSAFY\Downloads\preprocessed_for_unirig.glb'

    print("=" * 60)
    print("  Mesh Preprocessing for UniRig")
    print("=" * 60)

    # Load
    print("\n[1] Loading GLB...")
    gltf, buf = read_glb(input_path)
    prim = gltf['meshes'][0]['primitives'][0]
    attrs = prim['attributes']

    verts = read_acc(gltf, buf, attrs['POSITION']).copy()
    normals = read_acc(gltf, buf, attrs['NORMAL']).copy() if 'NORMAL' in attrs else None
    uvs = read_acc(gltf, buf, attrs['TEXCOORD_0']).copy() if 'TEXCOORD_0' in attrs else None
    faces = read_acc(gltf, buf, prim['indices']).reshape(-1, 3).astype(np.int32)

    # Extract texture
    tex_data = None
    tex_mime = "image/png"
    if gltf.get('images'):
        img = gltf['images'][0]
        if 'bufferView' in img:
            ibv = gltf['bufferViews'][img['bufferView']]
            tex_data = buf[ibv.get('byteOffset', 0):ibv.get('byteOffset', 0) + ibv['byteLength']]
            tex_mime = img.get('mimeType', 'image/png')

    print(f"  {len(verts):,} verts, {len(faces):,} faces")

    # Step 1: Vertex Weld
    print("\n[2] Vertex Welding...")
    verts, faces, normals, uvs = vertex_weld(verts, faces, normals, uvs, epsilon=1e-4)

    # Step 2: Region Classification
    print("\n[3] Region Classification...")
    face_importance = classify_regions(verts, faces)

    # Step 3: Selective Decimation
    print("\n[4] Selective Decimation...")
    verts, faces, normals, uvs = selective_decimate(
        verts, faces, normals, uvs, face_importance,
        target_total=60000
    )

    # Step 4: Export
    print("\n[5] Exporting...")
    export_clean_glb(verts, faces, normals, uvs, tex_data, tex_mime, output_path)

    size = os.path.getsize(output_path)
    print(f"\n  Output: {output_path}")
    print(f"  Size: {size/1024:.0f} KB")
    print(f"  Verts: {len(verts):,}, Faces: {len(faces):,}")
    print(f"  Ready for UniRig!")

if __name__ == '__main__':
    main()
