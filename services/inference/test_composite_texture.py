#!/usr/bin/env python3
"""
Composite Texture Pipeline:
  1. Base: PBR fabric texture (Tier1 or Tier2)
  2. Detect logo mask from original garment image
  3. Front-project original image onto mesh UV space
  4. Blend: PBR fabric (non-logo) + original image (logo area)
  5. Export GLB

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
TEX_OUTPUT.mkdir(parents=True, exist_ok=True)
RENDER_OUTPUT.mkdir(parents=True, exist_ok=True)
DEBUG_DIR.mkdir(parents=True, exist_ok=True)

img_path = Path(sys.argv[1]) if len(sys.argv) > 1 else SCRIPT_DIR.parent.parent / "cloth.jpg"
mesh_path = Path(sys.argv[2]) if len(sys.argv) > 2 else BASE_OUTPUT / "mesh" / "hunyuan3d_cloth_clean.obj"

assert img_path.exists(), f"Image not found: {img_path}"
assert mesh_path.exists(), f"Mesh not found: {mesh_path}"

print("=" * 60)
print(" Composite Texture: PBR Fabric + Original Logo")
print(f" Image: {img_path.name}")
print(f" Mesh: {mesh_path.name}")
print("=" * 60)

# =============================================================
# Step 1: Load and prepare mesh with UV
# =============================================================
print("\n[1] Loading and UV-unwrapping mesh...")
t0 = time.time()

mesh = trimesh.load(str(mesh_path), process=False)
print(f"  Loaded: {len(mesh.vertices):,} verts, {len(mesh.faces):,} faces")

TARGET_FACES = 200000
if len(mesh.faces) > TARGET_FACES:
    mesh = mesh.simplify_quadric_decimation(face_count=TARGET_FACES)
    print(f"  Decimated to {len(mesh.faces):,} faces")

# UV unwrap
vmapping, indices, uvs = xa.parametrize(
    mesh.vertices.astype(np.float32),
    mesh.faces.astype(np.uint32),
)
mesh = trimesh.Trimesh(vertices=mesh.vertices[vmapping], faces=indices)

uv_min = uvs.min(axis=0)
uv_max = uvs.max(axis=0)
uv_range = uv_max - uv_min
uv_range[uv_range == 0] = 1.0
uvs_norm = (uvs - uv_min) / uv_range

# Smooth mesh
try:
    import open3d as o3d
    o3d_mesh = o3d.geometry.TriangleMesh(
        vertices=o3d.utility.Vector3dVector(mesh.vertices),
        triangles=o3d.utility.Vector3iVector(mesh.faces),
    )
    o3d_mesh = o3d_mesh.filter_smooth_laplacian(number_of_iterations=3, lambda_filter=0.5)
    o3d_mesh.compute_vertex_normals()
    smooth_verts = np.asarray(o3d_mesh.vertices, dtype=np.float32)
    print(f"  Smoothed")
except ImportError:
    smooth_verts = mesh.vertices

print(f"  UV unwrapped: {len(uvs_norm)} coords ({time.time() - t0:.1f}s)")

# =============================================================
# Step 2: Detect logo mask from original image
# =============================================================
print("\n[2] Detecting logo mask...")
t0 = time.time()

from rembg import remove, new_session

img = Image.open(str(img_path)).convert("RGB")
img_rgb = np.array(img)

# Remove background to get garment mask
session = new_session("u2net")
rgba = remove(img, session=session, alpha_matting=False)
alpha = np.array(rgba)[:, :, 3]
garment_mask = alpha > 127

# Detect logo via color difference in LAB space
img_lab = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2LAB)
garment_pixels_lab = img_lab[garment_mask]
median_lab = np.median(garment_pixels_lab, axis=0)

diff = np.zeros(img_lab.shape[:2], dtype=np.float32)
diff[garment_mask] = np.sqrt(np.sum(
    (garment_pixels_lab.astype(np.float32) - median_lab) ** 2, axis=1
))

threshold = 30.0
logo_mask = (diff > threshold) & garment_mask

# Morphological cleanup
kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))
logo_mask_uint8 = logo_mask.astype(np.uint8) * 255
logo_mask_uint8 = cv2.morphologyEx(logo_mask_uint8, cv2.MORPH_CLOSE, kernel, iterations=2)
logo_mask_uint8 = cv2.morphologyEx(logo_mask_uint8, cv2.MORPH_DILATE, kernel, iterations=1)

logo_pixel_count = (logo_mask_uint8 > 0).sum()
print(f"  Logo pixels: {logo_pixel_count:,} ({logo_pixel_count / garment_mask.sum() * 100:.1f}% of garment)")
print(f"  Done in {time.time() - t0:.1f}s")

# Save debug mask
cv2.imwrite(str(DEBUG_DIR / "debug_composite_logo_mask.png"), logo_mask_uint8)

# =============================================================
# Step 3: Compute logo bounding box in normalized garment space
# =============================================================
print("\n[3] Computing logo position in garment space...")

# Get garment bounding box
garment_ys, garment_xs = np.where(garment_mask)
g_top, g_bottom = garment_ys.min(), garment_ys.max()
g_left, g_right = garment_xs.min(), garment_xs.max()
g_h = g_bottom - g_top
g_w = g_right - g_left

# Get logo bounding box
logo_ys, logo_xs = np.where(logo_mask_uint8 > 0)
l_top, l_bottom = logo_ys.min(), logo_ys.max()
l_left, l_right = logo_xs.min(), logo_xs.max()

# Logo position relative to garment (0~1 normalized)
logo_rel_top = (l_top - g_top) / g_h
logo_rel_bottom = (l_bottom - g_top) / g_h
logo_rel_left = (l_left - g_left) / g_w
logo_rel_right = (l_right - g_left) / g_w

print(f"  Garment bbox: ({g_left},{g_top}) -> ({g_right},{g_bottom})")
print(f"  Logo bbox: ({l_left},{l_top}) -> ({l_right},{l_bottom})")
print(f"  Logo relative pos: x=[{logo_rel_left:.2f}, {logo_rel_right:.2f}], y=[{logo_rel_top:.2f}, {logo_rel_bottom:.2f}]")

# =============================================================
# Step 4: Load base PBR texture (from Tier1)
# =============================================================
print("\n[4] Loading base PBR texture...")
t0 = time.time()

# Check if Tier1 textures exist
tier1_dir = BASE_OUTPUT / "texture" / "tier1"
tier1_diffuse_path = tier1_dir / "tier1_diffuse.png"
tier1_normal_path = tier1_dir / "tier1_normal.png"
tier1_roughness_path = tier1_dir / "tier1_roughness.png"

if tier1_diffuse_path.exists():
    base_diffuse = Image.open(str(tier1_diffuse_path)).convert("RGB")
    base_normal = Image.open(str(tier1_normal_path)).convert("RGB") if tier1_normal_path.exists() else None
    base_roughness = Image.open(str(tier1_roughness_path)).convert("L") if tier1_roughness_path.exists() else None
    print(f"  Loaded Tier1 PBR textures")
else:
    # Fallback: solid color from dominant garment color
    from sklearn.cluster import KMeans
    garment_pixels = img_rgb[garment_mask & (logo_mask_uint8 == 0)]
    kmeans = KMeans(n_clusters=1, random_state=42, n_init=10)
    kmeans.fit(garment_pixels.astype(np.float32))
    dom_color = kmeans.cluster_centers_[0].astype(np.uint8)
    base_diffuse = Image.new("RGB", (1024, 1024), tuple(dom_color))
    base_normal = None
    base_roughness = None
    print(f"  No Tier1 found, using solid color: RGB({dom_color[0]}, {dom_color[1]}, {dom_color[2]})")

TEX_SIZE = 1024
base_diffuse = base_diffuse.resize((TEX_SIZE, TEX_SIZE), Image.LANCZOS)
print(f"  Base texture: {TEX_SIZE}x{TEX_SIZE} ({time.time() - t0:.1f}s)")

# =============================================================
# Step 5: Front-project mesh to get UV -> image pixel mapping
# =============================================================
print("\n[5] Front-projecting mesh for UV mapping...")
t0 = time.time()

verts = smooth_verts.copy()

# Center mesh at origin
center = (verts.max(axis=0) + verts.min(axis=0)) / 2
verts_centered = verts - center
extents = verts.max(axis=0) - verts.min(axis=0)

# For each UV coordinate, find the corresponding 3D position,
# then project to the front view (XY plane) to get image coordinates.
# We map: mesh X -> image X, mesh Y -> image Y (front orthographic projection)

# Get per-vertex 3D positions for UV vertices
uv_verts_3d = verts_centered[mesh.faces[indices // 3 if len(indices) > 0 else indices]]

# Simpler approach: for each face, get UV coords and 3D coords,
# rasterize the face in UV space, and for each UV texel compute
# the corresponding 3D position via barycentric interpolation,
# then project to front view to sample the original image.

# Build UV -> 3D -> image pixel lookup via rasterization
base_np = np.array(base_diffuse).copy()
logo_orig = img_rgb.copy()
logo_mask_f = (logo_mask_uint8 / 255.0).astype(np.float32)

# Smooth the logo mask edges for blending
logo_mask_blur = cv2.GaussianBlur(logo_mask_f, (21, 21), 0)

# For front projection: orthographic projection
# mesh X -> image X (normalized 0-1), mesh Y -> image Y (normalized 0-1, inverted)
x_min, x_max = verts_centered[:, 0].min(), verts_centered[:, 0].max()
y_min, y_max = verts_centered[:, 1].min(), verts_centered[:, 1].max()
z_vals = verts_centered[:, 2]

# Only consider front-facing vertices (positive Z or near-front)
z_median = np.median(z_vals)

print(f"  Mesh extents: X=[{x_min:.3f}, {x_max:.3f}], Y=[{y_min:.3f}, {y_max:.3f}]")
print(f"  Z range: [{z_vals.min():.3f}, {z_vals.max():.3f}], median={z_median:.3f}")

# Rasterize each triangle in UV space
composite = base_np.copy()
logo_count = 0
total_texels = 0

faces_3d = mesh.faces
verts_3d = verts_centered

for fi in range(len(faces_3d)):
    # UV coordinates of this face's vertices
    uv0 = uvs_norm[faces_3d[fi][0]]
    uv1 = uvs_norm[faces_3d[fi][1]]
    uv2 = uvs_norm[faces_3d[fi][2]]

    # 3D coordinates
    v0 = verts_3d[faces_3d[fi][0]]
    v1 = verts_3d[faces_3d[fi][1]]
    v2 = verts_3d[faces_3d[fi][2]]

    # Face normal Z component (skip back-facing)
    e1 = v1 - v0
    e2 = v2 - v0
    normal_z = e1[0] * e2[1] - e1[1] * e2[0]
    if normal_z < 0:
        continue  # back-facing in front view

    # Average Z of face
    avg_z = (v0[2] + v1[2] + v2[2]) / 3
    if avg_z < z_median - extents[2] * 0.3:
        continue  # too far back

    # UV bounding box in texture space
    uv_coords = np.array([uv0, uv1, uv2])
    uv_px = uv_coords * TEX_SIZE

    u_min_px = max(0, int(np.floor(uv_px[:, 0].min())))
    u_max_px = min(TEX_SIZE - 1, int(np.ceil(uv_px[:, 0].max())))
    v_min_px = max(0, int(np.floor(uv_px[:, 1].min())))
    v_max_px = min(TEX_SIZE - 1, int(np.ceil(uv_px[:, 1].max())))

    if u_min_px >= u_max_px or v_min_px >= v_max_px:
        continue

    # For each texel in the UV bbox, check if inside triangle
    for ty in range(v_min_px, v_max_px + 1):
        for tx in range(u_min_px, u_max_px + 1):
            # Texel center in UV space
            p = np.array([tx + 0.5, ty + 0.5]) / TEX_SIZE

            # Barycentric coordinates
            d0 = uv0
            d1 = uv1 - uv0
            d2 = uv2 - uv0
            dp = p - d0

            dot11 = d1 @ d1
            dot12 = d1 @ d2
            dot22 = d2 @ d2
            dotp1 = dp @ d1
            dotp2 = dp @ d2

            denom = dot11 * dot22 - dot12 * dot12
            if abs(denom) < 1e-10:
                continue

            inv_denom = 1.0 / denom
            u_bary = (dot22 * dotp1 - dot12 * dotp2) * inv_denom
            v_bary = (dot11 * dotp2 - dot12 * dotp1) * inv_denom

            if u_bary < -0.001 or v_bary < -0.001 or (u_bary + v_bary) > 1.001:
                continue

            total_texels += 1

            # Interpolate 3D position
            pos_3d = v0 + u_bary * (v1 - v0) + v_bary * (v2 - v0)

            # Project to image space (orthographic front view)
            img_x = (pos_3d[0] - x_min) / (x_max - x_min)  # 0~1
            img_y = 1.0 - (pos_3d[1] - y_min) / (y_max - y_min)  # 0~1, flip Y

            # Map to original garment image coordinates
            px_x = int(g_left + img_x * g_w)
            px_y = int(g_top + img_y * g_h)

            if 0 <= px_x < img_rgb.shape[1] and 0 <= px_y < img_rgb.shape[0]:
                blend = logo_mask_blur[px_y, px_x]
                if blend > 0.01:
                    # Blend: logo area from original, rest from PBR
                    orig_color = logo_orig[px_y, px_x]
                    base_color = composite[TEX_SIZE - 1 - ty, tx]
                    blended = (orig_color * blend + base_color * (1 - blend)).astype(np.uint8)
                    composite[TEX_SIZE - 1 - ty, tx] = blended
                    logo_count += 1

print(f"  Rasterized {total_texels:,} texels, logo-blended {logo_count:,}")
print(f"  Done in {time.time() - t0:.1f}s")

# =============================================================
# Step 6: Export composite GLB
# =============================================================
print("\n[6] Exporting composite GLB...")
t0 = time.time()

composite_img = Image.fromarray(composite)
composite_img.save(str(TEX_OUTPUT / "composite_diffuse.png"))

# Roughness factor
roughness_factor = 0.84
if base_roughness:
    roughness_factor = float(np.array(base_roughness).mean() / 255.0)

normal_tex = base_normal.resize((TEX_SIZE, TEX_SIZE), Image.LANCZOS) if base_normal else None

material = trimesh.visual.material.PBRMaterial(
    baseColorTexture=composite_img,
    normalTexture=normal_tex,
    metallicFactor=0.0,
    roughnessFactor=roughness_factor,
)

textured_mesh = trimesh.Trimesh(
    vertices=smooth_verts,
    faces=mesh.faces,
    visual=trimesh.visual.TextureVisuals(uv=uvs_norm, material=material),
)

glb_path = RENDER_OUTPUT / f"composite_{img_path.stem}.glb"
textured_mesh.export(str(glb_path), file_type="glb")

print(f"  GLB: {glb_path} ({glb_path.stat().st_size / 1024**2:.1f} MB)")
print(f"  Done in {time.time() - t0:.1f}s")

print(f"\n{'=' * 60}")
print(f" DONE — Composite Texture (PBR + Logo)")
print(f" Output: {glb_path}")
print(f" Diffuse: composite_diffuse.png")
print(f"{'=' * 60}")
