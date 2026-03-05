#!/usr/bin/env python3
"""
Tier 1 Texture Pipeline Test:
  FashionCLIP material classification → ambientCG PBR lookup → color transfer → mesh texturing

Pipeline:
1. Classify garment material from photo (FashionCLIP zero-shot)
2. Extract dominant color from garment photo (K-means)
3. Load matching PBR texture from local library
4. Color-shift PBR diffuse map to match garment color
5. Apply PBR maps to Hunyuan3D mesh → export GLB

Usage:
    python test_tier1_texture.py [image_path] [mesh_path]
"""
import sys
import time
import json
from pathlib import Path

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
BASE_OUTPUT = SCRIPT_DIR / "test_output"
TEX_OUTPUT = BASE_OUTPUT / "texture" / "tier1"
RENDER_OUTPUT = BASE_OUTPUT / "render"
TEX_OUTPUT.mkdir(parents=True, exist_ok=True)
RENDER_OUTPUT.mkdir(parents=True, exist_ok=True)

# Texture library directory
TEXTURE_LIB = SCRIPT_DIR / "texture_library"
TEXTURE_LIB.mkdir(exist_ok=True)

img_path = Path(sys.argv[1]) if len(sys.argv) > 1 else SCRIPT_DIR.parent.parent / "cloth.jpg"
mesh_path = Path(sys.argv[2]) if len(sys.argv) > 2 else BASE_OUTPUT / "mesh" / "hunyuan3d_cloth_clean.obj"

assert img_path.exists(), f"Image not found: {img_path}"
assert mesh_path.exists(), f"Mesh not found: {mesh_path}"

print("=" * 60)
print(" Tier 1: FashionCLIP + PBR Texture Pipeline")
print(f" Image: {img_path.name}")
print(f" Mesh: {mesh_path.name}")
print("=" * 60)

# =============================================================
# Step 1: Material Classification via CLIP zero-shot
# =============================================================
print("\n[1] Classifying garment material...")
t0 = time.time()

import torch
import open_clip

# Material categories with descriptive prompts
MATERIAL_LABELS = [
    "cotton fabric textile",
    "denim jeans fabric",
    "silk satin fabric",
    "leather material",
    "knit wool sweater fabric",
    "fleece sweatshirt fabric",
    "polyester nylon synthetic fabric",
    "linen fabric textile",
    "velvet fabric",
    "corduroy fabric",
    "canvas fabric",
    "jersey cotton t-shirt fabric",
    "chiffon sheer fabric",
    "tweed wool fabric",
]

# Short names for display and lookup
MATERIAL_SHORT = [
    "cotton", "denim", "silk", "leather", "knit_wool",
    "fleece", "polyester", "linen", "velvet", "corduroy",
    "canvas", "jersey", "chiffon", "tweed",
]

# Load CLIP model (ViT-B/32 is small and fast)
device = "cuda" if torch.cuda.is_available() else "cpu"
model, _, preprocess = open_clip.create_model_and_transforms(
    "ViT-B-32", pretrained="laion2b_s34b_b79k"
)
model = model.to(device)
tokenizer = open_clip.get_tokenizer("ViT-B-32")

# Classify
garment_img = Image.open(str(img_path)).convert("RGB")
image_input = preprocess(garment_img).unsqueeze(0).to(device)
text_inputs = tokenizer(MATERIAL_LABELS).to(device)

with torch.no_grad():
    image_features = model.encode_image(image_input)
    text_features = model.encode_text(text_inputs)
    image_features /= image_features.norm(dim=-1, keepdim=True)
    text_features /= text_features.norm(dim=-1, keepdim=True)
    similarity = (image_features @ text_features.T).squeeze(0)
    probs = similarity.softmax(dim=0).cpu().numpy()

# Free CLIP from GPU
del model
torch.cuda.empty_cache()

# Results
ranked = sorted(zip(MATERIAL_SHORT, MATERIAL_LABELS, probs), key=lambda x: -x[2])
print(f"  Classification ({time.time() - t0:.1f}s):")
for name, label, prob in ranked[:5]:
    bar = "█" * int(prob * 40)
    print(f"    {name:15s} {prob:5.1%} {bar}")

top_material = ranked[0][0]
top_confidence = ranked[0][2]
print(f"\n  → Detected: {top_material} ({top_confidence:.1%})")

# =============================================================
# Step 2: Extract dominant color from garment image
# =============================================================
print("\n[2] Extracting dominant color...")
t0 = time.time()

import cv2
from sklearn.cluster import KMeans

# Use rembg to isolate garment, then extract color from garment pixels only
try:
    from rembg import remove, new_session
    session = new_session("u2net")
    rgba = remove(garment_img, session=session, alpha_matting=False)
    alpha = np.array(rgba)[:, :, 3]
    mask = alpha > 127
    img_rgb = np.array(garment_img)
    garment_pixels = img_rgb[mask]
    print(f"  Garment pixels (after rembg): {len(garment_pixels):,}")
except ImportError:
    img_rgb = np.array(garment_img)
    garment_pixels = img_rgb.reshape(-1, 3)
    print(f"  All pixels (no rembg): {len(garment_pixels):,}")

# K-means clustering for dominant colors
n_colors = 3
kmeans = KMeans(n_clusters=n_colors, random_state=42, n_init=10)
kmeans.fit(garment_pixels.astype(np.float32))
colors = kmeans.cluster_centers_.astype(int)
counts = np.bincount(kmeans.labels_)

# Sort by frequency
order = counts.argsort()[::-1]
colors = colors[order]
counts = counts[order]

print(f"  Dominant colors ({time.time() - t0:.1f}s):")
for i, (c, cnt) in enumerate(zip(colors, counts)):
    pct = cnt / counts.sum() * 100
    print(f"    #{i+1}: RGB({c[0]:3d}, {c[1]:3d}, {c[2]:3d}) — {pct:.0f}%")

dominant_color = colors[0]  # Most frequent color
print(f"\n  → Using: RGB({dominant_color[0]}, {dominant_color[1]}, {dominant_color[2]})")

# =============================================================
# Step 3: Load or generate PBR texture
# =============================================================
print("\n[3] Loading PBR texture...")
t0 = time.time()

# Material → ambientCG asset mapping
# These are real ambientCG asset IDs for fabric textures
MATERIAL_TO_ASSET = {
    "cotton":    "Fabric060",    # Cotton plain
    "denim":     "Fabric045",    # Denim blue
    "silk":      "Fabric049",    # Silk smooth
    "leather":   "Leather037",   # Leather
    "knit_wool": "Fabric055",    # Knit pattern
    "fleece":    "Fabric041",    # Fleece soft
    "polyester": "Fabric032",    # Synthetic
    "linen":     "Fabric061",    # Linen weave
    "velvet":    "Fabric042",    # Velvet
    "corduroy":  "Fabric046",    # Corduroy ridges
    "canvas":    "Fabric048",    # Canvas
    "jersey":    "Fabric060",    # Jersey (similar to cotton)
    "chiffon":   "Fabric049",    # Sheer (similar to silk)
    "tweed":     "Fabric055",    # Tweed (similar to knit)
}

asset_id = MATERIAL_TO_ASSET.get(top_material, "Fabric060")
asset_dir = TEXTURE_LIB / asset_id

def download_ambientcg_texture(asset_id: str, out_dir: Path, resolution: str = "1K") -> bool:
    """Download PBR texture set from ambientCG."""
    import requests
    import zipfile
    import io

    out_dir.mkdir(parents=True, exist_ok=True)

    # Check if already downloaded
    diffuse_candidates = list(out_dir.glob("*_Color*")) + list(out_dir.glob("*_Diffuse*"))
    if diffuse_candidates:
        return True

    print(f"  Downloading {asset_id} from ambientCG ({resolution})...")

    # Get download URL from API
    api_url = f"https://ambientcg.com/api/v2/full_json?id={asset_id}&include=downloadData"
    try:
        resp = requests.get(api_url, timeout=30)
        resp.raise_for_status()
        data = resp.json()

        # Find the right resolution ZIP
        downloads = data.get("foundAssets", [{}])[0].get("downloadFolders", {})
        zip_url = None

        for folder_key, folder_data in downloads.items():
            for dl in folder_data.get("downloadFiletypeCategories", {}).get("zip", {}).get("downloads", []):
                if resolution in dl.get("attribute", ""):
                    zip_url = dl.get("downloadLink") or dl.get("fullDownloadPath")
                    break
            if zip_url:
                break

        if not zip_url:
            print(f"  WARNING: Could not find {resolution} download for {asset_id}")
            return False

        # Download and extract
        print(f"  Downloading from: {zip_url}")
        zip_resp = requests.get(zip_url, timeout=120)
        zip_resp.raise_for_status()

        with zipfile.ZipFile(io.BytesIO(zip_resp.content)) as zf:
            zf.extractall(str(out_dir))

        print(f"  Extracted to: {out_dir}")
        return True

    except Exception as e:
        print(f"  Download failed: {e}")
        return False


def generate_procedural_texture(material: str, color: np.ndarray, size: int = 1024) -> dict:
    """Generate simple procedural PBR textures as fallback."""
    print(f"  Generating procedural {material} texture...")

    # Base color with slight variation
    diffuse = np.full((size, size, 3), color, dtype=np.float32)

    # Add fabric-like noise
    rng = np.random.RandomState(42)
    noise = rng.normal(0, 8, (size, size, 3)).astype(np.float32)

    # Material-specific patterns
    if material in ("knit_wool", "jersey", "fleece"):
        # Horizontal stitch-like lines
        for y in range(0, size, 4):
            noise[y, :, :] += 5
    elif material == "denim":
        # Diagonal twill pattern
        for y in range(size):
            for x in range(size):
                if (x + y) % 6 < 3:
                    noise[y, x, :] += 4
    elif material == "corduroy":
        # Vertical ridges
        for x in range(0, size, 8):
            noise[:, x:x+4, :] += 8
    elif material in ("velvet", "silk", "chiffon"):
        # Very smooth, minimal noise
        noise *= 0.3

    diffuse = np.clip(diffuse + noise, 0, 255).astype(np.uint8)

    # Normal map (flat with slight bumps)
    normal = np.full((size, size, 3), [128, 128, 255], dtype=np.uint8)
    bump = rng.normal(0, 3, (size, size)).astype(np.float32)
    if material in ("corduroy", "knit_wool", "tweed"):
        bump *= 3  # More pronounced bumps
    normal[:, :, 0] = np.clip(128 + bump, 0, 255).astype(np.uint8)
    normal[:, :, 1] = np.clip(128 + np.roll(bump, 1, axis=0), 0, 255).astype(np.uint8)

    # Roughness map (fabric is generally rough)
    base_roughness = {
        "silk": 0.3, "chiffon": 0.35, "leather": 0.5,
        "polyester": 0.55, "satin": 0.25,
    }.get(material, 0.75)  # Default: matte fabric

    roughness_noise = rng.normal(0, 0.05, (size, size))
    roughness = np.clip(base_roughness + roughness_noise, 0, 1)
    roughness = (roughness * 255).astype(np.uint8)

    return {
        "diffuse": Image.fromarray(diffuse),
        "normal": Image.fromarray(normal),
        "roughness": Image.fromarray(roughness, mode="L"),
    }


# Try to download from ambientCG, fall back to procedural
pbr_maps = None

if download_ambientcg_texture(asset_id, asset_dir):
    # Load downloaded PBR maps
    diffuse_files = list(asset_dir.glob("*_Color*")) + list(asset_dir.glob("*_Diffuse*"))
    normal_files = list(asset_dir.glob("*_Normal*")) + list(asset_dir.glob("*_NormalGL*"))
    rough_files = list(asset_dir.glob("*_Roughness*"))

    if diffuse_files:
        diffuse_img = Image.open(str(diffuse_files[0])).convert("RGB")
        normal_img = Image.open(str(normal_files[0])).convert("RGB") if normal_files else None
        rough_img = Image.open(str(rough_files[0])).convert("L") if rough_files else None

        pbr_maps = {
            "diffuse": diffuse_img,
            "normal": normal_img,
            "roughness": rough_img,
        }
        print(f"  Loaded ambientCG: {asset_id}")
        print(f"    Diffuse: {diffuse_img.size}")
        if normal_img:
            print(f"    Normal: {normal_img.size}")
        if rough_img:
            print(f"    Roughness: {rough_img.size}")

if pbr_maps is None:
    pbr_maps = generate_procedural_texture(top_material, dominant_color)
    print(f"  Using procedural fallback")

print(f"  Loaded in {time.time() - t0:.1f}s")

# =============================================================
# Step 4: Color-shift PBR diffuse to match garment color
# =============================================================
print("\n[4] Color-shifting texture to match garment...")
t0 = time.time()

def color_shift_texture(texture: Image.Image, target_rgb: np.ndarray) -> Image.Image:
    """Shift a PBR diffuse texture to match target color while preserving detail."""
    tex_np = np.array(texture).astype(np.float32)

    # Convert both to HSV for color manipulation
    target_hsv = cv2.cvtColor(
        np.array([[target_rgb]], dtype=np.uint8), cv2.COLOR_RGB2HSV
    )[0, 0].astype(np.float32)

    tex_bgr = cv2.cvtColor(tex_np.astype(np.uint8), cv2.COLOR_RGB2BGR)
    tex_hsv = cv2.cvtColor(tex_bgr, cv2.COLOR_BGR2HSV).astype(np.float32)

    # Get source mean HSV
    src_h_mean = tex_hsv[:, :, 0].mean()
    src_s_mean = tex_hsv[:, :, 1].mean()
    src_v_mean = tex_hsv[:, :, 2].mean()

    # Shift hue and saturation to target, preserve value variation
    tex_hsv[:, :, 0] = target_hsv[0]  # Set hue to target
    tex_hsv[:, :, 1] = np.clip(
        tex_hsv[:, :, 1] - src_s_mean + target_hsv[1], 0, 255
    )  # Shift saturation

    # Scale value to match target brightness while keeping contrast
    if src_v_mean > 0:
        v_scale = target_hsv[2] / src_v_mean
        tex_hsv[:, :, 2] = np.clip(tex_hsv[:, :, 2] * v_scale, 0, 255)
    else:
        tex_hsv[:, :, 2] = target_hsv[2]

    # Convert back
    result_bgr = cv2.cvtColor(tex_hsv.astype(np.uint8), cv2.COLOR_HSV2BGR)
    result_rgb = cv2.cvtColor(result_bgr, cv2.COLOR_BGR2RGB)

    return Image.fromarray(result_rgb)


diffuse_shifted = color_shift_texture(pbr_maps["diffuse"], dominant_color)
diffuse_shifted = diffuse_shifted.resize((1024, 1024), Image.LANCZOS)

# Save shifted texture
diffuse_shifted.save(str(TEX_OUTPUT / "tier1_diffuse.png"))
if pbr_maps["normal"]:
    pbr_maps["normal"].resize((1024, 1024), Image.LANCZOS).save(
        str(TEX_OUTPUT / "tier1_normal.png")
    )
if pbr_maps["roughness"]:
    pbr_maps["roughness"].resize((1024, 1024), Image.LANCZOS).save(
        str(TEX_OUTPUT / "tier1_roughness.png")
    )

# Save original (unshifted) for comparison
pbr_maps["diffuse"].resize((1024, 1024), Image.LANCZOS).save(
    str(TEX_OUTPUT / "tier1_diffuse_original.png")
)

print(f"  Color-shifted in {time.time() - t0:.1f}s")
print(f"  Saved: tier1_diffuse.png, tier1_normal.png, tier1_roughness.png")

# =============================================================
# Step 5: Apply to mesh and export GLB
# =============================================================
print("\n[5] Applying texture to mesh...")
t0 = time.time()

import trimesh
import xatlas as xa

# Load mesh
mesh = trimesh.load(str(mesh_path), process=False)
print(f"  Loaded mesh: {len(mesh.vertices):,} verts, {len(mesh.faces):,} faces")

# Decimate to reasonable size
TARGET_FACES = 200000
if len(mesh.faces) > TARGET_FACES:
    mesh = mesh.simplify_quadric_decimation(face_count=TARGET_FACES)
    print(f"  Decimated to {len(mesh.faces):,} faces")

# UV unwrap with xatlas
vmapping, indices, uvs = xa.parametrize(
    mesh.vertices.astype(np.float32),
    mesh.faces.astype(np.uint32),
)
mesh = trimesh.Trimesh(vertices=mesh.vertices[vmapping], faces=indices, process=False)
uv_min = uvs.min(axis=0)
uv_max = uvs.max(axis=0)
uv_range = uv_max - uv_min
uv_range[uv_range == 0] = 1.0
uvs = (uvs - uv_min) / uv_range
print(f"  UV unwrapped: {len(uvs)} coords")

# Smooth mesh with Open3D
try:
    import open3d as o3d
    o3d_mesh = o3d.geometry.TriangleMesh(
        vertices=o3d.utility.Vector3dVector(mesh.vertices),
        triangles=o3d.utility.Vector3iVector(mesh.faces),
    )
    o3d_mesh = o3d_mesh.filter_smooth_laplacian(number_of_iterations=3, lambda_filter=0.5)
    o3d_mesh.compute_vertex_normals()
    smooth_verts = np.asarray(o3d_mesh.vertices, dtype=np.float32)
    print(f"  Applied Laplacian smoothing")
except ImportError:
    smooth_verts = mesh.vertices

# Roughness factor from map
roughness_factor = 0.85  # Default matte
if pbr_maps["roughness"]:
    rough_arr = np.array(pbr_maps["roughness"])
    roughness_factor = float(rough_arr.mean() / 255.0)

# Create PBR material
normal_1024 = pbr_maps["normal"].resize((1024, 1024), Image.LANCZOS) if pbr_maps["normal"] else None

material = trimesh.visual.material.PBRMaterial(
    baseColorTexture=diffuse_shifted,
    normalTexture=normal_1024,
    metallicFactor=0.0,
    roughnessFactor=roughness_factor,
)

# Create textured mesh
textured_mesh = trimesh.Trimesh(
    vertices=smooth_verts,
    faces=mesh.faces,
    visual=trimesh.visual.TextureVisuals(uv=uvs, material=material),
)

# Export GLB
stem = f"tier1_{img_path.stem}_{top_material}"
glb_path = RENDER_OUTPUT / f"{stem}.glb"
textured_mesh.export(str(glb_path), file_type="glb")

export_time = time.time() - t0
print(f"  Exported in {export_time:.1f}s")
print(f"  GLB: {glb_path} ({glb_path.stat().st_size / 1024**2:.1f} MB)")

# =============================================================
# Summary
# =============================================================
print(f"\n{'=' * 60}")
print(f" DONE — Tier 1 Texture Pipeline")
print(f"{'=' * 60}")
print(f"  Material: {top_material} ({top_confidence:.0%})")
print(f"  Color: RGB({dominant_color[0]}, {dominant_color[1]}, {dominant_color[2]})")
print(f"  Texture source: {'ambientCG ' + asset_id if pbr_maps else 'procedural'}")
print(f"  Roughness: {roughness_factor:.2f}")
print(f"  Mesh: {len(textured_mesh.vertices):,} verts, {len(textured_mesh.faces):,} faces")
print(f"")
print(f"  Output: {glb_path}")
print(f"  Textures: tier1_diffuse.png, tier1_normal.png, tier1_roughness.png")
print(f"{'=' * 60}")

# Save metadata
meta = {
    "material": top_material,
    "confidence": float(top_confidence),
    "color_rgb": dominant_color.tolist(),
    "texture_source": asset_id,
    "roughness": roughness_factor,
    "rankings": [(n, float(p)) for n, _, p in ranked[:5]],
}
with open(str(TEX_OUTPUT / f"{stem}_meta.json"), "w") as f:
    json.dump(meta, f, indent=2)
print(f"  Metadata: {stem}_meta.json")
