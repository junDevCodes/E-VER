"""
Weight Transfer Pipeline v3: SAM 3D Body → Clothing VTON Rigging

Uses ACTUAL joint positions extracted from SAM 3D Body GLB matrix transforms.
SAM 3D uses MHR (Momentum Human Rig, 127 joints) — we extract 88 joint spheres
and map to VRM 18-bone skeleton using exact positions.

Usage: python weight_transfer.py
"""
from __future__ import annotations
import json, struct
from pathlib import Path
import numpy as np
from scipy.spatial import KDTree

# ── GLB I/O ──────────────────────────────────────────────

COMP = {5120:np.int8, 5121:np.uint8, 5122:np.int16, 5123:np.uint16, 5125:np.uint32, 5126:np.float32}
TCNT = {"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4,"MAT2":4,"MAT3":9,"MAT4":16}

def parse_glb(path):
    data = open(path,"rb").read()
    assert struct.unpack_from("<I",data,0)[0]==0x46546C67
    jl = struct.unpack_from("<I",data,12)[0]
    g = json.loads(data[20:20+jl].rstrip())
    bo = 20+jl
    bl = struct.unpack_from("<I",data,bo)[0] if bo<len(data) else 0
    return g, data[bo+8:bo+8+bl] if bl else b""

def read_acc(g, b, ai):
    a=g["accessors"][ai]; bv=g["bufferViews"][a["bufferView"]]
    dt=COMP[a["componentType"]]; nc=TCNT[a["type"]]; n=a["count"]
    off=bv.get("byteOffset",0)+a.get("byteOffset",0)
    st=bv.get("byteStride", np.dtype(dt).itemsize*nc)
    if st==np.dtype(dt).itemsize*nc:
        arr=np.frombuffer(b,dtype=dt,count=n*nc,offset=off)
    else:
        arr=np.zeros(n*nc,dtype=dt)
        for i in range(n):
            arr[i*nc:(i+1)*nc]=np.frombuffer(b,dtype=dt,count=nc,offset=off+i*st)
    return arr.reshape(n,nc) if nc>1 else arr

# ── SAM 3D Body Skeleton Extraction ─────────────────────

BONE_NAMES = [
    "hips","spine","chest","upperChest","neck","head",
    "leftUpperArm","leftLowerArm","leftHand",
    "rightUpperArm","rightLowerArm","rightHand",
    "leftUpperLeg","leftLowerLeg","leftFoot",
    "rightUpperLeg","rightLowerLeg","rightFoot",
]
BONE_PARENTS = [-1,0,1,2,3,4, 3,6,7, 3,9,10, 0,12,13, 0,15,16]

BONE_GROUPS = {
    "torso": [0,1,2,3,4,5],
    "leftArm": [3,6,7,8],
    "rightArm": [3,9,10,11],
    "leftLeg": [0,12,13,14],
    "rightLeg": [0,15,16,17],
}

# SAM 3D Body node IDs → VRM bone mapping (from joint sphere analysis)
# These are the specific nodes whose matrix[12:15] gives the exact joint position
SAM3D_TO_VRM = {
    "hips":          85,   # pelvis — blue, Y_flip=0.924
    "spine":         101,  # lower spine — blue, Y_flip=1.063
    "chest":         102,  # mid spine — blue, Y_flip=1.184
    "upperChest":    103,  # upper chest — blue, Y_flip=1.380
    "neck":          158,  # C7/neck base — blue, Y_flip=1.466
    "head":          172,  # top of head — blue, Y_flip=1.737
    "leftUpperArm":  105,  # left shoulder — orange, Y_flip=1.460
    "leftLowerArm":  106,  # left elbow — orange, Y_flip=1.376
    "leftHand":      107,  # left wrist — orange, Y_flip=1.293
    "rightUpperArm": 132,  # right shoulder — green, Y_flip=1.453
    "rightLowerArm": 133,  # right elbow — green, Y_flip=1.366
    "rightHand":     134,  # right wrist — green, Y_flip=1.283
    "leftUpperLeg":  93,   # left hip — orange, Y_flip=0.905
    "leftLowerLeg":  94,   # left knee — orange, Y_flip=0.467
    "leftFoot":      95,   # left ankle — orange, Y_flip=0.062
    "rightUpperLeg": 86,   # right hip — green, Y_flip=0.903
    "rightLowerLeg": 87,   # right knee — green, Y_flip=0.466
    "rightFoot":     88,   # right ankle — green, Y_flip=0.063
}


def extract_sam3d_skeleton(gltf: dict) -> np.ndarray:
    """
    Extract exact VRM bone positions from SAM 3D Body GLB.
    Reads matrix transforms from joint sphere nodes.
    Returns (18, 3) positions with Y already flipped (head=+Y).
    """
    bones = np.zeros((18, 3), dtype=np.float32)

    for i, name in enumerate(BONE_NAMES):
        node_idx = SAM3D_TO_VRM[name]
        node = gltf["nodes"][node_idx]

        if "matrix" in node:
            m = np.array(node["matrix"]).reshape(4, 4).T  # col-major → row-major
            pos = m[:3, 3].copy()
        elif "translation" in node:
            pos = np.array(node["translation"], dtype=np.float32)
        else:
            raise ValueError(f"Node {node_idx} ({name}) has no transform!")

        # Flip Y: SAM 3D has head at negative Y
        pos[1] = -pos[1]
        bones[i] = pos

    return bones


# ── Body Weights ─────────────────────────────────────────

def point_seg_dist(p, a, b):
    ab = b - a; l2 = np.dot(ab, ab)
    if l2 < 1e-10: return np.linalg.norm(p - a)
    t = np.clip(np.dot(p - a, ab) / l2, 0, 1)
    return np.linalg.norm(p - (a + t * ab))


def compute_body_weights(verts, faces, bones):
    """Compute per-vertex bone weights using bone segment proximity + region constraints."""
    N = len(verts)
    W = np.zeros((N, 18), np.float32)

    # Build bone segments: each bone connects to its parent
    segs = []
    for i in range(18):
        p = BONE_PARENTS[i]
        segs.append((bones[p], bones[i]) if p >= 0 else (bones[i], bones[i]))

    sigma = 0.06  # Tighter Gaussian for more precise weights

    for vi in range(N):
        v = verts[vi]
        dists = np.array([point_seg_dist(v, s[0], s[1]) for s in segs])
        cb = np.argmin(dists)

        # Region constraint
        if cb in (0, 1, 2, 3, 4, 5):   allowed = BONE_GROUPS["torso"]
        elif cb in (6, 7, 8):           allowed = BONE_GROUPS["leftArm"]
        elif cb in (9, 10, 11):         allowed = BONE_GROUPS["rightArm"]
        elif cb in (12, 13, 14):        allowed = BONE_GROUPS["leftLeg"]
        else:                            allowed = BONE_GROUPS["rightLeg"]

        for bi in allowed:
            W[vi, bi] = np.exp(-0.5 * (dists[bi] / sigma) ** 2)

    rs = W.sum(1, keepdims=True)
    W /= np.maximum(rs, 1e-8)

    # Laplacian smooth
    print("  Smoothing body weights (5 iter)...")
    W = lap_smooth(W, build_adj(faces, N), 5, 0.4)
    return W


def build_adj(faces, nv):
    adj = [set() for _ in range(nv)]
    for f in faces:
        adj[f[0]].add(f[1]); adj[f[0]].add(f[2])
        adj[f[1]].add(f[0]); adj[f[1]].add(f[2])
        adj[f[2]].add(f[0]); adj[f[2]].add(f[1])
    return [list(s) for s in adj]


def lap_smooth(W, adj, iters, alpha):
    for _ in range(iters):
        Wn = W.copy()
        for i in range(len(W)):
            if adj[i]:
                Wn[i] = (1 - alpha) * W[i] + alpha * W[adj[i]].mean(0)
        rs = Wn.sum(1, keepdims=True)
        W = Wn / np.maximum(rs, 1e-8)
    return W


# ── Alignment ────────────────────────────────────────────

def align_clothing(cloth_v, body_v, bones):
    """
    Align clothing to body using extent-based axis matching.

    TRELLIS2 clothing: X=armspan(widest), Y=height(2nd), Z=depth(thinnest)
    Body: same convention after Y-flip.

    Steps:
    1. Uniform scale: match arm span (X width)
    2. Flip Z: TRELLIS2 front=+Z, body front=-Z
    3. Position Y: shoulder line of clothing → body shoulder Y
    4. Center X/Z on body torso
    """
    a = cloth_v.copy()

    # Body landmarks
    shoulder_y = (bones[6, 1] + bones[9, 1]) / 2  # ~1.457
    hips_y = bones[0, 1]   # ~0.924
    neck_y = bones[4, 1]   # ~1.466
    arm_span = bones[11, 0] - bones[8, 0]  # R.hand.x - L.hand.x ≈ 1.260

    # Body torso Z center (excluding arms — use only center column)
    torso_mask = (body_v[:, 1] > hips_y) & (body_v[:, 1] < neck_y) & (np.abs(body_v[:, 0]) < 0.15)
    if torso_mask.sum() > 50:
        torso_z_center = (body_v[torso_mask, 2].min() + body_v[torso_mask, 2].max()) / 2
    else:
        torso_z_center = (body_v[:, 2].min() + body_v[:, 2].max()) / 2

    cloth_ext = a.max(0) - a.min(0)
    print(f"  Cloth extents: X={cloth_ext[0]:.3f} Y={cloth_ext[1]:.3f} Z={cloth_ext[2]:.3f}")
    print(f"  Body arm span: {arm_span:.3f}, torso Z center: {torso_z_center:.3f}")

    # 1. Center on origin
    center = (a.min(0) + a.max(0)) / 2
    a -= center

    # 2. Uniform scale: clothing X width → body arm span (+5% drape)
    scale = arm_span / cloth_ext[0] * 1.05
    a *= scale
    print(f"  Scale: {scale:.3f}")

    # 3. Flip Z: TRELLIS2 front faces +Z, body front faces -Z
    a[:, 2] = -a[:, 2]

    # 4. Position Y: top of clothing (hood) aligns with top of head
    head_top_y = body_v[:, 1].max()  # ~1.747
    a[:, 1] += head_top_y - a[:, 1].max()
    print(f"  Hood top → head top Y={head_top_y:.3f}")

    # 5. Center X on body center
    body_cx = (body_v[:, 0].min() + body_v[:, 0].max()) / 2
    a[:, 0] += body_cx - (a[:, 0].min() + a[:, 0].max()) / 2

    # 6. Center Z on body torso center
    a[:, 2] += torso_z_center - (a[:, 2].min() + a[:, 2].max()) / 2

    print(f"  Aligned: X=[{a[:,0].min():.3f},{a[:,0].max():.3f}] "
          f"Y=[{a[:,1].min():.3f},{a[:,1].max():.3f}] "
          f"Z=[{a[:,2].min():.3f},{a[:,2].max():.3f}]")
    print(f"  Body:   shoulder={shoulder_y:.3f}, neck={neck_y:.3f}, hips={hips_y:.3f}")

    return a.astype(np.float32)


# ── Weight Transfer ──────────────────────────────────────

def transfer_weights(body_v, body_w, cloth_v, cloth_f, k=8, max_d=0.5):
    """Transfer weights from body to clothing via KD-Tree."""
    tree = KDTree(body_v)
    dist, idx = tree.query(cloth_v, k=k)
    N = len(cloth_v)
    W = np.zeros((N, 18), np.float32)

    for i in range(N):
        tw = 0.0
        for j in range(k):
            d = dist[i][j]
            if d > max_d: continue
            w = 1.0 / (d + 1e-6)
            tw += w
            W[i] += body_w[idx[i][j]] * w
        if tw > 0:
            W[i] /= tw
        else:
            W[i] = body_w[idx[i][0]]

    print(f"  Smoothing clothing weights (5 iter, 272K verts)...")
    W = lap_smooth(W, build_adj(cloth_f, N), 5, 0.5)

    # Top-4 per vertex
    Ws = np.zeros_like(W)
    for i in range(N):
        t4 = np.argsort(W[i])[-4:][::-1]
        tw = W[i, t4]; m = tw > 1e-4
        if m.any():
            Ws[i, t4[m]] = tw[m]
        else:
            Ws[i, 0] = 1.0
    rs = Ws.sum(1, keepdims=True)
    Ws /= np.maximum(rs, 1e-8)
    return Ws


# ── GLB Export ───────────────────────────────────────────

def export_glb(verts, faces, normals, uvs, weights, bones, tex_png=None):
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
    pai = len(accs); accs.append({"bufferView": av(p.tobytes(), AB), "componentType": F, "count": len(p), "type": "VEC3", "min": p.min(0).tolist(), "max": p.max(0).tolist()})

    # Normal
    if normals is None: normals = calc_normals(verts, faces)
    n = normals.astype(np.float32)
    nai = len(accs); accs.append({"bufferView": av(n.tobytes(), AB), "componentType": F, "count": len(n), "type": "VEC3"})

    # UV
    uai = None
    if uvs is not None:
        u = uvs.astype(np.float32)
        uai = len(accs); accs.append({"bufferView": av(u.tobytes(), AB), "componentType": F, "count": len(u), "type": "VEC2"})

    # Indices
    mx = faces.max()
    if mx > 65535:
        idx = faces.astype(np.uint32).flatten(); ic = UI
    else:
        idx = faces.astype(np.uint16).flatten(); ic = US
    iai = len(accs); accs.append({"bufferView": av(idx.tobytes(), EB), "componentType": ic, "count": len(idx), "type": "SCALAR"})

    # JOINTS_0 / WEIGHTS_0
    N = len(verts)
    ja = np.zeros((N, 4), np.uint8); wa = np.zeros((N, 4), np.float32)
    for i in range(N):
        t4 = np.argsort(weights[i])[-4:][::-1]
        for j in range(4):
            if weights[i, t4[j]] > 1e-6:
                ja[i, j] = t4[j]; wa[i, j] = weights[i, t4[j]]
    ws = wa.sum(1, keepdims=True); wa /= np.maximum(ws, 1e-8)

    jai = len(accs); accs.append({"bufferView": av(ja.tobytes(), AB), "componentType": UB, "count": N, "type": "VEC4"})
    wai = len(accs); accs.append({"bufferView": av(wa.tobytes(), AB), "componentType": F, "count": N, "type": "VEC4"})

    # IBM
    ibm = np.zeros((18, 4, 4), np.float32)
    for i in range(18):
        ibm[i] = np.eye(4); ibm[i, 0, 3] = -bones[i, 0]; ibm[i, 1, 3] = -bones[i, 1]; ibm[i, 2, 3] = -bones[i, 2]
    ibm_c = np.ascontiguousarray(ibm.transpose(0, 2, 1))
    ibmai = len(accs); accs.append({"bufferView": av(ibm_c.tobytes(), AB), "componentType": F, "count": 18, "type": "MAT4"})

    # Texture
    imgs = []; texs = []
    mat = {"pbrMetallicRoughness": {"metallicFactor": 0.0, "roughnessFactor": 0.8}, "doubleSided": True}
    if tex_png:
        tvi = av(tex_png, None)
        imgs.append({"bufferView": tvi, "mimeType": "image/png"})
        texs.append({"source": 0})
        mat["pbrMetallicRoughness"]["baseColorTexture"] = {"index": 0}

    # Nodes
    bs = 1; jn = list(range(bs, bs + 18))
    ma = {"POSITION": pai, "NORMAL": nai, "JOINTS_0": jai, "WEIGHTS_0": wai}
    if uai is not None: ma["TEXCOORD_0"] = uai

    nodes = [{"name": "RiggedClothing", "mesh": 0, "skin": 0}]
    for i in range(18):
        bn = {"name": BONE_NAMES[i]}
        pi = BONE_PARENTS[i]
        bn["translation"] = (bones[i] - bones[pi]).tolist() if pi >= 0 else bones[i].tolist()
        ch = [j + bs for j in range(18) if BONE_PARENTS[j] == i]
        if ch: bn["children"] = ch
        nodes.append(bn)

    g = {
        "asset": {"version": "2.0", "generator": "AR-VTON v3 (SAM3D joints)"},
        "scene": 0,
        "scenes": [{"nodes": [0, bs]}],
        "nodes": nodes,
        "meshes": [{"primitives": [{"attributes": ma, "indices": iai, "material": 0}]}],
        "skins": [{"inverseBindMatrices": ibmai, "joints": jn, "skeleton": bs}],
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


def calc_normals(v, f):
    n = np.zeros_like(v, np.float32)
    for face in f:
        fn = np.cross(v[face[1]] - v[face[0]], v[face[2]] - v[face[0]])
        n[face[0]] += fn; n[face[1]] += fn; n[face[2]] += fn
    l = np.linalg.norm(n, axis=1, keepdims=True)
    return n / np.maximum(l, 1e-8)


# ── Main ─────────────────────────────────────────────────

def main():
    BASE = Path(r"C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference")
    AVATAR = str(BASE / "test_output/render/person_0 (2).glb")
    CLOTH = str(BASE / "test_output/render/trellis2_output_7_review/attempts/trellis2_output (7).glb")
    OUT = BASE / "test_output/render"

    print("=" * 60)
    print("  VTON Weight Transfer v3 (SAM 3D Body joints)")
    print("=" * 60)

    # ── 1. Load Avatar ──
    print("\n[1] Loading SAM 3D Body avatar...")
    ag, ab = parse_glb(AVATAR)
    bp = ag["meshes"][0]["primitives"][0]
    bv = read_acc(ag, ab, bp["attributes"]["POSITION"]).astype(np.float32)
    bn = read_acc(ag, ab, bp["attributes"]["NORMAL"]).astype(np.float32)
    bf = read_acc(ag, ab, bp["indices"])
    if bf.ndim == 1: bf = bf.reshape(-1, 3)
    bf = bf.astype(np.int32)

    # Flip Y: SAM 3D has head at negative Y
    bv[:, 1] = -bv[:, 1]
    bn[:, 1] = -bn[:, 1]
    # Flip face winding after Y-flip to fix normals
    bf = bf[:, ::-1]

    print(f"  Body: {len(bv)} verts, {len(bf)} faces")
    print(f"  Y range: [{bv[:, 1].min():.3f}, {bv[:, 1].max():.3f}]")

    # ── 2. Extract ACTUAL SAM 3D Skeleton ──
    print("\n[2] Extracting SAM 3D Body skeleton (88 joints → 18 VRM bones)...")
    bones = extract_sam3d_skeleton(ag)

    print("  VRM Skeleton (from actual SAM 3D joint positions):")
    for i, name in enumerate(BONE_NAMES):
        p = bones[i]
        print(f"    {i:2d} {name:18s}: ({p[0]:+.4f}, {p[1]:+.4f}, {p[2]:+.4f})")

    # ── 3. Body Weights ──
    print("\n[3] Computing body weights (18K verts)...")
    bw = compute_body_weights(bv, bf, bones)
    print(f"  Done: {bw.shape}, weight sums: [{bw.sum(1).min():.4f}, {bw.sum(1).max():.4f}]")

    # ── 4. Load Clothing ──
    print("\n[4] Loading clothing (original 272K mesh)...")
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
            print(f"  Texture: {len(tex)} bytes")

    # ── 5. Align ──
    print("\n[5] Aligning clothing to body...")
    cv = align_clothing(cv, bv, bones)

    # ── 6. Transfer Weights ──
    print("\n[6] Transferring weights (body→clothing)...")
    cw = transfer_weights(bv, bw, cv, cf)
    print(f"  Avg bones/vertex: {(cw > 0.01).sum(1).mean():.1f}")

    # ── 7. Export ──
    print("\n[7] Exporting...")
    glb = export_glb(cv, cf, cn, cu, cw, bones, tex)
    op = OUT / "rigged_clothing_vton.glb"
    op.write_bytes(glb)
    print(f"  Clothing: {op.name} ({len(glb) / 1024:.0f} KB)")

    glb2 = export_glb(bv, bf, bn, None, bw, bones, None)
    op2 = OUT / "rigged_body_debug.glb"
    op2.write_bytes(glb2)
    print(f"  Body: {op2.name} ({len(glb2) / 1024:.0f} KB)")

    print(f"\n  Done! → http://localhost:8080/vton_viewer.html")


if __name__ == "__main__":
    main()
