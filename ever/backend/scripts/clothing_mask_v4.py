"""
Clothing Mask v4: Group-First Vectorized + Improved Label Policy

Improvements over v3:
  1. Co-located vertex groups resolved FIRST → representative point projection
  2. Fully vectorized voting (no Python per-vertex loop)
  3. Label policy: keep/hide/abstain (Background = abstain, not hide)
  4. Skin labels get 2x hide weight (arm boundary bleed fix)
  5. Upper-body zoom views added (equator + elevated + zoom)
  6. Y hard override → fallback only (AI semantic is primary)
  7. Metrics output for benchmarking

Usage: python clothing_mask_v4.py [input.glb] [output.glb]
"""
import json, struct, sys, os, time
import numpy as np
import trimesh
from PIL import Image

# ─── GLB I/O (reuse from v3) ───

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

# ─── Label Policy ───

# SegFormer mattmdjaga/segformer_b2_clothes labels:
# 0=Background, 1=Hat, 2=Hair, 3=Sunglasses, 4=Upper-clothes, 5=Skirt,
# 6=Pants, 7=Dress, 8=Belt, 9=Left-shoe, 10=Right-shoe, 11=Face,
# 12=Left-leg, 13=Right-leg, 14=Left-arm, 15=Right-arm, 16=Bag, 17=Scarf

STRONG_KEEP = {4, 17}        # Upper-clothes, Scarf
CONDITIONAL_KEEP = {7}        # Dress (keep only if connected to torso)
STRONG_HIDE = {2, 6, 9, 10, 11, 12, 13, 14, 15}  # Hair, Pants, Shoes, Face, Arms, Legs
SKIN_LABELS = {11, 14, 15}   # Face, Left-arm, Right-arm → 2x hide weight
ABSTAIN = {0, 1, 3, 8, 16}   # Background, Hat, Sunglasses, Belt, Bag → no vote

def label_to_vote(label):
    """Returns (keep_weight, hide_weight)."""
    if label in STRONG_KEEP:
        return (1.0, 0.0)
    if label in CONDITIONAL_KEEP:
        return (0.5, 0.0)
    if label in SKIN_LABELS:
        return (0.0, 2.0)  # 2x hide for skin (boundary bleed fix)
    if label in STRONG_HIDE:
        return (0.0, 1.0)
    # ABSTAIN
    return (0.0, 0.0)

# Vectorized version
def labels_to_votes(labels):
    """Vectorized: array of labels → (keep_weights, hide_weights)."""
    keep = np.zeros(len(labels), dtype=np.float32)
    hide = np.zeros(len(labels), dtype=np.float32)

    for label, (kw, hw) in [(l, label_to_vote(l)) for l in set(labels)]:
        mask = labels == label
        keep[mask] = kw
        hide[mask] = hw

    return keep, hide

# ─── Camera Views ───

def generate_camera_views(center, extent, n_equator=12, n_elevated=4, n_zoom=4):
    """Generate camera poses: equator + elevated + upper-body zoom."""
    cam_dist = extent * 1.2
    zoom_dist = extent * 0.7  # closer for zoom views
    views = []

    # Equator views (full body)
    for angle in np.linspace(0, 2*np.pi, n_equator, endpoint=False):
        eye = center + np.array([cam_dist*np.sin(angle), extent*0.05, cam_dist*np.cos(angle)])
        views.append(('equator', eye, center))

    # Elevated views (slight top-down, catches head/shoulders)
    for angle in np.linspace(0, 2*np.pi, n_elevated, endpoint=False):
        eye = center + np.array([cam_dist*np.sin(angle)*0.8, extent*0.4, cam_dist*np.cos(angle)*0.8])
        views.append(('elevated', eye, center))

    # Upper-body zoom (tighter crop on torso, better segmentation resolution)
    torso_center = center + np.array([0, extent * 0.15, 0])
    for angle in np.linspace(0, 2*np.pi, n_zoom, endpoint=False):
        eye = torso_center + np.array([zoom_dist*np.sin(angle), extent*0.1, zoom_dist*np.cos(angle)])
        views.append(('zoom', eye, torso_center))

    return views

def build_cam_pose(eye, target):
    """Build 4x4 camera pose matrix (OpenGL: look down -Z)."""
    forward = target - eye
    forward = forward / (np.linalg.norm(forward) + 1e-8)
    right = np.cross(forward, [0, 1, 0])
    right = right / (np.linalg.norm(right) + 1e-8)
    up = np.cross(right, forward)
    M = np.eye(4)
    M[:3, 0] = right
    M[:3, 1] = up
    M[:3, 2] = -forward
    M[:3, 3] = eye
    return M

# ─── Main ───

def main():
    input_path = sys.argv[1] if len(sys.argv) > 1 else r'C:\Users\SSAFY\Downloads\rigged_output.glb'
    output_path = sys.argv[2] if len(sys.argv) > 2 else r'C:\Users\SSAFY\Downloads\rigged_masked_v4.glb'
    debug_dir = sys.argv[3] if len(sys.argv) > 3 else r'C:\Users\SSAFY\Downloads\debug_v4'
    RES = 768

    os.makedirs(debug_dir, exist_ok=True)
    metrics = {}

    print("=" * 60)
    print("  Clothing Mask v4: Group-First + Vectorized")
    print("=" * 60)
    t_total = time.time()

    # ── 1. Load + Group ──
    print("\n[1] Loading + grouping co-located vertices...")
    t0 = time.time()

    gltf, buf = read_glb(input_path)
    prim = gltf['meshes'][0]['primitives'][0]
    attrs = prim['attributes']
    verts = read_acc(gltf, buf, attrs['POSITION']).copy()
    N = len(verts)

    # Group by position (co-located vertices)
    eps = 1e-4
    pos_keys = np.round(verts / eps).astype(np.int64)
    _, group_inverse, group_counts = np.unique(
        pos_keys, axis=0, return_inverse=True, return_counts=True
    )
    n_groups = len(group_counts)

    # Representative vertex per group (first occurrence)
    group_first = np.zeros(n_groups, dtype=np.int64)
    seen = np.zeros(n_groups, dtype=bool)
    for i in range(N):
        g = group_inverse[i]
        if not seen[g]:
            group_first[g] = i
            seen[g] = True

    rep_verts = verts[group_first]  # (n_groups, 3)

    metrics['total_vertices'] = N
    metrics['unique_groups'] = n_groups
    metrics['duplicate_ratio'] = 1.0 - n_groups / N
    print(f"  {N:,} vertices → {n_groups:,} groups ({metrics['duplicate_ratio']*100:.1f}% duplicates)")
    print(f"  Grouping: {time.time()-t0:.1f}s")

    # ── 2. Render multi-view ──
    print(f"\n[2] Rendering views...")
    t0 = time.time()
    import pyrender

    mesh = trimesh.load(input_path, force='mesh')
    scene = pyrender.Scene(ambient_light=[1.0, 1.0, 1.0])
    pr_mesh = pyrender.Mesh.from_trimesh(mesh)
    scene.add(pr_mesh)

    bounds = mesh.bounds
    center = mesh.centroid
    extent = np.linalg.norm(bounds[1] - bounds[0])
    camera = pyrender.PerspectiveCamera(yfov=np.radians(45.0), aspectRatio=1.0)
    light = pyrender.DirectionalLight(color=[1.0, 1.0, 1.0], intensity=3.0)
    renderer = pyrender.OffscreenRenderer(RES, RES)

    cam_views = generate_camera_views(center, extent)
    rendered = []

    for vi, (vtype, eye, target) in enumerate(cam_views):
        cam_pose = build_cam_pose(eye, target)
        cn = scene.add(camera, pose=cam_pose)
        ln = scene.add(light, pose=cam_pose)
        color, depth = renderer.render(scene)
        scene.remove_node(cn)
        scene.remove_node(ln)
        rendered.append({'color': color, 'depth': depth, 'cam_pose': cam_pose, 'type': vtype})

    renderer.delete()
    metrics['n_views'] = len(rendered)
    metrics['runtime_render'] = round(time.time() - t0, 1)
    print(f"  {len(rendered)} views ({metrics['runtime_render']}s)")

    # ── 3. SegFormer ──
    print(f"\n[3] SegFormer segmentation...")
    t0 = time.time()
    from transformers import SegformerForSemanticSegmentation, SegformerImageProcessor
    import torch

    proc = SegformerImageProcessor.from_pretrained('mattmdjaga/segformer_b2_clothes')
    model = SegformerForSemanticSegmentation.from_pretrained('mattmdjaga/segformer_b2_clothes')
    model.eval()

    for vi, v in enumerate(rendered):
        img = Image.fromarray(v['color'])
        inputs = proc(images=img, return_tensors="pt")
        with torch.no_grad():
            out = model(**inputs)
        seg = torch.nn.functional.interpolate(out.logits, size=(RES, RES), mode='bilinear', align_corners=False)
        v['seg'] = seg.argmax(dim=1).squeeze().numpy()

        # Debug: save first 3
        if vi < 3:
            Image.fromarray(v['color']).save(f'{debug_dir}/view_{vi}_{v["type"]}_color.png')

    metrics['runtime_segformer'] = round(time.time() - t0, 1)
    print(f"  SegFormer: {metrics['runtime_segformer']}s")

    # ── 4. Vectorized group projection + voting ──
    print(f"\n[4] Vectorized projection ({n_groups:,} groups × {len(rendered)} views)...")
    t0 = time.time()

    group_keep = np.zeros(n_groups, dtype=np.float32)
    group_hide = np.zeros(n_groups, dtype=np.float32)

    fov = np.radians(45.0)
    f = 1.0 / np.tan(fov / 2.0)
    rep_homo = np.hstack([rep_verts, np.ones((n_groups, 1))])

    for vi, v in enumerate(rendered):
        cam_inv = np.linalg.inv(v['cam_pose'])
        vc = (cam_inv @ rep_homo.T).T[:, :3]

        in_front = vc[:, 2] < -0.01
        z = -vc[:, 2]
        px = (vc[:, 0] / (z + 1e-8)) * f * (RES / 2) + RES / 2
        py = (-vc[:, 1] / (z + 1e-8)) * f * (RES / 2) + RES / 2

        px_i = np.clip(px.astype(int), 0, RES - 1)
        py_i = np.clip(py.astype(int), 0, RES - 1)

        rendered_depth = v['depth'][py_i, px_i]
        tol = extent * 0.01
        on_screen = (px >= 0) & (px < RES) & (py >= 0) & (py < RES)
        visible = in_front & on_screen & (rendered_depth > 0) & (np.abs(z - rendered_depth) < tol)

        # Vectorized label sampling + voting
        seg = v['seg']
        labels = seg[py_i, px_i]

        # Compute per-group votes
        kw = np.zeros(n_groups, dtype=np.float32)
        hw = np.zeros(n_groups, dtype=np.float32)

        for label in np.unique(labels[visible]):
            lmask = visible & (labels == label)
            k, h = label_to_vote(int(label))
            kw[lmask] = k
            hw[lmask] = h

        group_keep += kw
        group_hide += hw

        n_vis = visible.sum()
        if vi < 3:
            print(f"    View {vi} ({v['type']}): {n_vis:,} groups visible")

    voted = (group_keep + group_hide) > 0
    metrics['voted_groups'] = int(voted.sum())
    metrics['unvoted_ratio'] = round(1.0 - voted.sum() / n_groups, 4)
    metrics['runtime_projection'] = round(time.time() - t0, 1)
    print(f"  Voted: {voted.sum():,}/{n_groups:,} ({(1-metrics['unvoted_ratio'])*100:.1f}%)")
    print(f"  Projection: {metrics['runtime_projection']}s")

    # ── 5. Rig-aware prior (Phase 4) ──
    print(f"\n[5] Rig-aware prior...")
    t0 = time.time()

    # Read skeleton weights for zone classification
    joints_attr = read_acc(gltf, buf, attrs['JOINTS_0']) if 'JOINTS_0' in attrs else None
    weights_attr = read_acc(gltf, buf, attrs['WEIGHTS_0']) if 'WEIGHTS_0' in attrs else None

    # Per-group rig zone: torso_core / arm / head_neck / lower_body
    # Use representative vertex's dominant bone
    group_zone = np.full(n_groups, 0, dtype=np.int32)  # 0=unknown
    ZONE_TORSO = 1
    ZONE_ARM = 2
    ZONE_HEAD = 3
    ZONE_LOWER = 4

    if joints_attr is not None and weights_attr is not None:
        # Read IBM for bone positions (to identify bone roles)
        skin = gltf.get('skins', [{}])[0] if gltf.get('skins') else None
        if skin and 'inverseBindMatrices' in skin:
            ibm_raw = read_acc(gltf, buf, skin['inverseBindMatrices']).astype(np.float64)
            n_joints = len(skin.get('joints', []))
            ibm = ibm_raw.reshape(n_joints, 4, 4).transpose(0, 2, 1)
            bone_pos = np.linalg.inv(ibm)[:, :3, 3].astype(np.float32)

            # Classify bones by position
            bp_y = bone_pos[:, 1]
            bp_x = np.abs(bone_pos[:, 0])
            bp_y_range = bp_y.max() - bp_y.min()
            bp_y_norm = (bp_y - bp_y.min()) / (bp_y_range + 1e-8)

            bone_zone = np.full(n_joints, 0, dtype=np.int32)
            for bi in range(n_joints):
                yn = bp_y_norm[bi]
                xa = bp_x[bi]
                if yn > 0.80:
                    bone_zone[bi] = ZONE_HEAD
                elif yn > 0.40 and xa < 0.15:
                    bone_zone[bi] = ZONE_TORSO
                elif yn > 0.40 and xa >= 0.15:
                    bone_zone[bi] = ZONE_ARM
                else:
                    bone_zone[bi] = ZONE_LOWER

            # Per-group: dominant bone's zone
            for gi in range(n_groups):
                vi = group_first[gi]
                dom_bone = int(joints_attr[vi, 0])
                if dom_bone < n_joints:
                    group_zone[gi] = bone_zone[dom_bone]

            n_torso = (group_zone == ZONE_TORSO).sum()
            n_arm = (group_zone == ZONE_ARM).sum()
            n_head = (group_zone == ZONE_HEAD).sum()
            n_lower = (group_zone == ZONE_LOWER).sum()
            print(f"  Zones: torso={n_torso:,} arm={n_arm:,} head={n_head:,} lower={n_lower:,}")

    metrics['runtime_rig_prior'] = round(time.time() - t0, 1)

    # ── 6. Group alpha decision (AI + rig prior) ──
    print(f"\n[6] Alpha decision (AI semantic + rig prior)...")

    # State: 1=keep, 0=hide, -1=unknown
    group_state = np.full(n_groups, -1, dtype=np.int8)

    # AI semantic voting (primary signal)
    for g in range(n_groups):
        if group_keep[g] + group_hide[g] > 0:
            ratio = group_keep[g] / (group_keep[g] + group_hide[g])
            if ratio > 0.4:
                group_state[g] = 1  # keep
            else:
                group_state[g] = 0  # hide
        # else: stays -1 (unknown)

    # Rig-aware override: strengthen confidence
    if joints_attr is not None:
        # Head zone + AI says hide or unknown → definitely hide
        head_mask = group_zone == ZONE_HEAD
        group_state[head_mask & (group_state != 1)] = 0

        # Lower body zone + AI says hide or unknown → definitely hide
        lower_mask = group_zone == ZONE_LOWER
        group_state[lower_mask & (group_state != 1)] = 0

        # Torso zone + AI says keep → definitely keep (protect clothing)
        torso_keep = (group_zone == ZONE_TORSO) & (group_state == 1)
        # (already keep, just confirming)

        # Arm zone: respect AI (don't override — sleeves are here)
        # This handles long/short sleeves automatically

    # ── 7. Surface regularization (Phase 5) ──
    print(f"\n[7] Surface regularization...")
    t0 = time.time()

    # Build group adjacency from mesh faces
    faces_raw = read_acc(gltf, buf, prim['indices']).reshape(-1, 3).astype(np.int32) if prim.get('indices') else None

    if faces_raw is not None:
        from collections import defaultdict

        group_adj = defaultdict(set)
        for f in faces_raw:
            g0, g1, g2 = group_inverse[f[0]], group_inverse[f[1]], group_inverse[f[2]]
            if g0 != g1: group_adj[g0].add(g1); group_adj[g1].add(g0)
            if g1 != g2: group_adj[g1].add(g2); group_adj[g2].add(g1)
            if g0 != g2: group_adj[g0].add(g2); group_adj[g2].add(g0)

        # Propagate: unknown groups inherit from confident neighbors (BFS)
        from collections import deque
        queue = deque()
        for g in range(n_groups):
            if group_state[g] != -1:
                queue.append(g)

        propagated = 0
        while queue:
            g = queue.popleft()
            for ng in group_adj.get(g, set()):
                if group_state[ng] == -1:
                    group_state[ng] = group_state[g]
                    queue.append(ng)
                    propagated += 1

        # Remove tiny isolated keep islands (< 20 groups)
        # Find connected components of keep groups
        keep_groups_set = set(np.where(group_state == 1)[0])
        visited_keep = set()
        islands_removed = 0

        for seed in keep_groups_set:
            if seed in visited_keep:
                continue
            # BFS to find connected component
            component = set()
            q = deque([seed])
            while q:
                g = q.popleft()
                if g in component:
                    continue
                component.add(g)
                for ng in group_adj.get(g, set()):
                    if ng in keep_groups_set and ng not in component:
                        q.append(ng)
            visited_keep.update(component)

            # Remove tiny islands
            if len(component) < 20:
                for g in component:
                    group_state[g] = 0
                islands_removed += 1

        # Remaining unknown → hide
        group_state[group_state == -1] = 0

        print(f"  Propagated: {propagated:,} groups")
        print(f"  Tiny keep islands removed: {islands_removed}")

    metrics['runtime_regularization'] = round(time.time() - t0, 1)

    # Convert to alpha
    group_alpha = (group_state == 1).astype(np.float32)

    # Stats
    n_keep = (group_alpha > 0.5).sum()
    n_hide = (group_alpha < 0.5).sum()
    metrics['keep_groups'] = int(n_keep)
    metrics['hide_groups'] = int(n_hide)
    metrics['keep_groups'] = int(n_keep)
    metrics['hide_groups'] = int(n_hide)
    print(f"  Keep: {n_keep:,} ({100*n_keep/n_groups:.1f}%), Hide: {n_hide:,} ({100*n_hide/n_groups:.1f}%)")

    # ── 6. Broadcast to all vertices ──
    alpha = group_alpha[group_inverse]

    n_vis = (alpha > 0.5).sum()
    print(f"\n  Final: {n_vis:,}/{N:,} visible ({100*n_vis/N:.1f}%)")

    # ── 7. Write GLB ──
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
    gltf['bufferViews'].append({"buffer": 0, "byteOffset": color_off, "byteLength": len(colors.tobytes()), "target": 34962})
    acc_idx = len(gltf['accessors'])
    gltf['accessors'].append({"bufferView": bv_idx, "componentType": 5121, "count": N, "type": "VEC4", "normalized": True})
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

    metrics['runtime_total'] = round(time.time() - t_total, 1)
    metrics['output_size_kb'] = os.path.getsize(output_path) // 1024

    # ── Metrics output ──
    metrics_path = os.path.join(debug_dir, 'metrics.json')
    with open(metrics_path, 'w') as f:
        json.dump(metrics, f, indent=2)

    print(f"\n  Output: {output_path} ({metrics['output_size_kb']} KB)")
    print(f"  Metrics: {metrics_path}")
    print(f"  Total: {metrics['runtime_total']}s")
    print(f"\n  Metrics summary:")
    for k, v in metrics.items():
        print(f"    {k}: {v}")

if __name__ == '__main__':
    main()
