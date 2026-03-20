"""
Post-processing pipeline for UniRig rigged GLB.

Usage: python postprocess_rigged.py [input.glb] [output.glb]

Pipeline:
  Step 1: Weight Sync — co-located vertices get identical weights (prevents fragmentation)
  Step 2: Alpha Mask  — hide non-clothing areas (head, skin, pants → transparent)

Input:  UniRig rigged GLB (52 joints, standard LBS)
Output: Production-ready GLB (no fragmentation, clothing-only visible)
"""
import json, struct, sys, os, time
import numpy as np
from PIL import Image
import io
from scipy.ndimage import gaussian_filter, distance_transform_edt

# ─── GLB I/O ───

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
    nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    n = a['count']
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    d = np.frombuffer(buf, dtype=dt, count=n * nc, offset=off)
    return d.reshape(n, nc) if nc > 1 else d

def write_glb(gltf, buf, path):
    jb = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    while len(jb) % 4: jb += b' '
    bd = bytes(buf)
    while len(bd) % 4: bd += b'\x00'
    total = 12 + 8 + len(jb) + 8 + len(bd)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(jb), 0x4E4F534A))
        f.write(jb)
        f.write(struct.pack('<II', len(bd), 0x004E4942))
        f.write(bd)

# ─── Step 1: Weight Sync ───

def step1_weight_sync(verts, joints, weights):
    """
    Co-located vertices (same position, different UV) must have identical weights.
    Otherwise they separate when posed → fragmentation/shattering.

    Strategy: group by position, copy first vertex's weights to all in group.
    """
    print("\n[Step 1] Weight Sync (anti-fragmentation)")
    t0 = time.time()
    N = len(verts)

    # Group by position (round to epsilon)
    eps = 1e-4
    keys = np.round(verts / eps).astype(np.int64)
    key_hash = keys[:, 0] * 10000000000 + keys[:, 1] * 100000 + keys[:, 2]
    _, inverse, counts = np.unique(key_hash, return_inverse=True, return_counts=True)

    n_groups = len(counts)
    n_shared = (counts > 1).sum()

    # Find first vertex of each group
    group_first = -np.ones(n_groups, dtype=np.int64)
    for i in range(N):
        g = inverse[i]
        if group_first[g] < 0:
            group_first[g] = i

    # Sync: copy first vertex's weights to all group members
    new_joints = joints.copy()
    new_weights = weights.copy()
    synced = 0

    for i in range(N):
        g = inverse[i]
        first = group_first[g]
        if i != first:
            if not (np.array_equal(joints[i], joints[first]) and np.allclose(weights[i], weights[first])):
                new_joints[i] = joints[first]
                new_weights[i] = weights[first]
                synced += 1

    print(f"  Position groups: {n_groups:,} (shared: {n_shared:,})")
    print(f"  Synced: {synced:,} vertices ({time.time()-t0:.1f}s)")
    return new_joints, new_weights

# ─── Step 2: Alpha Mask ───

def step2_alpha_mask(verts, uvs, faces, gltf, buf):
    """
    Paint alpha on texture to hide non-clothing areas.
    Clothing (upper body jacket/shirt) = visible, everything else = transparent.

    Conservative thresholds — better to show too much than hide clothing.
    """
    print("\n[Step 2] Alpha Mask (clothing-only visibility)")
    t0 = time.time()
    N = len(verts)

    y = verts[:, 1]
    x = verts[:, 0]
    y_min, y_max = y.min(), y.max()
    y_range = y_max - y_min
    x_center = (x.min() + x.max()) / 2
    x_half = (x.max() - x.min()) / 2

    y_norm = (y - y_min) / y_range

    # ── Per-vertex visibility ──
    # CONSERVATIVE: err on the side of showing too much
    HEAD_TOP = 0.92      # only very top = head (was 0.88)
    NECK_FADE = 0.87     # neck fade start
    CLOTHING_TOP = 0.85  # clothing definitely visible
    WAIST_BOTTOM = 0.42  # below this = lower body
    HIP_FADE = 0.35      # hip fade out
    LEG_INVIS = 0.30     # definitely invisible

    # Arms: only hide far extremities (hands)
    ARM_CLOTHING = x_half * 0.50  # within 50% = definitely clothing
    ARM_SKIN = x_half * 0.75     # beyond 75% = probably skin (was 0.45)

    visibility = np.ones(N, dtype=np.float32)  # default: visible

    for i in range(N):
        yn = y_norm[i]
        x_dist = abs(x[i] - x_center)

        # Head
        if yn > HEAD_TOP:
            visibility[i] = 0.0
        elif yn > NECK_FADE:
            t = (yn - NECK_FADE) / (HEAD_TOP - NECK_FADE)
            visibility[i] = 1.0 - t

        # Lower body
        elif yn < LEG_INVIS:
            visibility[i] = 0.0
        elif yn < HIP_FADE:
            t = (yn - LEG_INVIS) / (HIP_FADE - LEG_INVIS)
            visibility[i] = t * 0.5
        elif yn < WAIST_BOTTOM:
            t = (yn - HIP_FADE) / (WAIST_BOTTOM - HIP_FADE)
            visibility[i] = 0.5 + t * 0.5

        # Arms (only hide far extremities)
        else:
            if x_dist > ARM_SKIN:
                # Hand/far forearm: fade to invisible
                t = (x_dist - ARM_SKIN) / (x_half - ARM_SKIN + 0.01)
                visibility[i] = max(0, 1.0 - t)

    n_vis = (visibility > 0.5).sum()
    n_hid = (visibility < 0.1).sum()
    print(f"  Visible (>50%): {n_vis:,} ({100*n_vis/N:.1f}%)")
    print(f"  Hidden (<10%):  {n_hid:,} ({100*n_hid/N:.1f}%)")

    # ── Paint onto texture ──
    print("  Painting texture alpha...")

    img_info = gltf['images'][0]
    ibv = gltf['bufferViews'][img_info['bufferView']]
    tex_off = ibv.get('byteOffset', 0)
    tex_len = ibv['byteLength']
    tex_bytes = bytes(buf[tex_off:tex_off + tex_len])

    img = Image.open(io.BytesIO(tex_bytes)).convert('RGBA')
    W, H = img.size
    pixels = np.array(img)

    alpha_map = np.zeros((H, W), dtype=np.float32)
    count_map = np.zeros((H, W), dtype=np.float32)

    # Paint per-face (use face min visibility)
    for fi in range(len(faces)):
        f = faces[fi]
        face_vis = min(visibility[f[0]], visibility[f[1]], visibility[f[2]])

        for vi in f:
            u, v = uvs[vi]
            px = int(np.clip(u * (W - 1), 0, W - 1))
            py = int(np.clip(v * (H - 1), 0, H - 1))
            r = 2
            for dy in range(-r, r + 1):
                for dx in range(-r, r + 1):
                    py2 = min(max(py + dy, 0), H - 1)
                    px2 = min(max(px + dx, 0), W - 1)
                    alpha_map[py2, px2] += face_vis
                    count_map[py2, px2] += 1.0

    # Average painted areas
    mask = count_map > 0
    alpha_map[mask] /= count_map[mask]

    # Fill unpainted areas with nearest value
    painted = count_map > 0
    if not painted.all():
        dist, indices = distance_transform_edt(~painted, return_indices=True)
        alpha_map[~painted] = alpha_map[indices[0][~painted], indices[1][~painted]]

    # Light blur for smooth edges
    alpha_map = gaussian_filter(alpha_map, sigma=1.5)

    # Apply (flip: glTF UV V-axis is inverted compared to image Y)
    alpha_map = np.flipud(alpha_map)
    pixels[:, :, 3] = (np.clip(alpha_map, 0, 1) * 255).astype(np.uint8)

    # Save new texture
    new_img = Image.fromarray(pixels, 'RGBA')
    img_buf = io.BytesIO()
    new_img.save(img_buf, format='PNG', optimize=True)
    new_tex_bytes = img_buf.getvalue()
    print(f"  Texture: {tex_len} → {len(new_tex_bytes)} bytes")

    # Append new texture to buffer (avoid resize issues)
    new_buf = bytearray(bytes(buf))
    pad = (4 - len(new_buf) % 4) % 4
    new_buf.extend(b'\x00' * pad)
    new_tex_off = len(new_buf)
    new_buf.extend(new_tex_bytes)

    # Update references
    ibv['byteOffset'] = new_tex_off
    ibv['byteLength'] = len(new_tex_bytes)
    img_info['mimeType'] = 'image/png'

    # Set alpha blend
    if gltf.get('materials'):
        gltf['materials'][0]['alphaMode'] = 'BLEND'
        gltf['materials'][0]['doubleSided'] = True

    gltf['buffers'][0]['byteLength'] = len(new_buf)

    print(f"  Done ({time.time()-t0:.1f}s)")
    return gltf, new_buf

# ─── Main ───

def main():
    input_path = sys.argv[1] if len(sys.argv) > 1 else r'C:\Users\SSAFY\Downloads\rigged_output.glb'
    output_path = sys.argv[2] if len(sys.argv) > 2 else r'C:\Users\SSAFY\Downloads\rigged_final.glb'

    print("=" * 60)
    print("  Post-processing Pipeline for UniRig GLB")
    print("=" * 60)
    print(f"  Input:  {input_path}")
    print(f"  Output: {output_path}")

    # Load
    print("\nLoading...")
    gltf, buf = read_glb(input_path)
    buf = bytearray(buf)
    prim = gltf['meshes'][0]['primitives'][0]
    attrs = prim['attributes']

    verts = read_acc(gltf, buf, attrs['POSITION']).copy()
    joints = read_acc(gltf, buf, attrs['JOINTS_0']).copy()
    weights = read_acc(gltf, buf, attrs['WEIGHTS_0']).copy()
    uvs = read_acc(gltf, buf, attrs['TEXCOORD_0']).copy() if 'TEXCOORD_0' in attrs else None
    faces = read_acc(gltf, buf, prim['indices']).reshape(-1, 3) if prim.get('indices') else None

    print(f"  {len(verts):,} verts, {len(faces):,} faces")

    # Step 1: Weight Sync
    new_joints, new_weights = step1_weight_sync(verts, joints, weights)

    # Write synced weights back to buffer
    j_acc = gltf['accessors'][attrs['JOINTS_0']]
    j_bv = gltf['bufferViews'][j_acc['bufferView']]
    j_off = j_bv.get('byteOffset', 0) + j_acc.get('byteOffset', 0)
    buf[j_off:j_off + new_joints.nbytes] = new_joints.tobytes()

    w_acc = gltf['accessors'][attrs['WEIGHTS_0']]
    w_bv = gltf['bufferViews'][w_acc['bufferView']]
    w_off = w_bv.get('byteOffset', 0) + w_acc.get('byteOffset', 0)
    buf[w_off:w_off + new_weights.nbytes] = new_weights.tobytes()

    # Step 2: Alpha Mask
    if uvs is not None and gltf.get('images'):
        gltf, buf = step2_alpha_mask(verts, uvs, faces, gltf, buf)
    else:
        print("\n[Step 2] Skipped (no UV/texture)")

    # Write
    print("\nWriting...")
    write_glb(gltf, bytes(buf), output_path)
    print(f"  Output: {output_path} ({os.path.getsize(output_path)/1024:.0f} KB)")

    print("\n  Pipeline complete!")
    print("  Step 1: Weight sync (anti-fragmentation)")
    print("  Step 2: Alpha mask (clothing-only visible)")

if __name__ == '__main__':
    main()
