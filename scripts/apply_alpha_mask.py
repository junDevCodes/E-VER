"""
Apply alpha mask to rigged GLB: hide non-clothing areas (skin, pants, head).

Approach: Paint alpha=0 on texture for non-clothing UV regions.
- Upper clothing (jacket/shirt): visible (alpha=255)
- Skin (arms, hands, neck): invisible (alpha=0)
- Head: invisible (alpha=0)
- Lower body (pants, legs, feet): invisible (alpha=0)

Vertex Y position → UV mapping → texture alpha channel
"""
import json, struct, sys, os
import numpy as np
from PIL import Image
import io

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
    dt = {5121:np.uint8, 5123:np.uint16, 5125:np.uint32, 5126:np.float32}[a['componentType']]
    nc = {'SCALAR':1, 'VEC2':2, 'VEC3':3, 'VEC4':4}[a['type']]
    n = a['count']
    off = bv.get('byteOffset',0) + a.get('byteOffset',0)
    d = np.frombuffer(buf, dtype=dt, count=n*nc, offset=off)
    return d.reshape(n,nc) if nc > 1 else d

def main():
    input_path = sys.argv[1] if len(sys.argv) > 1 else r'C:\Users\SSAFY\Downloads\rigged_output.glb'
    output_path = sys.argv[2] if len(sys.argv) > 2 else r'C:\Users\SSAFY\Downloads\rigged_masked.glb'

    print("=== Alpha Mask: Hide Non-Clothing ===")

    gltf, buf = read_glb(input_path)
    buf = bytearray(buf)
    prim = gltf['meshes'][0]['primitives'][0]
    attrs = prim['attributes']

    verts = read_acc(gltf, buf, attrs['POSITION'])
    uvs = read_acc(gltf, buf, attrs['TEXCOORD_0'])
    faces = read_acc(gltf, buf, prim['indices']).reshape(-1, 3)

    N = len(verts)
    y = verts[:, 1]
    x = verts[:, 0]
    y_min, y_max = y.min(), y.max()
    y_range = y_max - y_min
    x_center = (x.min() + x.max()) / 2
    x_half = (x.max() - x.min()) / 2

    print(f"  Vertices: {N:,}")
    print(f"  Y range: [{y_min:.3f}, {y_max:.3f}]")

    # ── Per-vertex visibility classification ──
    # Normalized Y: 0=bottom, 1=top
    y_norm = (y - y_min) / y_range

    visibility = np.zeros(N, dtype=np.float32)

    # Thresholds (tuned for typical clothed upper body)
    HEAD_Y = 0.88        # top 12% = head
    NECK_TOP = 0.83      # neck area
    SHOULDER_Y = 0.72    # shoulder line
    SLEEVE_END_Y = 0.55  # where sleeves end (wrist level)
    WAIST_Y = 0.48       # waist / shirt bottom
    HIP_Y = 0.38         # hip line

    # X thresholds for arm detection
    ARM_X_THRESH = x_half * 0.45  # beyond 45% from center = arm area

    for i in range(N):
        yn = y_norm[i]
        x_dist = abs(x[i] - x_center)

        if yn > HEAD_Y:
            # Head: invisible
            visibility[i] = 0.0
        elif yn > NECK_TOP:
            # Neck: fade out
            t = (yn - NECK_TOP) / (HEAD_Y - NECK_TOP)
            visibility[i] = 1.0 - t
        elif yn > SHOULDER_Y:
            if x_dist > ARM_X_THRESH * 1.5:
                # Far outer arm (skin): invisible
                visibility[i] = 0.0
            elif x_dist > ARM_X_THRESH:
                # Shoulder/sleeve area: visible
                visibility[i] = 1.0
            else:
                # Upper chest/back: visible
                visibility[i] = 1.0
        elif yn > SLEEVE_END_Y:
            if x_dist > ARM_X_THRESH * 1.8:
                # Forearm/hand (skin): invisible
                visibility[i] = 0.0
            elif x_dist > ARM_X_THRESH * 1.3:
                # Sleeve edge: fade
                t = (x_dist - ARM_X_THRESH * 1.3) / (ARM_X_THRESH * 0.5)
                visibility[i] = max(0, 1.0 - t)
            else:
                # Main clothing body: visible
                visibility[i] = 1.0
        elif yn > WAIST_Y:
            # Waist area: shirt bottom, fade out
            t = (WAIST_Y + 0.05 - yn) / 0.05 if yn < WAIST_Y + 0.05 else 0.0
            if x_dist > ARM_X_THRESH * 1.5:
                visibility[i] = 0.0  # arm skin
            else:
                visibility[i] = max(0, 1.0 - t * 0.7)
        elif yn > HIP_Y:
            # Hip transition: fade to invisible
            t = (yn - HIP_Y) / (WAIST_Y - HIP_Y)
            visibility[i] = t * 0.3
        else:
            # Legs/feet: invisible
            visibility[i] = 0.0

    n_visible = (visibility > 0.5).sum()
    n_hidden = (visibility < 0.1).sum()
    print(f"  Visible (>50%): {n_visible:,} ({100*n_visible/N:.1f}%)")
    print(f"  Hidden (<10%):  {n_hidden:,} ({100*n_hidden/N:.1f}%)")

    # ── Paint alpha on texture ──
    print("\n  Painting alpha mask on texture...")

    # Load texture
    img_info = gltf['images'][0]
    ibv = gltf['bufferViews'][img_info['bufferView']]
    tex_off = ibv.get('byteOffset', 0)
    tex_len = ibv['byteLength']
    tex_bytes = bytes(buf[tex_off:tex_off + tex_len])

    img = Image.open(io.BytesIO(tex_bytes)).convert('RGBA')
    W, H = img.size
    pixels = np.array(img)  # (H, W, 4)

    # Create alpha channel from vertex visibility → UV mapping
    # For each face, paint its visibility onto the texture
    alpha_map = np.zeros((H, W), dtype=np.float32)
    count_map = np.zeros((H, W), dtype=np.float32)

    for fi in range(len(faces)):
        f = faces[fi]
        # Face visibility = min of vertex visibilities
        face_vis = min(visibility[f[0]], visibility[f[1]], visibility[f[2]])

        # Get UV coords for this face's vertices
        for vi in f:
            u, v = uvs[vi]
            # glTF UV: (0,0) = top-left, V is flipped
            px = int(np.clip(u * (W - 1), 0, W - 1))
            py = int(np.clip(v * (H - 1), 0, H - 1))

            # Paint a small area around this UV point
            r = 3  # pixel radius
            for dy in range(-r, r + 1):
                for dx in range(-r, r + 1):
                    py2 = np.clip(py + dy, 0, H - 1)
                    px2 = np.clip(px + dx, 0, W - 1)
                    alpha_map[py2, px2] += face_vis
                    count_map[py2, px2] += 1.0

    # Average and apply
    mask = count_map > 0
    alpha_map[mask] /= count_map[mask]

    # Dilate the painted areas to fill gaps
    from scipy.ndimage import maximum_filter, minimum_filter
    # Fill unpainted areas with nearest painted value
    painted = count_map > 0
    if not painted.all():
        from scipy.ndimage import distance_transform_edt
        dist, indices = distance_transform_edt(~painted, return_indices=True)
        alpha_map[~painted] = alpha_map[indices[0][~painted], indices[1][~painted]]

    # Smooth the alpha slightly
    from scipy.ndimage import gaussian_filter
    alpha_map = gaussian_filter(alpha_map, sigma=2.0)

    # Apply to texture
    alpha_uint8 = (np.clip(alpha_map, 0, 1) * 255).astype(np.uint8)
    pixels[:, :, 3] = alpha_uint8

    # Save new texture
    new_img = Image.fromarray(pixels, 'RGBA')
    img_buf = io.BytesIO()
    new_img.save(img_buf, format='PNG', optimize=True)
    new_tex_bytes = img_buf.getvalue()

    print(f"  New texture: {len(new_tex_bytes)} bytes (was {tex_len})")

    # Replace texture in buffer
    # Copy to new buffer to avoid resize issues with numpy views
    buf = bytearray(bytes(buf))
    pad = (4 - len(buf) % 4) % 4
    buf.extend(b'\x00' * pad)
    new_tex_off = len(buf)
    buf.extend(new_tex_bytes)

    ibv['byteOffset'] = new_tex_off
    ibv['byteLength'] = len(new_tex_bytes)
    img_info['mimeType'] = 'image/png'

    # Set material to alpha blend
    if gltf.get('materials'):
        mat = gltf['materials'][0]
        mat['alphaMode'] = 'BLEND'
        mat['doubleSided'] = True

    # Update buffer length
    gltf['buffers'][0]['byteLength'] = len(buf)

    # Write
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
