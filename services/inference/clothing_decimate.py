"""
Total 5000 target: texture -> vertex color bake -> decimate -> GLB
Vertex color는 데시메이션 중 보간되어 UV보다 훨씬 안정적
"""
import os
import numpy as np
import trimesh
import pymeshlab

INPUT_GLB = "sample_2026-03-18T073759.797.glb"
OUTPUT_GLB = "decimated_5k.glb"

# === 1. Load + texture to vertex color ===
print("=== 1. Loading + baking texture to vertex colors ===")
scene = trimesh.load(INPUT_GLB)
geom = list(scene.geometry.values())[0]
verts = geom.vertices
faces = geom.faces
uv = geom.visual.uv
tex = np.array(geom.visual.material.baseColorTexture)  # (2048,2048,3+)

h, w = tex.shape[:2]
px = np.clip((uv[:, 0] * (w - 1)).astype(int), 0, w - 1)
py = np.clip(((1 - uv[:, 1]) * (h - 1)).astype(int), 0, h - 1)
vertex_colors = tex[py, px, :3]  # RGB per vertex

# RGBA (alpha=255)
vc_rgba = np.hstack([vertex_colors, np.full((len(vertex_colors), 1), 255, dtype=np.uint8)])

print(f"  {len(verts):,} verts, {len(faces):,} faces")
print(f"  Vertex colors baked from {w}x{h} texture")

# === 2. Split ===
print("\n=== 2. Splitting ===")
y_min, y_max = verts[:, 1].min(), verts[:, 1].max()
y_range = y_max - y_min
HEAD_Y = y_max - y_range * 0.15
JACKET_Y = y_max - y_range * 0.55
ARM_X = 0.22

centroids = verts[faces].mean(axis=1)
is_jacket = (centroids[:, 1] <= HEAD_Y) & (centroids[:, 1] > JACKET_Y) & (np.abs(centroids[:, 0]) <= ARM_X)

j_fidx = np.where(is_jacket)[0]
o_fidx = np.where(~is_jacket)[0]
print(f"  Jacket: {len(j_fidx):,} | Other: {len(o_fidx):,}")

# === 3. Helper: submesh with vertex colors -> PLY ===
def extract_and_save(verts, faces, colors, face_idx, ply_path):
    sub_faces = faces[face_idx]
    uniq, reidx = np.unique(sub_faces, return_inverse=True)
    sv, sf = verts[uniq], reidx.reshape(-1, 3)
    sc = colors[uniq]
    m = trimesh.Trimesh(vertices=sv, faces=sf)
    m.visual.vertex_colors = sc
    m.export(ply_path)
    return len(sv), len(sf)

# === 4. Jacket: 4000 faces ===
print("\n=== 4. Jacket -> 4000 faces ===")
nv, nf = extract_and_save(verts, faces, vc_rgba, j_fidx, "_jacket.ply")
print(f"  Input: {nv:,} verts, {nf:,} faces")

ms = pymeshlab.MeshSet()
ms.load_new_mesh("_jacket.ply")
ms.meshing_decimation_quadric_edge_collapse(
    targetfacenum=7000,
    qualitythr=1.0,
)
jm = ms.current_mesh()
j_v, j_f = jm.vertex_matrix(), jm.face_matrix()
j_c = (jm.vertex_color_matrix()[:, :4] * 255).astype(np.uint8)
print(f"  Result: {len(j_v):,} verts, {len(j_f):,} faces")

# === 5. Other: 1000 faces ===
print("\n=== 5. Other -> 1000 faces ===")
nv2, nf2 = extract_and_save(verts, faces, vc_rgba, o_fidx, "_other.ply")
print(f"  Input: {nv2:,} verts, {nf2:,} faces")

ms2 = pymeshlab.MeshSet()
ms2.load_new_mesh("_other.ply")
ms2.meshing_decimation_quadric_edge_collapse(
    targetfacenum=1500,
    qualitythr=1.0,
)
om = ms2.current_mesh()
o_v, o_f = om.vertex_matrix(), om.face_matrix()
o_c = (om.vertex_color_matrix()[:, :4] * 255).astype(np.uint8)
print(f"  Result: {len(o_v):,} verts, {len(o_f):,} faces")

# === 6. Merge ===
print("\n=== 6. Merging ===")
offset = len(j_v)
m_verts = np.vstack([j_v, o_v])
m_faces = np.vstack([j_f, o_f + offset])
m_colors = np.vstack([j_c, o_c])

final = trimesh.Trimesh(vertices=m_verts, faces=m_faces)
final.visual.vertex_colors = m_colors

total = len(m_faces)
print(f"  Jacket: {len(j_f):,} ({len(j_f)/total*100:.1f}%)")
print(f"  Other:  {len(o_f):,} ({len(o_f)/total*100:.1f}%)")
print(f"  TOTAL:  {total:,} faces")

# === 7. Save ===
print(f"\n=== 7. Saving {OUTPUT_GLB} ===")
final.export(OUTPUT_GLB)
print(f"  {len(faces):,} -> {total:,} faces")
print(f"  Colors: vertex color (baked from texture)")
print(f"  Saved: {os.path.abspath(OUTPUT_GLB)}")

for f in ["_jacket.ply", "_other.ply"]:
    if os.path.exists(f):
        os.remove(f)

print("\nDone!")
