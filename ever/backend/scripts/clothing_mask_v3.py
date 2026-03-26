"""
Clothing Mask v3: Multi-view Vertex Projection + SegFormer

Simplified approach: project each vertex to 2D screen, sample segmentation label.
No face ID pass, no trimesh dependency for backprojection.

Pipeline:
  1. Load GLB directly (verts, faces, texture)
  2. Render 16 views via pyrender (color + depth)
  3. SegFormer on each rendered image
  4. Project 960K vertices to each view's screen coords
  5. Depth-test for visibility, sample segmentation label
  6. Per-vertex voting → vertex color alpha
  7. Head/neck hard override by Y position
  8. Adjacency smoothing (co-located vertex groups)
"""
import json, struct, sys, os, time
import numpy as np
from PIL import Image
import trimesh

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
    nc = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
    n = a['count']
    off = bv.get('byteOffset',0) + a.get('byteOffset',0)
    d = np.frombuffer(buf, dtype=dt, count=n*nc, offset=off)
    return d.reshape(n,nc) if nc > 1 else d

def main():
    input_path = sys.argv[1] if len(sys.argv) > 1 else r'C:\Users\SSAFY\Downloads\rigged_output.glb'
    output_path = sys.argv[2] if len(sys.argv) > 2 else r'C:\Users\SSAFY\Downloads\rigged_clothing_v3.glb'
    RES = 768
    N_VIEWS = 16

    print("=" * 60)
    print("  Clothing Mask v3: Vertex Projection + SegFormer")
    print("=" * 60)
    t0 = time.time()

    # ── 1. Load ──
    print("\n[1] Loading...")
    gltf, buf = read_glb(input_path)
    prim = gltf['meshes'][0]['primitives'][0]
    attrs = prim['attributes']
    verts = read_acc(gltf, buf, attrs['POSITION']).copy()
    N = len(verts)
    print(f"  {N:,} vertices")

    mesh = trimesh.load(input_path, force='mesh')

    # ── 2. Render multi-view ──
    print(f"\n[2] Rendering {N_VIEWS} views ({RES}x{RES})...")
    import pyrender

    scene = pyrender.Scene(ambient_light=[1.0, 1.0, 1.0])
    pr_mesh = pyrender.Mesh.from_trimesh(mesh)
    scene.add(pr_mesh)

    bounds = mesh.bounds
    center = mesh.centroid
    extent = np.linalg.norm(bounds[1] - bounds[0])
    cam_dist = extent * 1.2
    fov = 45.0

    camera = pyrender.PerspectiveCamera(yfov=np.radians(fov), aspectRatio=1.0)
    light = pyrender.DirectionalLight(color=[1.0, 1.0, 1.0], intensity=3.0)
    renderer = pyrender.OffscreenRenderer(RES, RES)

    views = []
    for i, angle in enumerate(np.linspace(0, 2*np.pi, N_VIEWS, endpoint=False)):
        eye = center + np.array([cam_dist*np.sin(angle), extent*0.1, cam_dist*np.cos(angle)])
        forward = (center - eye); forward /= np.linalg.norm(forward)
        right = np.cross(forward, [0,1,0]); right /= (np.linalg.norm(right)+1e-8)
        up = np.cross(right, forward)
        cam_pose = np.eye(4)
        cam_pose[:3,0]=right; cam_pose[:3,1]=up; cam_pose[:3,2]=-forward; cam_pose[:3,3]=eye

        cn = scene.add(camera, pose=cam_pose)
        ln = scene.add(light, pose=cam_pose)
        color, depth = renderer.render(scene)
        scene.remove_node(cn); scene.remove_node(ln)

        views.append({'color': color, 'depth': depth, 'cam_pose': cam_pose, 'angle': np.degrees(angle)})

    renderer.delete()

    # ── 3. SegFormer ──
    print(f"\n[3] SegFormer segmentation...")
    from transformers import SegformerForSemanticSegmentation, SegformerImageProcessor
    import torch

    proc = SegformerImageProcessor.from_pretrained('mattmdjaga/segformer_b2_clothes')
    model = SegformerForSemanticSegmentation.from_pretrained('mattmdjaga/segformer_b2_clothes')
    model.eval()
    KEEP_LABELS = {4, 7, 8, 17}  # Upper-clothes, Dress, Belt, Scarf

    for i, v in enumerate(views):
        img = Image.fromarray(v['color'])
        inputs = proc(images=img, return_tensors="pt")
        with torch.no_grad():
            out = model(**inputs)
        seg = torch.nn.functional.interpolate(out.logits, size=(RES, RES), mode='bilinear', align_corners=False)
        seg = seg.argmax(dim=1).squeeze().numpy()
        v['keep_mask'] = np.isin(seg, list(KEEP_LABELS)).astype(np.uint8)
        print(f"    View {i} ({v['angle']:.0f}°): {100*v['keep_mask'].mean():.1f}% clothing")

    # ── 4. Vertex projection + label sampling ──
    print(f"\n[4] Projecting {N:,} vertices to {N_VIEWS} views...")

    keep_votes = np.zeros(N, dtype=np.float32)
    hide_votes = np.zeros(N, dtype=np.float32)

    f = 1.0 / np.tan(np.radians(fov) / 2.0)
    verts_homo = np.hstack([verts, np.ones((N, 1))])

    for vi, v in enumerate(views):
        cam_inv = np.linalg.inv(v['cam_pose'])
        vc = (cam_inv @ verts_homo.T).T[:, :3]  # camera space

        in_front = vc[:, 2] < -0.01
        z = -vc[:, 2]

        px = (vc[:, 0] / (-vc[:, 2] + 1e-8)) * f * (RES/2) + RES/2
        py = (-vc[:, 1] / (-vc[:, 2] + 1e-8)) * f * (RES/2) + RES/2

        px_i = np.clip(px.astype(int), 0, RES-1)
        py_i = np.clip(py.astype(int), 0, RES-1)

        # Visibility: depth test
        rendered_depth = v['depth'][py_i, px_i]
        tol = extent * 0.01  # 1% of mesh extent
        visible = in_front & (rendered_depth > 0) & (np.abs(z - rendered_depth) < tol)

        # On-screen check
        on_screen = (px >= 0) & (px < RES) & (py >= 0) & (py < RES)
        visible = visible & on_screen

        keep_mask = v['keep_mask']
        for i in np.where(visible)[0]:
            if keep_mask[py_i[i], px_i[i]]:
                keep_votes[i] += 1
            else:
                hide_votes[i] += 1

        n_vis = visible.sum()
        print(f"    View {vi} ({v['angle']:.0f}°): {n_vis:,} vertices visible")

    total_voted = (keep_votes + hide_votes > 0).sum()
    print(f"  Total vertices with votes: {total_voted:,} / {N:,} ({100*total_voted/N:.1f}%)")

    # ── 5. Vertex alpha decision ──
    print(f"\n[5] Computing vertex alpha...")

    alpha = np.ones(N, dtype=np.float32)  # default: keep

    # Head/neck Y hard override
    y_max = verts[:, 1].max()
    y_range = verts[:, 1].ptp()
    HEAD_Y = y_max - y_range * 0.14  # top 14% (head triangle + upper neck)
    NECK_Y = y_max - y_range * 0.18  # top 18% (neck skin — only hide if AI also says hide)

    for i in range(N):
        if verts[i, 1] > HEAD_Y:
            alpha[i] = 0.0  # definite head → always hide
        elif verts[i, 1] > NECK_Y:
            # Neck zone: hide unless AI strongly says clothing
            if keep_votes[i] <= hide_votes[i]:
                alpha[i] = 0.0
        elif keep_votes[i] + hide_votes[i] > 0:
            # Has votes: use AI result
            keep_ratio = keep_votes[i] / (keep_votes[i] + hide_votes[i])
            alpha[i] = 1.0 if keep_ratio > 0.5 else 0.0
        else:
            # No votes: hide (undecided = not confirmed as clothing)
            alpha[i] = 0.0

    # ── 6. Co-located vertex sync (anti-fragmentation) ──
    print("  Syncing co-located vertices...")
    eps = 1e-4
    pos_keys = np.round(verts / eps).astype(np.int64)
    key_hash = pos_keys[:, 0] * 10000000000 + pos_keys[:, 1] * 100000 + pos_keys[:, 2]
    _, inverse, counts = np.unique(key_hash, return_inverse=True, return_counts=True)
    n_groups = len(counts)

    # Group vote: majority within co-located group
    group_keep = np.zeros(n_groups, dtype=np.float32)
    group_total = np.zeros(n_groups, dtype=np.float32)
    np.add.at(group_keep, inverse, alpha)
    np.add.at(group_total, inverse, 1.0)
    group_alpha = (group_keep / np.maximum(group_total, 1)) > 0.5
    alpha = group_alpha[inverse].astype(np.float32)

    n_vis = (alpha > 0.5).sum()
    n_hid = (alpha < 0.5).sum()
    print(f"  Visible: {n_vis:,} ({100*n_vis/N:.1f}%)")
    print(f"  Hidden:  {n_hid:,} ({100*n_hid/N:.1f}%)")

    # ── 7. Write GLB with COLOR_0 ──
    print(f"\n[6] Writing GLB...")
    buf = bytearray(bytes(buf))

    colors = np.ones((N, 4), dtype=np.uint8) * 255
    colors[:, 3] = (alpha * 255).astype(np.uint8)

    buf2 = bytearray(bytes(buf))
    pad = (4 - len(buf2) % 4) % 4
    buf2.extend(b'\x00' * pad)
    color_off = len(buf2)
    buf2.extend(colors.tobytes())

    bv_idx = len(gltf['bufferViews'])
    gltf['bufferViews'].append({"buffer":0, "byteOffset":color_off, "byteLength":len(colors.tobytes()), "target":34962})
    acc_idx = len(gltf['accessors'])
    gltf['accessors'].append({"bufferView":bv_idx, "componentType":5121, "count":N, "type":"VEC4", "normalized":True})
    prim['attributes']['COLOR_0'] = acc_idx

    if gltf.get('materials'):
        gltf['materials'][0]['alphaMode'] = 'MASK'
        gltf['materials'][0]['alphaCutoff'] = 0.5
        gltf['materials'][0]['doubleSided'] = True

    gltf['buffers'][0]['byteLength'] = len(buf2)

    jb = json.dumps(gltf, separators=(',',':')).encode('utf-8')
    while len(jb) % 4: jb += b' '
    bd = bytes(buf2)
    while len(bd) % 4: bd += b'\x00'
    with open(output_path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12+8+len(jb)+8+len(bd)))
        f.write(struct.pack('<II', len(jb), 0x4E4F534A))
        f.write(jb)
        f.write(struct.pack('<II', len(bd), 0x004E4942))
        f.write(bd)

    print(f"\n  Output: {output_path} ({os.path.getsize(output_path)/1024:.0f} KB)")
    print(f"  Total time: {time.time()-t0:.1f}s")
    print("  Done!")

if __name__ == '__main__':
    main()
