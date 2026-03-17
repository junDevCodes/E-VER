"""
Blender Weight Injection: Phase 1

Uses pre-computed Blender weights (garment_weights.npz) from blender_weights.py
and injects them into the original clothing geometry.

NO re-export from Blender. NO KDTree. NO Python weight computation.
Blender's Data Transfer (VNORPROJ) provides the weights.
Python only handles alignment + GLB assembly.

Usage: python blender_inject.py  (or via WSL)
"""
from __future__ import annotations
import json, numpy as np
from pathlib import Path
from weight_transfer import (
    parse_glb, read_acc, export_glb, calc_normals,
    align_clothing, apply_bind_pose, detect_sleeve_dir, body_arm_direction,
    rotation_between,
    J_L_UPARM, J_R_UPARM, J_C_HEAD,
    LEFT_ARM_JOINTS, RIGHT_ARM_JOINTS,
)


def main():
    import platform
    if 'microsoft' in platform.uname().release.lower() or platform.system() == 'Linux':
        BASE = Path("/mnt/c/Users/SSAFY/Desktop/gitlab/3DTest/S14P21M104/services/inference")
    else:
        BASE = Path(r"C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference")

    AVATAR = str(BASE / "test_output/render/rigged_avatar.glb")
    CLOTH = str(BASE / "test_output/render/trellis2_output_7_review/attempts/trellis2_output (7).glb")
    NPZ = str(BASE / "test_output/render/garment_weights.npz")
    OUT = BASE / "test_output/render"

    print("=" * 60)
    print("  Blender Weight Injection (Phase 1)")
    print("  Blender VNORPROJ weights → original geometry → GLB")
    print("=" * 60)

    # ── 1. Load avatar (skeleton info only) ──
    print("\n[1] Loading avatar skeleton...")
    ag, ab = parse_glb(AVATAR)
    skin = ag["skins"][0]
    num_aj = len(skin["joints"])

    # Body verts for alignment reference
    body_node = None
    for node in ag["nodes"]:
        if node.get("name") == "body_mesh":
            body_node = node
            break
    prim = ag["meshes"][body_node["mesh"]]["primitives"][0]
    bv = read_acc(ag, ab, prim["attributes"]["POSITION"]).astype(np.float32)

    # IBM → bone positions
    ibm_raw = read_acc(ag, ab, skin["inverseBindMatrices"]).astype(np.float32)
    ibm_4x4 = ibm_raw.reshape(num_aj, 4, 4).transpose(0, 2, 1)
    bone_world = np.linalg.inv(ibm_4x4)
    bone_pos = bone_world[:, :3, 3].astype(np.float32)

    print(f"  Skeleton: {num_aj} joints")
    print(f"  Body: {len(bv)} verts")

    # ── 2. Load original clothing geometry ──
    print("\n[2] Loading original clothing geometry...")
    cg, cb = parse_glb(CLOTH)
    cp = cg["meshes"][0]["primitives"][0]
    cv = read_acc(cg, cb, cp["attributes"]["POSITION"]).astype(np.float32)
    cn = read_acc(cg, cb, cp["attributes"]["NORMAL"]).astype(np.float32)
    cu = read_acc(cg, cb, cp["attributes"]["TEXCOORD_0"]).astype(np.float32) if "TEXCOORD_0" in cp["attributes"] else None
    cf = read_acc(cg, cb, cp["indices"])
    if cf.ndim == 1:
        cf = cf.reshape(-1, 3)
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

    # ── 3. Load Blender weights (NPZ) ──
    print("\n[3] Loading Blender weights...")
    d = np.load(NPZ, allow_pickle=True)
    npz_joints = d["joints"]    # (N, 4) int32 — already in avatar joint index space
    npz_weights = d["weights"]  # (N, 4) float32 — normalized
    npz_bone_names = json.loads(str(d["bone_names"]))

    assert len(npz_joints) == len(cv), f"Vertex count mismatch: NPZ={len(npz_joints)}, GLB={len(cv)}"
    assert len(npz_bone_names) == num_aj, f"Joint count mismatch: NPZ={len(npz_bone_names)}, avatar={num_aj}"

    has_weight = (npz_weights.sum(axis=1) > 0.01).sum()
    print(f"  NPZ: {len(npz_joints)} verts, {has_weight} weighted ({100*has_weight/len(npz_joints):.1f}%)")
    print(f"  Avg bones/vert: {(npz_weights > 0.001).sum(axis=1).mean():.1f}")

    # Expand to full weight matrix for bind pose application
    cw = np.zeros((len(cv), num_aj), np.float32)
    for i in range(len(cv)):
        for j in range(4):
            if npz_weights[i, j] > 1e-6:
                cw[i, npz_joints[i, j]] += npz_weights[i, j]
    # Normalize
    rs = cw.sum(axis=1, keepdims=True)
    cw /= np.maximum(rs, 1e-8)

    # ── 4. Use Blender-aligned geometry (skip Python alignment) ──
    print("\n[4] Using Blender-aligned geometry (Z-up → Y-up)...")
    npz_verts = d["vertices"]  # Blender Z-up space
    # Convert: glTF(x, y, z) = Blender(x, z, -y)
    cv = np.column_stack([npz_verts[:, 0], npz_verts[:, 2], -npz_verts[:, 1]])
    cv = cv.astype(np.float32)

    # Use NPZ faces too (Blender may have triangulated differently)
    npz_faces = d["faces"]
    if len(npz_faces) > 0:
        cf = npz_faces.astype(np.int32)

    cn = calc_normals(cv, cf)
    print(f"  Clothing Y-up: X=[{cv[:,0].min():.3f},{cv[:,0].max():.3f}] "
          f"Y=[{cv[:,1].min():.3f},{cv[:,1].max():.3f}] "
          f"Z=[{cv[:,2].min():.3f},{cv[:,2].max():.3f}]")
    print(f"  Body:          X=[{bv[:,0].min():.3f},{bv[:,0].max():.3f}] "
          f"Y=[{bv[:,1].min():.3f},{bv[:,1].max():.3f}] "
          f"Z=[{bv[:,2].min():.3f},{bv[:,2].max():.3f}]")

    # ── 4.5. Shift clothing UP to match body shoulder ──
    # Hoodie shoulder seam at Y≈1.30, body shoulder at Y≈1.42
    shoulder_y = (bone_pos[J_L_UPARM, 1] + bone_pos[J_R_UPARM, 1]) / 2
    # Find clothing shoulder Y: widest X around Y=1.25-1.35 area
    cloth_shoulder_y = 1.30  # from analysis: where clothing width matches body
    y_shift = shoulder_y - cloth_shoulder_y
    cv[:, 1] += y_shift
    cn = calc_normals(cv, cf)
    print(f"\n[4.5] Shifted clothing Y +{y_shift:.3f}m (shoulder align)")

    # ── 6. Export GLB ──
    print("\n[6] Exporting...")
    glb = export_glb(cv, cf, cn, cu, cw, ibm_raw, num_aj, tex)
    op = OUT / "rigged_clothing_vton.glb"
    op.write_bytes(glb)
    print(f"  → {op.name} ({len(glb) / 1024:.0f} KB)")
    print(f"\n  Done! → http://localhost:8080/vton_viewer.html")


if __name__ == "__main__":
    main()
