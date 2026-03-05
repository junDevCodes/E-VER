#!/usr/bin/env python3
"""
Composite Texture v5:
  - Smooth BEFORE xatlas (avoids UV seam vertex separation)
  - No normal map (avoids UV island boundary artifacts)
  - process=False after xatlas (preserves UV vertex ordering)
  - 4096x4096 texture for logo detail

Usage:
    python test_composite_texture.py [image_path] [mesh_path]
"""
import sys
import time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
import trimesh
import xatlas as xa

SCRIPT_DIR = Path(__file__).resolve().parent
BASE_OUTPUT = SCRIPT_DIR / "test_output"
TEX_OUTPUT = BASE_OUTPUT / "texture" / "composite"
RENDER_OUTPUT = BASE_OUTPUT / "render"
DEBUG_DIR = BASE_OUTPUT / "debug"
for d in [TEX_OUTPUT, RENDER_OUTPUT, DEBUG_DIR]:
    d.mkdir(parents=True, exist_ok=True)

img_path = Path(sys.argv[1]) if len(sys.argv) > 1 else SCRIPT_DIR.parent.parent / "cloth.jpg"
mesh_path = Path(sys.argv[2]) if len(sys.argv) > 2 else BASE_OUTPUT / "mesh" / "hunyuan3d_cloth_clean.obj"

assert img_path.exists(), f"Image not found: {img_path}"
assert mesh_path.exists(), f"Mesh not found: {mesh_path}"

TEX_SIZE = 4096

print("=" * 60)
print(" Composite Texture v5")
print(f" Image: {img_path.name}")
print(f" Mesh: {mesh_path.name}")
print(f" Texture: {TEX_SIZE}x{TEX_SIZE}")
print("=" * 60)

# =============================================================
# Step 1: Load → Decimate → Smooth → xatlas UV
# =============================================================
print("\n[1] Mesh pipeline...")
t0 = time.time()

mesh = trimesh.load(str(mesh_path), process=False)
print(f"  Loaded: {len(mesh.vertices):,} verts, {len(mesh.faces):,} faces")

TARGET_FACES = 200000
if len(mesh.faces) > TARGET_FACES:
    mesh = mesh.simplify_quadric_decimation(face_count=TARGET_FACES)
    print(f"  Decimated to {len(mesh.faces):,} faces")

# Smooth BEFORE xatlas to avoid UV seam vertex issues
try:
    import open3d as o3d
    o3d_mesh = o3d.geometry.TriangleMesh(
        vertices=o3d.utility.Vector3dVector(mesh.vertices),
        triangles=o3d.utility.Vector3iVector(mesh.faces),
    )
    o3d_mesh = o3d_mesh.filter_smooth_laplacian(number_of_iterations=3, lambda_filter=0.5)
    o3d_mesh.compute_vertex_normals()
    mesh = trimesh.Trimesh(
        vertices=np.asarray(o3d_mesh.vertices, dtype=np.float32),
        faces=mesh.faces,
        process=False,
    )
    print(f"  Smoothed (before UV)")
except ImportError:
    pass

# xatlas UV unwrap on smoothed mesh
vmapping, indices, uvs = xa.parametrize(
    mesh.vertices.astype(np.float32),
    mesh.faces.astype(np.uint32),
)
verts = mesh.vertices[vmapping].astype(np.float32)
faces = indices

# Normalize UVs
uv_min, uv_max = uvs.min(axis=0), uvs.max(axis=0)
uv_range = uv_max - uv_min
uv_range[uv_range == 0] = 1.0
uvs_norm = (uvs - uv_min) / uv_range

print(f"  UV: {len(uvs_norm):,} coords, {len(faces):,} faces")
print(f"  Done ({time.time() - t0:.1f}s)")

# =============================================================
# Step 2: Load base texture + export base_only
# =============================================================
print("\n[2] Loading base texture...")

tier2_dir = BASE_OUTPUT / "texture" / "tier2"
tier1_dir = BASE_OUTPUT / "texture" / "tier1"
tier2_diff = tier2_dir / "tier2_basecolor.png"
tier1_diff = tier1_dir / "tier1_diffuse.png"

if tier2_diff.exists():
    base_diffuse = Image.open(str(tier2_diff)).convert("RGB").resize((TEX_SIZE, TEX_SIZE), Image.LANCZOS)
    print(f"  Loaded Tier2")
elif tier1_diff.exists():
    base_diffuse = Image.open(str(tier1_diff)).convert("RGB").resize((TEX_SIZE, TEX_SIZE), Image.LANCZOS)
    print(f"  Loaded Tier1")
else:
    base_diffuse = Image.new("RGB", (TEX_SIZE, TEX_SIZE), (15, 15, 12))
    print(f"  Fallback solid")

# Base-only GLB (no normal map — clean surface)
base_mat = trimesh.visual.material.PBRMaterial(
    baseColorTexture=base_diffuse,
    metallicFactor=0.0,
    roughnessFactor=0.85,
)
base_mesh = trimesh.Trimesh(
    vertices=verts, faces=faces,
    visual=trimesh.visual.TextureVisuals(uv=uvs_norm, material=base_mat),
    process=False,
)
base_glb = RENDER_OUTPUT / "base_only_cloth.glb"
base_mesh.export(str(base_glb), file_type="glb")
print(f"  base_only: {base_glb.name} ({base_glb.stat().st_size / 1024**2:.1f} MB)")

# =============================================================
# Step 3: Detect logo mask
# =============================================================
print("\n[3] Logo mask...")
t0 = time.time()

from rembg import remove, new_session

img = Image.open(str(img_path)).convert("RGB")
img_rgb = np.array(img)
h_img, w_img = img_rgb.shape[:2]

session = new_session("u2net")
rgba = remove(img, session=session, alpha_matting=False)
alpha = np.array(rgba)[:, :, 3]
garment_mask = alpha > 127

img_lab = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2LAB)
garment_pixels_lab = img_lab[garment_mask]
median_lab = np.median(garment_pixels_lab, axis=0)

diff = np.zeros(img_lab.shape[:2], dtype=np.float32)
diff[garment_mask] = np.sqrt(np.sum(
    (garment_pixels_lab.astype(np.float32) - median_lab) ** 2, axis=1
))

logo_mask = (diff > 30.0) & garment_mask

# Erode garment mask heavily to exclude edges, seams, arm gaps, pockets
# Only keep deep interior of garment where actual logo/print would be
erode_kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (60, 60))
garment_interior = cv2.erode(garment_mask.astype(np.uint8) * 255, erode_kernel, iterations=1) > 0
logo_mask = logo_mask & garment_interior

kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))
logo_mask_uint8 = logo_mask.astype(np.uint8) * 255
logo_mask_uint8 = cv2.morphologyEx(logo_mask_uint8, cv2.MORPH_CLOSE, kernel, iterations=2)
logo_mask_uint8 = cv2.morphologyEx(logo_mask_uint8, cv2.MORPH_DILATE,
                                    cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)),
                                    iterations=1)

# Remove small noise blobs (keep only large connected components)
num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(logo_mask_uint8, connectivity=8)
min_area = 2000  # only keep substantial logo regions
for i in range(1, num_labels):
    if stats[i, cv2.CC_STAT_AREA] < min_area:
        logo_mask_uint8[labels == i] = 0

print(f"  Logo: {(logo_mask_uint8 > 0).sum():,} px ({time.time() - t0:.1f}s)")
cv2.imwrite(str(DEBUG_DIR / "debug_composite_logo_mask.png"), logo_mask_uint8)

# Garment bbox
garment_ys, garment_xs = np.where(garment_mask)
g_top, g_bottom = garment_ys.min(), garment_ys.max()
g_left, g_right = garment_xs.min(), garment_xs.max()
g_h, g_w = float(g_bottom - g_top), float(g_right - g_left)

# =============================================================
# Step 4: Front-project logo
# =============================================================
print("\n[4] Projecting logo...")
t0 = time.time()

center = (verts.max(axis=0) + verts.min(axis=0)) / 2
verts_c = verts - center
x_min, x_max = verts_c[:, 0].min(), verts_c[:, 0].max()
y_min, y_max = verts_c[:, 1].min(), verts_c[:, 1].max()
z_median = np.median(verts_c[:, 2])
extents = verts.max(axis=0) - verts.min(axis=0)

vert_img_x = g_left + ((verts_c[:, 0] - x_min) / (x_max - x_min)) * g_w
vert_img_y = g_top + (1.0 - (verts_c[:, 1] - y_min) / (y_max - y_min)) * g_h

# Front-facing filter
v0, v1, v2 = verts_c[faces[:, 0]], verts_c[faces[:, 1]], verts_c[faces[:, 2]]
e1, e2 = v1 - v0, v2 - v0
normal_z = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
avg_z = (v0[:, 2] + v1[:, 2] + v2[:, 2]) / 3.0
front_mask = (normal_z >= 0) & (avg_z >= z_median - extents[2] * 0.3)
front_idx = np.where(front_mask)[0]

# Logo face filter
f_verts = faces[front_idx]
has_logo = np.zeros(len(front_idx), dtype=bool)
for k in range(3):
    vx = np.clip(vert_img_x[f_verts[:, k]].astype(np.int32), 0, w_img - 1)
    vy = np.clip(vert_img_y[f_verts[:, k]].astype(np.int32), 0, h_img - 1)
    has_logo |= logo_mask_uint8[vy, vx] > 0
logo_face_idx = front_idx[has_logo]

print(f"  Front: {len(front_idx):,}, Logo faces: {len(logo_face_idx):,}")

# UV rasterization
uv_px_x = (uvs_norm[:, 0] * (TEX_SIZE - 1)).astype(np.float32)
uv_px_y = ((1.0 - uvs_norm[:, 1]) * (TEX_SIZE - 1)).astype(np.float32)

coord_map_x = np.full((TEX_SIZE, TEX_SIZE), -1, dtype=np.float32)
coord_map_y = np.full((TEX_SIZE, TEX_SIZE), -1, dtype=np.float32)

for fi in logo_face_idx:
    vi = faces[fi]
    pts = np.array([
        [uv_px_x[vi[0]], uv_px_y[vi[0]]],
        [uv_px_x[vi[1]], uv_px_y[vi[1]]],
        [uv_px_x[vi[2]], uv_px_y[vi[2]]],
    ], dtype=np.float32)
    pts_int = pts.astype(np.int32)

    bx_min = max(0, pts_int[:, 0].min())
    bx_max = min(TEX_SIZE - 1, pts_int[:, 0].max())
    by_min = max(0, pts_int[:, 1].min())
    by_max = min(TEX_SIZE - 1, pts_int[:, 1].max())
    if bx_min >= bx_max or by_min >= by_max:
        continue

    bw, bh = bx_max - bx_min + 1, by_max - by_min + 1
    local_pts = pts_int - np.array([[bx_min, by_min]])
    local_mask = np.zeros((bh, bw), dtype=np.uint8)
    cv2.fillConvexPoly(local_mask, local_pts, 1)

    lys, lxs = np.where(local_mask > 0)
    if len(lys) == 0:
        continue

    gxs, gys = lxs + bx_min, lys + by_min

    p0, p1, p2 = pts[0], pts[1], pts[2]
    px, py = gxs.astype(np.float32) + 0.5, gys.astype(np.float32) + 0.5
    d1, d2 = p1 - p0, p2 - p0
    denom = d1[0] * d2[1] - d1[1] * d2[0]
    if abs(denom) < 1e-10:
        continue

    inv = 1.0 / denom
    dp_x, dp_y = px - p0[0], py - p0[1]
    u = (d2[1] * dp_x - d2[0] * dp_y) * inv
    v = (d1[0] * dp_y - d1[1] * dp_x) * inv
    u, v = np.clip(u, 0, 1), np.clip(v, 0, 1)
    w = np.clip(1.0 - u - v, 0, 1)
    s = u + v + w; u /= s; v /= s; w = 1.0 - u - v

    coord_map_x[gys, gxs] = w * vert_img_x[vi[0]] + u * vert_img_x[vi[1]] + v * vert_img_x[vi[2]]
    coord_map_y[gys, gxs] = w * vert_img_y[vi[0]] + u * vert_img_y[vi[1]] + v * vert_img_y[vi[2]]

valid = coord_map_x >= 0
valid_count = valid.sum()
print(f"  Mapped: {valid_count:,} texels ({time.time() - t0:.1f}s)")

# =============================================================
# Step 5: Blend logo
# =============================================================
print("\n[5] Blending...")

composite = np.array(base_diffuse).copy()
vy_arr, vx_arr = np.where(valid)
img_x = np.clip(coord_map_x[vy_arr, vx_arr].astype(np.int32), 0, w_img - 1)
img_y = np.clip(coord_map_y[vy_arr, vx_arr].astype(np.int32), 0, h_img - 1)

is_logo = logo_mask_uint8[img_y, img_x] > 0
logo_count = is_logo.sum()
print(f"  Logo texels: {logo_count:,} / {valid_count:,}")

if logo_count > 0:
    idx = np.where(is_logo)[0]
    composite[vy_arr[idx], vx_arr[idx]] = img_rgb[img_y[idx], img_x[idx]]

composite_img = Image.fromarray(composite)
composite_img.save(str(TEX_OUTPUT / "composite_diffuse.png"))

# =============================================================
# Step 6: Export GLB (NO normal map — clean surface)
# =============================================================
print("\n[6] Exporting...")
t0 = time.time()

comp_mat = trimesh.visual.material.PBRMaterial(
    baseColorTexture=composite_img,
    metallicFactor=0.0,
    roughnessFactor=0.85,
)
comp_mesh = trimesh.Trimesh(
    vertices=verts, faces=faces,
    visual=trimesh.visual.TextureVisuals(uv=uvs_norm, material=comp_mat),
    process=False,
)
comp_glb = RENDER_OUTPUT / f"composite_{img_path.stem}.glb"
comp_mesh.export(str(comp_glb), file_type="glb")

print(f"  GLB: {comp_glb.name} ({comp_glb.stat().st_size / 1024**2:.1f} MB)")
print(f"  Done ({time.time() - t0:.1f}s)")

print(f"\n{'=' * 60}")
print(f" DONE — Composite v5")
print(f" base_only:  {base_glb}")
print(f" composite:  {comp_glb}")
print(f"{'=' * 60}")
