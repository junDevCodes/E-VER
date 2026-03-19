"""
Clothing Mask Phase 2: Multi-view Rendering + SegFormer Parsing

Pipeline:
  1. Load rigged GLB via trimesh
  2. Render from 12 camera angles (pyrender headless)
  3. Run SegFormer clothes segmentation on each render
  4. Backproject pixel labels to mesh faces via depth buffer
  5. Multi-view voting → face labels
  6. Face labels → vertex alpha → COLOR_0 in GLB
  7. alphaMode: MASK + alphaCutoff: 0.5

Works on local GPU (RTX 4050) — no Colab needed.
"""
import json, struct, sys, os, time
import numpy as np
import trimesh
from PIL import Image

# ─── GLB I/O (reuse) ───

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

# ─── Step 1: Multi-view Rendering ───

def render_multiview(mesh, n_views=12, resolution=512):
    """Render mesh from n_views angles, return images + depth + camera matrices."""
    import pyrender

    scene = pyrender.Scene(ambient_light=[1.0, 1.0, 1.0])

    # Add mesh
    material = pyrender.MetallicRoughnessMaterial(
        baseColorFactor=[1.0, 1.0, 1.0, 1.0],
        metallicFactor=0.0,
        roughnessFactor=1.0,
    )

    # Get mesh with vertex colors as texture
    pr_mesh = pyrender.Mesh.from_trimesh(mesh)
    scene.add(pr_mesh)

    # Camera setup
    bounds = mesh.bounds
    center = mesh.centroid
    extent = np.linalg.norm(bounds[1] - bounds[0])
    cam_dist = extent * 1.2  # closer = avatar fills more of frame
    fov = 45.0

    camera = pyrender.PerspectiveCamera(yfov=np.radians(fov), aspectRatio=1.0)

    # Light
    light = pyrender.DirectionalLight(color=[1.0, 1.0, 1.0], intensity=3.0)

    renderer = pyrender.OffscreenRenderer(resolution, resolution)

    views = []
    angles = np.linspace(0, 2 * np.pi, n_views, endpoint=False)

    for i, angle in enumerate(angles):
        # Camera position: orbit around Y axis
        eye = center + np.array([
            cam_dist * np.sin(angle),
            extent * 0.1,  # slightly above center
            cam_dist * np.cos(angle),
        ])

        # Look-at matrix
        forward = center - eye
        forward = forward / np.linalg.norm(forward)
        right = np.cross(forward, [0, 1, 0])
        right = right / (np.linalg.norm(right) + 1e-8)
        up = np.cross(right, forward)

        cam_pose = np.eye(4)
        cam_pose[:3, 0] = right
        cam_pose[:3, 1] = up
        cam_pose[:3, 2] = -forward
        cam_pose[:3, 3] = eye

        # Add camera and light for this view
        cam_node = scene.add(camera, pose=cam_pose)
        light_node = scene.add(light, pose=cam_pose)

        # Render
        color, depth = renderer.render(scene)

        views.append({
            'color': color,
            'depth': depth,
            'cam_pose': cam_pose.copy(),
            'angle_deg': np.degrees(angle),
        })

        # Remove for next view
        scene.remove_node(cam_node)
        scene.remove_node(light_node)

    renderer.delete()
    return views, camera, cam_dist

# ─── Step 2: Segmentation ───

def segment_views(views):
    """Run SegFormer clothing segmentation on each rendered view."""
    from transformers import SegformerForSemanticSegmentation, SegformerImageProcessor
    import torch

    print("  Loading SegFormer model...")
    proc = SegformerImageProcessor.from_pretrained('mattmdjaga/segformer_b2_clothes')
    model = SegformerForSemanticSegmentation.from_pretrained('mattmdjaga/segformer_b2_clothes')
    model.eval()

    # Labels: 4=Upper-clothes, 7=Dress, 17=Scarf → KEEP
    KEEP_LABELS = {4, 7, 8, 17}  # Upper-clothes, Dress, Belt, Scarf

    for i, view in enumerate(views):
        img = Image.fromarray(view['color'])
        inputs = proc(images=img, return_tensors="pt")

        with torch.no_grad():
            outputs = model(**inputs)

        logits = outputs.logits  # (1, 18, H/4, W/4)
        upsampled = torch.nn.functional.interpolate(
            logits, size=(view['color'].shape[0], view['color'].shape[1]),
            mode='bilinear', align_corners=False
        )
        seg = upsampled.argmax(dim=1).squeeze().numpy()  # (H, W)

        # Binary mask: KEEP labels → 1, else → 0
        keep_mask = np.isin(seg, list(KEEP_LABELS)).astype(np.uint8)

        view['segmentation'] = seg
        view['keep_mask'] = keep_mask

        n_keep = keep_mask.sum()
        total = keep_mask.size
        print(f"    View {i} ({view['angle_deg']:.0f}°): {100*n_keep/total:.1f}% clothing")

        # Save debug images for first 3 views
        if i < 3:
            debug_dir = r'C:\Users\SSAFY\Downloads\debug_views'
            os.makedirs(debug_dir, exist_ok=True)
            Image.fromarray(view['color']).save(f'{debug_dir}/view_{i}_color.png')
            # Segmentation visualization
            seg_vis = np.zeros((*seg.shape, 3), dtype=np.uint8)
            seg_vis[seg == 4] = [0, 255, 0]    # Upper-clothes = green
            seg_vis[seg == 6] = [255, 0, 0]    # Pants = red
            seg_vis[seg == 11] = [255, 255, 0] # Face = yellow
            seg_vis[seg == 14] = [0, 0, 255]   # Left-arm = blue
            seg_vis[seg == 15] = [0, 0, 255]   # Right-arm = blue
            seg_vis[seg == 2] = [255, 0, 255]  # Hair = magenta
            Image.fromarray(seg_vis).save(f'{debug_dir}/view_{i}_seg.png')
            print(f"      Saved debug: {debug_dir}/view_{i}_*.png")

    return views

# ─── Step 3: Backproject to Faces ───

def render_face_id_pass(mesh, views, resolution=512):
    """
    Render face ID pass: each face gets a unique color.
    Returns per-pixel face index for each view.
    """
    import pyrender

    n_faces = len(mesh.faces)
    # Encode face ID as vertex color (R, G, B)
    face_colors = np.zeros((n_faces, 3), dtype=np.uint8)
    for i in range(n_faces):
        face_colors[i, 0] = (i >> 16) & 0xFF
        face_colors[i, 1] = (i >> 8) & 0xFF
        face_colors[i, 2] = i & 0xFF

    # Per-face → per-vertex colors (3 verts per face)
    vertex_face_colors = np.zeros((len(mesh.vertices), 4), dtype=np.uint8)
    vertex_face_colors[:, 3] = 255
    # Since mesh may share vertices, we create a new mesh with per-face vertices
    verts_expanded = mesh.vertices[mesh.faces.flatten()]
    faces_expanded = np.arange(len(verts_expanded)).reshape(-1, 3)
    colors_expanded = np.repeat(face_colors, 3, axis=0)
    colors_rgba = np.ones((len(colors_expanded), 4), dtype=np.uint8) * 255
    colors_rgba[:, :3] = colors_expanded

    id_mesh = trimesh.Trimesh(
        vertices=verts_expanded,
        faces=faces_expanded,
        vertex_colors=colors_rgba,
        process=False,
    )

    scene = pyrender.Scene(ambient_light=[1.0, 1.0, 1.0], bg_color=[0, 0, 0, 0])
    # Use unlit material to get exact face colors
    pr_mesh = pyrender.Mesh.from_trimesh(id_mesh, smooth=False)
    scene.add(pr_mesh)

    camera = pyrender.PerspectiveCamera(yfov=np.radians(45.0), aspectRatio=1.0)
    renderer = pyrender.OffscreenRenderer(resolution, resolution)

    face_id_maps = []
    for vi, view in enumerate(views):
        cam_node = scene.add(camera, pose=view['cam_pose'])
        color, _ = renderer.render(scene, flags=pyrender.constants.RenderFlags.FLAT)
        scene.remove_node(cam_node)

        # Decode face IDs from RGB
        r, g, b = color[:, :, 0].astype(np.int32), color[:, :, 1].astype(np.int32), color[:, :, 2].astype(np.int32)
        face_ids = (r << 16) | (g << 8) | b
        # Background (black) = 0, which is also face 0. Mark background as -1
        bg_mask = (color[:, :, 0] == 0) & (color[:, :, 1] == 0) & (color[:, :, 2] == 0)
        face_ids[bg_mask] = -1

        face_id_maps.append(face_ids)

    renderer.delete()
    return face_id_maps

def backproject_to_faces(mesh, views, camera, cam_dist, resolution=512):
    """
    Use face ID pass rendering to map segmentation labels to faces.
    Much more accurate than ray casting.
    """
    n_faces = len(mesh.faces)
    keep_votes = np.zeros(n_faces, dtype=np.float32)
    hide_votes = np.zeros(n_faces, dtype=np.float32)
    visible_count = np.zeros(n_faces, dtype=np.float32)

    # Use same resolution as the color renders
    actual_res = views[0]['color'].shape[0]
    print(f"  Rendering face ID passes ({actual_res}x{actual_res})...")
    face_id_maps = render_face_id_pass(mesh, views, actual_res)

    for vi, (view, fid_map) in enumerate(zip(views, face_id_maps)):
        keep_mask = view['keep_mask']
        H, W = keep_mask.shape

        # For each pixel with a valid face ID, vote
        valid = fid_map >= 0
        fids = fid_map[valid]
        keeps = keep_mask[valid]

        for fi, is_keep in zip(fids, keeps):
            if fi < n_faces:
                if is_keep:
                    keep_votes[fi] += 1
                else:
                    hide_votes[fi] += 1
                visible_count[fi] += 1

        n_visible = (fid_map >= 0).sum()
        print(f"    View {vi} ({view['angle_deg']:.0f}°): {n_visible:,} pixels mapped")

    return keep_votes, hide_votes, visible_count

# ─── Step 4: Face Labels → Vertex Alpha → GLB ───

def apply_mask_to_glb(input_path, output_path, mesh, keep_votes, hide_votes, visible_count):
    """Write vertex color alpha based on face voting results."""
    gltf, buf = read_glb(input_path)
    buf = bytearray(bytes(buf))

    prim = gltf['meshes'][0]['primitives'][0]
    attrs = prim['attributes']
    verts = read_acc(gltf, buf, attrs['POSITION'])
    N = len(verts)
    n_faces = len(mesh.faces)

    # Read face indices
    faces_glb = read_acc(gltf, buf, prim['indices']).reshape(-1, 3).astype(np.int32)

    # Y-position hard overrides (head/neck always hide regardless of AI)
    y_vals = verts[:, 1]
    y_max, y_min_v = y_vals.max(), y_vals.min()
    y_range = y_max - y_min_v
    NECK_Y = y_max - y_range * 0.10  # top 10% = head triangle only

    face_keep = np.ones(n_faces, dtype=bool)
    undecided = set()
    forced_hide = 0

    for fi in range(n_faces):
        # Hard override: if face center above neck → always hide
        face_y_avg = np.mean([y_vals[int(v)] for v in faces_glb[fi]])
        if face_y_avg > NECK_Y:
            face_keep[fi] = False
            forced_hide += 1
            continue

        if visible_count[fi] > 0:
            keep_ratio = keep_votes[fi] / (keep_votes[fi] + hide_votes[fi] + 1e-8)
            if keep_ratio < 0.3:
                face_keep[fi] = False
        else:
            face_keep[fi] = True
            undecided.add(fi)

    print(f"  Forced hide (head/neck Y>{NECK_Y:.3f}): {forced_hide:,}")

    decided = n_faces - len(undecided)
    n_keep_decided = sum(1 for fi in range(n_faces) if fi not in undecided and face_keep[fi])
    print(f"  Multi-view decided: {decided:,} ({n_keep_decided:,} keep, {decided - n_keep_decided:,} hide)")
    print(f"  Undecided (no votes): {len(undecided):,}")

    # ── Undecided faces: HIDE by default ──
    # Only AI-confirmed clothing is visible. Everything else = hidden.
    # For webcam overlay, hiding too much > showing skin fragments.
    for fi in undecided:
        face_keep[fi] = False

    print(f"  Undecided → all hidden: {len(undecided):,}")

    # Build face adjacency for cleanup
    from collections import defaultdict, deque
    edge_to_faces = defaultdict(list)
    eps = 1e-4
    for fi in range(n_faces):
        v0, v1, v2 = int(faces_glb[fi, 0]), int(faces_glb[fi, 1]), int(faces_glb[fi, 2])
        def vkey(vi):
            p = verts[vi]
            return (round(p[0]/eps), round(p[1]/eps), round(p[2]/eps))
        k0, k1, k2 = vkey(v0), vkey(v1), vkey(v2)
        for edge in [(k0,k1), (k1,k2), (k0,k2)]:
            e = tuple(sorted(edge))
            edge_to_faces[e].append(fi)

    face_adj = defaultdict(set)
    for faces_list in edge_to_faces.values():
        for a in faces_list:
            for b in faces_list:
                if a != b:
                    face_adj[a].add(b)

    # ── Morphological cleanup: remove noise (reuse face_adj from BFS) ──
    print("  Cleaning up noise (face adjacency voting)...")

    # 5 rounds of majority voting
    for round_i in range(5):
        new_keep = face_keep.copy()
        flipped = 0
        for fi in range(n_faces):
            neighbors = face_adj.get(fi, set())
            if len(neighbors) < 2:
                continue
            n_keep = sum(1 for n in neighbors if face_keep[n])
            n_hide = len(neighbors) - n_keep

            # Flip if strong supermajority disagrees
            if face_keep[fi] and n_hide > n_keep * 3:
                new_keep[fi] = False  # isolated keep in hide region → hide
                flipped += 1
            elif not face_keep[fi] and n_keep > n_hide * 3:
                new_keep[fi] = True   # isolated hide in keep region → keep
                flipped += 1
        face_keep = new_keep
        if flipped == 0:
            break
        print(f"    Round {round_i+1}: flipped {flipped:,} faces")

    n_keep_faces = face_keep.sum()
    print(f"  Final labels: {n_keep_faces:,} keep / {n_faces - n_keep_faces:,} hide")

    # Face labels → vertex alpha
    # For GLB faces (from indices), map face label to constituent vertices
    faces_glb = read_acc(gltf, buf, prim['indices']).reshape(-1, 3).astype(np.int32)
    vertex_keep = np.zeros(N, dtype=np.float32)
    vertex_total = np.zeros(N, dtype=np.float32)

    for fi in range(len(faces_glb)):
        for vi in faces_glb[fi]:
            vertex_total[vi] += 1
            if face_keep[fi]:
                vertex_keep[vi] += 1

    # Vertex alpha: keep if majority of adjacent faces say keep
    alpha = np.zeros(N, dtype=np.float32)
    for i in range(N):
        if vertex_total[i] > 0:
            alpha[i] = 1.0 if vertex_keep[i] / vertex_total[i] > 0.4 else 0.0
        else:
            alpha[i] = 1.0  # unconnected → keep

    n_vis = (alpha > 0.5).sum()
    print(f"  Vertex alpha: {n_vis:,} visible ({100*n_vis/N:.1f}%)")

    # Write COLOR_0
    colors = np.ones((N, 4), dtype=np.uint8) * 255
    colors[:, 3] = (alpha * 255).astype(np.uint8)

    buf2 = bytearray(bytes(buf))
    pad = (4 - len(buf2) % 4) % 4
    buf2.extend(b'\x00' * pad)
    color_offset = len(buf2)
    buf2.extend(colors.tobytes())

    bv_idx = len(gltf['bufferViews'])
    gltf['bufferViews'].append({
        "buffer": 0, "byteOffset": color_offset,
        "byteLength": len(colors.tobytes()), "target": 34962,
    })

    acc_idx = len(gltf['accessors'])
    gltf['accessors'].append({
        "bufferView": bv_idx, "componentType": 5121,
        "count": N, "type": "VEC4", "normalized": True,
    })

    prim['attributes']['COLOR_0'] = acc_idx

    if gltf.get('materials'):
        gltf['materials'][0]['alphaMode'] = 'MASK'
        gltf['materials'][0]['alphaCutoff'] = 0.5
        gltf['materials'][0]['doubleSided'] = True

    gltf['buffers'][0]['byteLength'] = len(buf2)

    jb = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    while len(jb) % 4: jb += b' '
    bd = bytes(buf2)
    while len(bd) % 4: bd += b'\x00'
    with open(output_path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(bd)))
        f.write(struct.pack('<II', len(jb), 0x4E4F534A))
        f.write(jb)
        f.write(struct.pack('<II', len(bd), 0x004E4942))
        f.write(bd)

    print(f"  Output: {output_path} ({os.path.getsize(output_path)/1024:.0f} KB)")

# ─── Main ───

def main():
    input_path = sys.argv[1] if len(sys.argv) > 1 else r'C:\Users\SSAFY\Downloads\rigged_output.glb'
    output_path = sys.argv[2] if len(sys.argv) > 2 else r'C:\Users\SSAFY\Downloads\rigged_clothing_p2.glb'

    print("=" * 60)
    print("  Clothing Mask Phase 2: Multi-view + SegFormer")
    print("=" * 60)
    t0 = time.time()

    # Load mesh via trimesh
    print("\n[1] Loading mesh...")
    mesh = trimesh.load(input_path, force='mesh')
    print(f"  Vertices: {len(mesh.vertices):,}, Faces: {len(mesh.faces):,}")

    # Render multi-view
    print("\n[2] Rendering 12 views...")
    views, camera, cam_dist = render_multiview(mesh, n_views=16, resolution=768)

    # Segment each view
    print("\n[3] Running SegFormer clothing segmentation...")
    views = segment_views(views)

    # Backproject to faces
    print("\n[4] Backprojecting labels to mesh faces...")
    keep_votes, hide_votes, visible_count = backproject_to_faces(
        mesh, views, camera, cam_dist, resolution=512
    )

    visible_faces = (visible_count > 0).sum()
    print(f"  Faces with votes: {visible_faces:,} / {len(mesh.faces):,}")

    # Apply to GLB
    print("\n[5] Writing masked GLB...")
    apply_mask_to_glb(input_path, output_path, mesh, keep_votes, hide_votes, visible_count)

    print(f"\n  Total time: {time.time()-t0:.1f}s")
    print("  Done!")

if __name__ == '__main__':
    main()
