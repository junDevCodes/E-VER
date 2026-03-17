"""
Weight Transfer Pipeline v5: Avatar-Native Approach

Reads body vertices + existing weights directly from rigged_avatar.glb.
No Y-flip, no VRM mapping, no coordinate conversion.
Exports clothing with avatar's 126-joint skeleton and IBM.

Usage: python weight_transfer.py
"""
from __future__ import annotations
import json, struct
from pathlib import Path
from collections import deque
import numpy as np
from scipy.spatial import KDTree

# ── GLB I/O ──────────────────────────────────────────────

COMP = {5120:np.int8, 5121:np.uint8, 5122:np.int16, 5123:np.uint16, 5125:np.uint32, 5126:np.float32}
TCNT = {"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4,"MAT2":4,"MAT3":9,"MAT4":16}

def parse_glb(path):
    data = open(path, "rb").read()
    assert struct.unpack_from("<I", data, 0)[0] == 0x46546C67
    jl = struct.unpack_from("<I", data, 12)[0]
    g = json.loads(data[20:20+jl].rstrip())
    bo = 20 + jl
    bl = struct.unpack_from("<I", data, bo)[0] if bo < len(data) else 0
    return g, data[bo+8:bo+8+bl] if bl else b""

def read_acc(g, b, ai):
    a = g["accessors"][ai]; bv = g["bufferViews"][a["bufferView"]]
    dt = COMP[a["componentType"]]; nc = TCNT[a["type"]]; n = a["count"]
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    st = bv.get("byteStride", np.dtype(dt).itemsize * nc)
    if st == np.dtype(dt).itemsize * nc:
        arr = np.frombuffer(b, dtype=dt, count=n*nc, offset=off)
    else:
        arr = np.zeros(n*nc, dtype=dt)
        for i in range(n):
            arr[i*nc:(i+1)*nc] = np.frombuffer(b, dtype=dt, count=nc, offset=off+i*st)
    return arr.reshape(n, nc) if nc > 1 else arr

# ── Avatar joint region definitions ──────────────────────
# Based on rigged_avatar.glb skin.joints ordering:
#   [0]=root, [1-16]=left leg, [17-32]=right leg,
#   [33-36]=spine, [37-72]=right arm, [73-108]=left arm,
#   [109-125]=neck/head/jaw/eyes

TORSO_JOINTS = list(range(0, 1)) + list(range(33, 37)) + list(range(109, 126))
LEFT_ARM_JOINTS = list(range(73, 109))
RIGHT_ARM_JOINTS = list(range(37, 73))
LEFT_LEG_JOINTS = list(range(1, 17))
RIGHT_LEG_JOINTS = list(range(17, 33))

# Key joints for landmarks
J_ROOT = 0
J_L_UPARM = 74   # l_uparm
J_R_UPARM = 38   # r_uparm
J_C_NECK = 109   # c_neck
J_C_HEAD = 112   # c_head

# ── Utility ──────────────────────────────────────────────

def build_adj(faces, nv):
    adj = [[] for _ in range(nv)]
    seen = [set() for _ in range(nv)]
    for f in faces:
        for i in range(len(f)):
            for j in range(i+1, len(f)):
                a, b = f[i], f[j]
                if b not in seen[a]:
                    seen[a].add(b); seen[b].add(a)
                    adj[a].append(b); adj[b].append(a)
    return adj

def lap_smooth(W, adj, iters, alpha):
    for _ in range(iters):
        Wn = W.copy()
        for i in range(len(W)):
            if adj[i]:
                Wn[i] = (1 - alpha) * W[i] + alpha * W[adj[i]].mean(0)
        rs = Wn.sum(1, keepdims=True)
        W = Wn / np.maximum(rs, 1e-8)
    return W

def calc_normals(v, f):
    n = np.zeros_like(v, np.float32)
    for face in f:
        fn = np.cross(v[face[1]] - v[face[0]], v[face[2]] - v[face[0]])
        n[face[0]] += fn; n[face[1]] += fn; n[face[2]] += fn
    l = np.linalg.norm(n, axis=1, keepdims=True)
    return n / np.maximum(l, 1e-8)

# ── Arm Pose Matching ─────────────────────────────────────

def pca_direction(pts):
    """First principal component of a point set."""
    c = pts.mean(axis=0)
    off = pts - c
    cov = np.cov(off.T)
    eigvals, eigvecs = np.linalg.eigh(cov)
    return eigvecs[:, np.argmax(eigvals)]

def rotation_between(v1, v2):
    """Rodrigues rotation matrix: v1 → v2."""
    v1 = v1 / np.linalg.norm(v1)
    v2 = v2 / np.linalg.norm(v2)
    cross = np.cross(v1, v2)
    sin_a = np.linalg.norm(cross)
    cos_a = np.dot(v1, v2)
    if sin_a < 1e-6:
        return np.eye(3)
    axis = cross / sin_a
    K = np.array([[0, -axis[2], axis[1]],
                  [axis[2], 0, -axis[0]],
                  [-axis[1], axis[0], 0]])
    return np.eye(3) + sin_a * K + (1 - cos_a) * (K @ K)

def detect_sleeve_dir(cloth_v, shoulder_pos, sign):
    """Sleeve direction from shoulder to actual sleeve cuff vertices.
    Uses vertices at large |X| (>50th percentile) which are the actual sleeves,
    not hem/torso. Takes the furthest 5% as the cuff.
    sign: +1 for left arm (+X side), -1 for right arm (-X side).
    """
    if sign > 0:
        # Left arm (+X): filter to X > body shoulder X
        arm_verts = cloth_v[cloth_v[:, 0] > shoulder_pos[0] + 0.1]
        if len(arm_verts) < 20:
            arm_verts = cloth_v[cloth_v[:, 0] > 0]
        thresh = np.percentile(arm_verts[:, 0], 95)
        tips = arm_verts[arm_verts[:, 0] >= thresh]
    else:
        # Right arm (-X): filter to X < body shoulder X
        arm_verts = cloth_v[cloth_v[:, 0] < shoulder_pos[0] - 0.1]
        if len(arm_verts) < 20:
            arm_verts = cloth_v[cloth_v[:, 0] < 0]
        thresh = np.percentile(arm_verts[:, 0], 5)
        tips = arm_verts[arm_verts[:, 0] <= thresh]

    tip_center = tips.mean(axis=0)
    d = tip_center - shoulder_pos
    n = np.linalg.norm(d)
    return d / max(n, 1e-8)

def body_arm_direction(bone_pos, arm_joints, shoulder_idx):
    """Body arm direction = shoulder → furthest arm bone (hand/fingertip)."""
    pivot = bone_pos[shoulder_idx]
    arm_bp = bone_pos[arm_joints]
    dists = np.linalg.norm(arm_bp - pivot, axis=1)
    top_k = min(3, len(arm_bp))
    far_idx = np.argsort(dists)[-top_k:]
    tip = arm_bp[far_idx].mean(axis=0)
    d = tip - pivot
    return d / np.linalg.norm(d)

def pose_match_arms(body_v, body_W, bone_pos, cloth_v, segments):
    """
    Rotate body arm vertices so arm angle matches clothing sleeve angle.
    Returns modified body_v (original unchanged).
    """
    modified = body_v.copy()
    left_sleeve, right_sleeve, _ = segments

    for name, arm_joints, j_shoulder, sign in [
        ("Left",  LEFT_ARM_JOINTS,  J_L_UPARM, +1),
        ("Right", RIGHT_ARM_JOINTS, J_R_UPARM, -1),
    ]:
        pivot = bone_pos[j_shoulder]

        # Sleeve direction: shoulder → extreme X cuff vertices
        sleeve_dir = detect_sleeve_dir(cloth_v, pivot, sign)

        # Body arm direction: shoulder → hand/fingertip bones
        body_dir = body_arm_direction(bone_pos, arm_joints, j_shoulder)

        # Rotation: body arm dir → sleeve dir
        R = rotation_between(body_dir, sleeve_dir)
        angle = np.degrees(np.arccos(np.clip(np.dot(body_dir, sleeve_dir), -1, 1)))
        print(f"  {name}: body=({body_dir[0]:+.3f},{body_dir[1]:+.3f},{body_dir[2]:+.3f})")
        print(f"  {name}: sleeve=({sleeve_dir[0]:+.3f},{sleeve_dir[1]:+.3f},{sleeve_dir[2]:+.3f})")
        print(f"  {name}: delta={angle:.1f}deg")

        # Rotate body arm vertices around shoulder, blended by arm weight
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

def apply_bind_pose(cloth_v, cloth_W, bone_pos, cloth_v_aligned):
    """Rotate clothing sleeves from T-pose to body's semi-T bind pose.
    cloth_v_aligned: original aligned vertices (for sleeve direction detection).
    """
    modified = cloth_v.copy()

    for name, arm_joints, j_shoulder, sign in [
        ("Left",  LEFT_ARM_JOINTS,  J_L_UPARM, +1),
        ("Right", RIGHT_ARM_JOINTS, J_R_UPARM, -1),
    ]:
        pivot = bone_pos[j_shoulder]
        sleeve_dir = detect_sleeve_dir(cloth_v_aligned, pivot, sign)
        body_dir = body_arm_direction(bone_pos, arm_joints, j_shoulder)

        # Inverse: sleeve_dir → body_dir (T-pose → semi-T)
        R_inv = rotation_between(sleeve_dir, body_dir)
        angle = np.degrees(np.arccos(np.clip(np.dot(sleeve_dir, body_dir), -1, 1)))
        print(f"  {name}: clothing sleeve → body pose ({angle:.1f}deg)")

        arm_mask = np.zeros(cloth_W.shape[1], dtype=bool)
        arm_mask[arm_joints] = True
        arm_w = cloth_W[:, arm_mask].sum(axis=1)

        for i in range(len(cloth_v)):
            w = arm_w[i]
            if w < 0.05:
                continue
            blend = min(w, 1.0)
            off = cloth_v[i] - pivot
            rotated = R_inv @ off
            modified[i] = pivot + (1 - blend) * off + blend * rotated

    return modified

# ── Alignment ────────────────────────────────────────────

def align_clothing(cloth_v, body_v, bone_pos):
    """
    Align TRELLIS2 clothing to avatar body.
    Scale: arm span * 0.90 (tighter fit so shoulders match).
    Y: align shoulder region instead of head top.
    """
    a = cloth_v.copy()

    body_ext = body_v.max(0) - body_v.min(0)
    body_center = (body_v.min(0) + body_v.max(0)) / 2
    shoulder_y = (bone_pos[J_L_UPARM, 1] + bone_pos[J_R_UPARM, 1]) / 2
    cloth_ext = a.max(0) - a.min(0)
    print(f"  Cloth extents: X={cloth_ext[0]:.3f} Y={cloth_ext[1]:.3f} Z={cloth_ext[2]:.3f}")
    print(f"  Body  extents: X={body_ext[0]:.3f} Y={body_ext[1]:.3f} Z={body_ext[2]:.3f}")

    # 1. Center
    a -= (a.min(0) + a.max(0)) / 2

    # 2. Scale: 90% of arm span match (tighter fit for shoulder alignment)
    scale = body_ext[0] / cloth_ext[0] * 0.90
    a *= scale
    print(f"  Scale: {scale:.3f} (arm span * 0.90)")

    # 3. Find clothing shoulder Y after scaling:
    #    vertices at X near body shoulder position (sleeve-torso junction)
    l_shoulder_x = bone_pos[J_L_UPARM, 0]  # +0.176
    # Clothing verts near shoulder X (within ±0.05 of bone X)
    near_shoulder = a[(np.abs(a[:, 0] - l_shoulder_x) < 0.06) |
                      (np.abs(a[:, 0] + l_shoulder_x) < 0.06)]
    if len(near_shoulder) > 20:
        cloth_shoulder_y = np.percentile(near_shoulder[:, 1], 95)
    else:
        cloth_shoulder_y = np.percentile(a[:, 1], 85)

    # 4. Position: center X/Z, align shoulder Y
    a[:, 0] += body_center[0]
    a[:, 1] += shoulder_y - cloth_shoulder_y
    a[:, 2] += body_center[2]

    print(f"  Cloth shoulder_y={cloth_shoulder_y:.3f} → body shoulder_y={shoulder_y:.3f}")
    print(f"  Aligned: X=[{a[:,0].min():.3f},{a[:,0].max():.3f}] "
          f"Y=[{a[:,1].min():.3f},{a[:,1].max():.3f}] "
          f"Z=[{a[:,2].min():.3f},{a[:,2].max():.3f}]")

    return a.astype(np.float32)

# ── Segmentation ─────────────────────────────────────────

def segment_clothing(cloth_v, cloth_f, bone_pos):
    """BFS segment clothing mesh using avatar bone positions as landmarks."""
    N = len(cloth_v)
    adj = [set() for _ in range(N)]
    for f in cloth_f:
        adj[f[0]].add(f[1]); adj[f[0]].add(f[2])
        adj[f[1]].add(f[0]); adj[f[1]].add(f[2])
        adj[f[2]].add(f[0]); adj[f[2]].add(f[1])

    # Adaptive thresholds from bone positions (Y-up)
    shoulder_y = (bone_pos[J_L_UPARM, 1] + bone_pos[J_R_UPARM, 1]) / 2
    shoulder_half_x = abs(bone_pos[J_L_UPARM, 0])

    SEED_Y_MIN = shoulder_y - 0.15
    SEED_Y_MAX = shoulder_y + 0.15
    SEED_X_THRESH = shoulder_half_x * 1.2
    STOP_X_THRESH = shoulder_half_x * 0.7

    print(f"  Shoulder Y={shoulder_y:.3f}, half_X={shoulder_half_x:.3f}")

    # Anatomical naming: l_uparm at +X, r_uparm at -X
    left_seeds, right_seeds = set(), set()
    for i in range(N):
        if SEED_Y_MIN < cloth_v[i, 1] < SEED_Y_MAX:
            if cloth_v[i, 0] > SEED_X_THRESH:       # +X = anatomical left
                left_seeds.add(i)
            elif cloth_v[i, 0] < -SEED_X_THRESH:    # -X = anatomical right
                right_seeds.add(i)

    def bfs(seeds, sign):
        visited = set(seeds)
        queue = deque(seeds)
        while queue:
            vi = queue.popleft()
            for ni in adj[vi]:
                if ni in visited: continue
                if abs(cloth_v[ni, 0]) < STOP_X_THRESH: continue
                if sign > 0 and cloth_v[ni, 0] < -0.02: continue   # +X side: don't cross
                if sign < 0 and cloth_v[ni, 0] > 0.02: continue    # -X side: don't cross
                visited.add(ni); queue.append(ni)
        return visited

    left_sleeve = bfs(left_seeds, +1)    # +X = anatomical left
    right_sleeve = bfs(right_seeds, -1)   # -X = anatomical right
    torso = set(range(N)) - left_sleeve - right_sleeve

    print(f"  Segmentation: L={len(left_sleeve)}, R={len(right_sleeve)}, T={len(torso)}")
    return left_sleeve, right_sleeve, torso

# ── Weight Transfer ──────────────────────────────────────

def transfer_weights(body_v, body_W, body_n, cloth_v, cloth_f, cloth_n,
                     bone_pos, num_joints, segments=None,
                     dist_thresh=0.30, k_nearest=16):
    """
    Region-constrained weight transfer with confident copy + inpainting.
    body_W: (N_body, num_joints) — avatar's native joint indices.
    """
    N = len(cloth_v)
    adj_list = build_adj(cloth_f, N)

    # Segment
    if segments is None:
        print("  Segmenting clothing...")
        left_sleeve, right_sleeve, torso = segment_clothing(cloth_v, cloth_f, bone_pos)
    else:
        left_sleeve, right_sleeve, torso = segments

    # Soft whitelists (penalty, not hard block)
    whitelist = {}
    for vi in left_sleeve:
        whitelist[vi] = set(LEFT_ARM_JOINTS + TORSO_JOINTS)
    for vi in right_sleeve:
        whitelist[vi] = set(RIGHT_ARM_JOINTS + TORSO_JOINTS)
    for vi in torso:
        whitelist[vi] = set(TORSO_JOINTS + LEFT_LEG_JOINTS + RIGHT_LEG_JOINTS +
                            LEFT_ARM_JOINTS[:5] + RIGHT_ARM_JOINTS[:5])

    print(f"  Segments: L={len(left_sleeve)}, R={len(right_sleeve)}, T={len(torso)}")

    # K-nearest distance-weighted transfer (no normal check)
    print(f"  KDTree transfer (k={k_nearest}, dist<{dist_thresh})...")
    tree = KDTree(body_v)
    dist, idx = tree.query(cloth_v, k=k_nearest)

    W = np.zeros((N, num_joints), np.float32)
    confident = np.zeros(N, dtype=bool)

    for i in range(N):
        tw = 0.0
        for j in range(k_nearest):
            d = dist[i][j]
            if d > dist_thresh:
                continue
            bw_j = body_W[idx[i][j]]
            w = 1.0 / (d + 0.01) ** 2   # inverse-square distance
            tw += w
            W[i] += bw_j * w

        if tw > 0:
            W[i] /= tw
            # Soft whitelist: penalize non-whitelisted joints (don't zero them)
            wl = whitelist.get(i)
            if wl is not None:
                for ji in range(num_joints):
                    if ji not in wl:
                        W[i, ji] *= 0.1
                s = W[i].sum()
                if s > 1e-6:
                    W[i] /= s
            confident[i] = True

    print(f"  Confident: {confident.sum()}/{N} ({100*confident.sum()/N:.1f}%)")

    # Inpaint (no whitelist restriction — just propagate neighbor weights)
    print(f"  Inpainting...")
    for iteration in range(50):
        newly = 0
        Wn = W.copy()
        for i in range(N):
            if confident[i]:
                continue
            conf_n = [n for n in adj_list[i] if confident[n]]
            if not conf_n:
                continue
            avg = np.zeros(num_joints, np.float32)
            for ni in conf_n:
                avg += W[ni]
            avg /= len(conf_n)
            s = avg.sum()
            if s > 1e-6:
                Wn[i] = avg / s
                confident[i] = True
                newly += 1
        W = Wn
        if newly == 0:
            break

    inpainted = confident.sum()

    # Fallback: K=8 distance-weighted, no whitelist
    remaining = (~confident).sum()
    if remaining > 0:
        print(f"  Fallback for {remaining} vertices (K=8 nearest)...")
        for i in range(N):
            if confident[i]:
                continue
            tw = 0.0
            for j in range(min(8, k_nearest)):
                d = dist[i][j]
                w = 1.0 / (d + 0.05) ** 2
                tw += w
                W[i] += body_W[idx[i][j]] * w
            if tw > 0:
                W[i] /= tw
            else:
                W[i, 0] = 1.0

    # Strong smoothing to prevent tearing
    print(f"  Smoothing (8 iters, alpha=0.5)...")
    W = lap_smooth(W, adj_list, 8, 0.5)

    # Top-4 joints per vertex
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

# ── GLB Export (avatar-compatible) ───────────────────────

def export_glb(verts, faces, normals, uvs, weights, avatar_ibm_raw,
               num_joints, tex_png=None):
    """
    Export clothing GLB with avatar-compatible 126-joint skeleton.
    weights: (N, num_joints) in avatar joint indexing.
    avatar_ibm_raw: (num_joints, 16) raw IBM floats from avatar GLB.
    """
    buf = bytearray(); bvs = []; accs = []
    F = 5126; US = 5123; UI = 5125; UB = 5121; AB = 34962; EB = 34963

    def av(data, tgt):
        p = (4 - len(buf) % 4) % 4; buf.extend(b"\x00" * p)
        o = len(buf); buf.extend(data)
        v = {"buffer": 0, "byteOffset": o, "byteLength": len(data)}
        if tgt: v["target"] = tgt
        bvs.append(v); return len(bvs) - 1

    # Position
    p = verts.astype(np.float32)
    pai = len(accs); accs.append({"bufferView": av(p.tobytes(), AB),
        "componentType": F, "count": len(p), "type": "VEC3",
        "min": p.min(0).tolist(), "max": p.max(0).tolist()})

    # Normal
    n = normals.astype(np.float32)
    nai = len(accs); accs.append({"bufferView": av(n.tobytes(), AB),
        "componentType": F, "count": len(n), "type": "VEC3"})

    # UV
    uai = None
    if uvs is not None:
        u = uvs.astype(np.float32)
        uai = len(accs); accs.append({"bufferView": av(u.tobytes(), AB),
            "componentType": F, "count": len(u), "type": "VEC2"})

    # Indices
    mx = faces.max()
    idx = faces.astype(np.uint32).flatten() if mx > 65535 else faces.astype(np.uint16).flatten()
    ic = UI if mx > 65535 else US
    iai = len(accs); accs.append({"bufferView": av(idx.tobytes(), EB),
        "componentType": ic, "count": len(idx), "type": "SCALAR"})

    # JOINTS_0 / WEIGHTS_0 (avatar joint indices)
    N = len(verts)
    ja = np.zeros((N, 4), np.uint8); wa = np.zeros((N, 4), np.float32)
    for i in range(N):
        t4 = np.argsort(weights[i])[-4:][::-1]
        for j in range(4):
            if weights[i, t4[j]] > 1e-6:
                ja[i, j] = t4[j]; wa[i, j] = weights[i, t4[j]]
    ws = wa.sum(1, keepdims=True); wa /= np.maximum(ws, 1e-8)

    jai = len(accs); accs.append({"bufferView": av(ja.tobytes(), AB),
        "componentType": UB, "count": N, "type": "VEC4"})
    wai = len(accs); accs.append({"bufferView": av(wa.tobytes(), AB),
        "componentType": F, "count": N, "type": "VEC4"})

    # IBM (avatar's original)
    ibm_bytes = avatar_ibm_raw.astype(np.float32).tobytes()
    ibmai = len(accs); accs.append({"bufferView": av(ibm_bytes, None),
        "componentType": F, "count": num_joints, "type": "MAT4"})

    # Texture
    imgs = []; texs = []
    mat = {"pbrMetallicRoughness": {"metallicFactor": 0.0, "roughnessFactor": 0.8},
           "doubleSided": True}
    if tex_png:
        tvi = av(tex_png, None)
        imgs.append({"bufferView": tvi, "mimeType": "image/png"})
        texs.append({"source": 0})
        mat["pbrMetallicRoughness"]["baseColorTexture"] = {"index": 0}

    # Nodes: mesh + num_joints bone placeholders
    ma = {"POSITION": pai, "NORMAL": nai, "JOINTS_0": jai, "WEIGHTS_0": wai}
    if uai is not None: ma["TEXCOORD_0"] = uai

    nodes = [{"name": "ClothingMesh", "mesh": 0, "skin": 0}]
    for i in range(num_joints):
        nodes.append({"name": f"j{i}"})

    jn = list(range(1, num_joints + 1))

    g = {
        "asset": {"version": "2.0", "generator": "AR-VTON v5 (avatar-native)"},
        "scene": 0,
        "scenes": [{"nodes": [0, 1]}],
        "nodes": nodes,
        "meshes": [{"primitives": [{"attributes": ma, "indices": iai, "material": 0}]}],
        "skins": [{"inverseBindMatrices": ibmai, "joints": jn, "skeleton": 1}],
        "materials": [mat],
        "accessors": accs, "bufferViews": bvs,
        "buffers": [{"byteLength": len(buf)}],
    }
    if imgs: g["images"] = imgs
    if texs: g["textures"] = texs

    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    buf += b"\x00" * ((4 - len(buf) % 4) % 4)
    tl = 12 + 8 + len(js) + 8 + len(buf)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, tl)
    out += struct.pack("<II", len(js), 0x4E4F534A); out += js
    out += struct.pack("<II", len(buf), 0x004E4942); out += buf
    return bytes(out)

# ── Main ─────────────────────────────────────────────────

def main():
    import platform
    if 'microsoft' in platform.uname().release.lower() or platform.system() == 'Linux':
        BASE = Path("/mnt/c/Users/SSAFY/Desktop/gitlab/3DTest/S14P21M104/services/inference")
    else:
        BASE = Path(r"C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference")

    AVATAR = str(BASE / "test_output/render/rigged_avatar.glb")
    CLOTH = str(BASE / "test_output/render/trellis2_output_7_review/attempts/trellis2_output (7).glb")
    OUT = BASE / "test_output/render"

    print("=" * 60)
    print("  VTON Weight Transfer v5 (avatar-native)")
    print("=" * 60)

    # ── 1. Load rigged avatar (already Y-up, has weights) ──
    print("\n[1] Loading rigged avatar...")
    ag, ab = parse_glb(AVATAR)

    # Find body_mesh
    body_node = None
    for node in ag["nodes"]:
        if node.get("name") == "body_mesh":
            body_node = node
            break
    assert body_node and "mesh" in body_node, "body_mesh not found!"

    prim = ag["meshes"][body_node["mesh"]]["primitives"][0]
    bv = read_acc(ag, ab, prim["attributes"]["POSITION"]).astype(np.float32)
    bn = read_acc(ag, ab, prim["attributes"]["NORMAL"]).astype(np.float32)
    bf = read_acc(ag, ab, prim["indices"])
    if bf.ndim == 1: bf = bf.reshape(-1, 3)
    bf = bf.astype(np.int32)

    print(f"  Body: {len(bv)} verts")
    print(f"  X=[{bv[:,0].min():.3f},{bv[:,0].max():.3f}] "
          f"Y=[{bv[:,1].min():.3f},{bv[:,1].max():.3f}] "
          f"Z=[{bv[:,2].min():.3f},{bv[:,2].max():.3f}]")

    # Read existing body weights (avatar joint indices)
    skin = ag["skins"][0]
    num_aj = len(skin["joints"])
    print(f"  Skeleton: {num_aj} joints")

    bj = read_acc(ag, ab, prim["attributes"]["JOINTS_0"]).astype(np.int32)
    bw_raw = read_acc(ag, ab, prim["attributes"]["WEIGHTS_0"]).astype(np.float32)

    body_W = np.zeros((len(bv), num_aj), np.float32)
    for i in range(len(bv)):
        for j in range(4):
            if bw_raw[i, j] > 1e-6:
                body_W[i, bj[i, j]] += bw_raw[i, j]
    rs = body_W.sum(1, keepdims=True)
    body_W /= np.maximum(rs, 1e-8)
    print(f"  Body weights: {body_W.shape}, active bones/vert: {(body_W > 0.01).sum(1).mean():.1f}")

    # Extract bone world positions from IBM
    ibm_raw = read_acc(ag, ab, skin["inverseBindMatrices"]).astype(np.float32)
    ibm_4x4 = ibm_raw.reshape(num_aj, 4, 4).transpose(0, 2, 1)
    bone_world = np.linalg.inv(ibm_4x4)
    bone_pos = bone_world[:, :3, 3].astype(np.float32)

    print(f"  l_uparm[{J_L_UPARM}]: ({bone_pos[J_L_UPARM, 0]:+.3f}, {bone_pos[J_L_UPARM, 1]:+.3f}, {bone_pos[J_L_UPARM, 2]:+.3f})")
    print(f"  r_uparm[{J_R_UPARM}]: ({bone_pos[J_R_UPARM, 0]:+.3f}, {bone_pos[J_R_UPARM, 1]:+.3f}, {bone_pos[J_R_UPARM, 2]:+.3f})")
    print(f"  c_head [{J_C_HEAD}]: ({bone_pos[J_C_HEAD, 0]:+.3f}, {bone_pos[J_C_HEAD, 1]:+.3f}, {bone_pos[J_C_HEAD, 2]:+.3f})")

    # ── 2. Load clothing ──
    print("\n[2] Loading clothing...")
    cg, cb = parse_glb(CLOTH)
    cp = cg["meshes"][0]["primitives"][0]
    cv = read_acc(cg, cb, cp["attributes"]["POSITION"]).astype(np.float32)
    cn = read_acc(cg, cb, cp["attributes"]["NORMAL"]).astype(np.float32)
    cu = read_acc(cg, cb, cp["attributes"]["TEXCOORD_0"]).astype(np.float32) if "TEXCOORD_0" in cp["attributes"] else None
    cf = read_acc(cg, cb, cp["indices"])
    if cf.ndim == 1: cf = cf.reshape(-1, 3)
    cf = cf.astype(np.int32)
    print(f"  Clothing: {len(cv)} verts, {len(cf)} faces")

    # Texture
    tex = None
    mt = cg.get("materials", [{}])[0].get("pbrMetallicRoughness", {})
    if "baseColorTexture" in mt:
        ti = mt["baseColorTexture"]["index"]
        img = cg["images"][cg["textures"][ti]["source"]]
        if "bufferView" in img:
            tbv = cg["bufferViews"][img["bufferView"]]
            tex = cb[tbv.get("byteOffset", 0):tbv.get("byteOffset", 0) + tbv["byteLength"]]

    # ── 3. Align ──
    print("\n[3] Aligning clothing to body...")
    cv = align_clothing(cv, bv, bone_pos)

    # Recalculate normals after alignment
    cn = calc_normals(cv, cf)

    # ── 3.5. Arm pose matching: rotate body arms to match sleeve angles ──
    print("\n[3.5] Arm pose matching...")
    segments = segment_clothing(cv, cf, bone_pos)
    bv_posed = pose_match_arms(bv, body_W, bone_pos, cv, segments)
    bn_posed = calc_normals(bv_posed, bf)

    # ── 4. Transfer weights (from POSED body → clothing, 126 joints) ──
    print("\n[4] Transferring weights...")
    cw = transfer_weights(bv_posed, body_W, bn_posed, cv, cf, cn, bone_pos, num_aj,
                          segments=segments)

    active = (cw > 0.01).sum(1)
    print(f"  Avg bones/vertex: {active.mean():.1f}")

    # ── 4.5. Apply bind pose: rotate clothing T-pose → body semi-T ──
    print("\n[4.5] Applying bind pose to clothing...")
    cv_aligned = cv.copy()  # save pre-bind-pose for direction detection
    cv = apply_bind_pose(cv, cw, bone_pos, cv_aligned)
    cn = calc_normals(cv, cf)

    # ── 5. Export ──
    print("\n[5] Exporting...")
    glb = export_glb(cv, cf, cn, cu, cw, ibm_raw, num_aj, tex)
    op = OUT / "rigged_clothing_vton.glb"
    op.write_bytes(glb)
    print(f"  → {op.name} ({len(glb) / 1024:.0f} KB)")
    print(f"\n  Done! → http://localhost:8080/vton_viewer.html")


if __name__ == "__main__":
    main()
