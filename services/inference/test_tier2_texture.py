#!/usr/bin/env python3
"""
Tier 2 Texture Pipeline Test:
  StableMaterials — generate custom PBR maps from text prompt.

Pipeline:
1. Classify material (reuse CLIP from Tier 1 or use cached result)
2. Generate PBR maps (basecolor, normal, roughness, height, metallic) via StableMaterials LCM
3. Color-shift basecolor to match garment's dominant color
4. Apply PBR maps to Hunyuan3D mesh → export GLB

Usage:
    python test_tier2_texture.py [image_path] [mesh_path]
"""
import sys
import time
import json
from pathlib import Path

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
BASE_OUTPUT = SCRIPT_DIR / "test_output"
TEX_OUTPUT = BASE_OUTPUT / "texture" / "tier2"
RENDER_OUTPUT = BASE_OUTPUT / "render"
TEX_OUTPUT.mkdir(parents=True, exist_ok=True)
RENDER_OUTPUT.mkdir(parents=True, exist_ok=True)

img_path = Path(sys.argv[1]) if len(sys.argv) > 1 else SCRIPT_DIR.parent.parent / "cloth.jpg"
mesh_path = Path(sys.argv[2]) if len(sys.argv) > 2 else BASE_OUTPUT / "mesh" / "hunyuan3d_cloth_clean.obj"

assert img_path.exists(), f"Image not found: {img_path}"
assert mesh_path.exists(), f"Mesh not found: {mesh_path}"

import torch
print("=" * 60)
print(" Tier 2: StableMaterials PBR Generation")
print(f" Image: {img_path.name}")
print(f" Mesh: {mesh_path.name}")
print(f" GPU: {torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU'}")
print(f" VRAM: {torch.cuda.get_device_properties(0).total_memory / 1024**3:.1f} GB")
print("=" * 60)

# =============================================================
# Step 1: Determine material and color (from Tier 1 metadata or re-classify)
# =============================================================
print("\n[1] Determining material and color...")

# Try to load cached classification from Tier 1
meta_files = list((BASE_OUTPUT / "texture" / "tier1").glob("tier1_*_meta.json"))
if meta_files:
    with open(str(meta_files[0])) as f:
        meta = json.load(f)
    material = meta["material"]
    dominant_color = np.array(meta["color_rgb"])
    confidence = meta["confidence"]
    print(f"  Loaded from Tier 1: {material} ({confidence:.0%})")
    print(f"  Color: RGB({dominant_color[0]}, {dominant_color[1]}, {dominant_color[2]})")
else:
    # Quick classification fallback
    print("  No Tier 1 cache, using defaults")
    material = "fleece"
    dominant_color = np.array([15, 15, 12])

# Build descriptive prompt for material generation
MATERIAL_PROMPTS = {
    "cotton":    "plain cotton fabric texture, woven, soft, matte finish",
    "denim":     "blue denim fabric texture, twill weave, indigo, cotton",
    "silk":      "smooth silk fabric texture, shiny, luxurious, fine weave",
    "leather":   "genuine leather texture, natural grain, slightly worn",
    "knit_wool": "knitted wool fabric texture, fine gauge knit pattern, soft",
    "fleece":    "fleece sweatshirt fabric texture, soft brushed surface, matte",
    "polyester": "polyester synthetic fabric texture, smooth, slight sheen",
    "linen":     "natural linen fabric texture, loose weave, breathable",
    "velvet":    "velvet fabric texture, soft pile, rich depth",
    "corduroy":  "corduroy fabric texture, vertical ribbed pattern, cotton",
    "canvas":    "heavy canvas fabric texture, tight weave, durable",
    "jersey":    "cotton jersey fabric texture, knit, stretchy, t-shirt material",
    "chiffon":   "sheer chiffon fabric texture, lightweight, delicate",
    "tweed":     "tweed wool fabric texture, multicolor flecked, herringbone",
}

prompt = MATERIAL_PROMPTS.get(material, f"{material} fabric texture, soft, matte")
print(f"  Prompt: \"{prompt}\"")

# =============================================================
# Step 2: Generate PBR maps with StableMaterials (LCM mode)
# =============================================================
print("\n[2] Loading StableMaterials (LCM mode)...")
t0 = time.time()

from diffusers import DiffusionPipeline, LCMScheduler, UNet2DConditionModel

# Load LCM UNet for fast generation (4 steps instead of 50)
print("  Loading LCM UNet...")
unet = UNet2DConditionModel.from_pretrained(
    "gvecchio/StableMaterials",
    subfolder="unet_lcm",
    torch_dtype=torch.float16,
)

print("  Loading StableMaterials pipeline...")
pipe = DiffusionPipeline.from_pretrained(
    "gvecchio/StableMaterials",
    trust_remote_code=True,
    unet=unet,
    torch_dtype=torch.float16,
)

pipe.scheduler = LCMScheduler.from_config(pipe.scheduler.config)

# Memory optimization
pipe.enable_attention_slicing()
pipe = pipe.to("cuda")

load_time = time.time() - t0
print(f"  Loaded in {load_time:.1f}s")
print(f"  VRAM used: {torch.cuda.memory_allocated() / 1024**3:.2f} GB")

# Generate PBR maps
print(f"\n  Generating PBR maps (LCM, 4 steps)...")
t_gen = time.time()

with torch.no_grad():
    result = pipe(
        prompt=prompt,
        guidance_scale=10.0,
        tileable=True,
        num_images_per_prompt=1,
        num_inference_steps=4,  # LCM: fast generation
    )

material_maps = result.images[0]
gen_time = time.time() - t_gen
print(f"  Generated in {gen_time:.1f}s")
print(f"  VRAM peak: {torch.cuda.max_memory_allocated() / 1024**3:.2f} GB")

# Extract individual PBR maps
basecolor = material_maps.basecolor
normal = material_maps.normal
roughness = material_maps.roughness
height = material_maps.height
metallic = material_maps.metallic

print(f"  Basecolor: {basecolor.size}")
print(f"  Normal: {normal.size}")
print(f"  Roughness: {roughness.size}")
print(f"  Height: {height.size}")
print(f"  Metallic: {metallic.size}")

# Free GPU
del pipe, unet
torch.cuda.empty_cache()
print(f"  Freed GPU memory")

# =============================================================
# Step 3: Color-shift basecolor to match garment
# =============================================================
print("\n[3] Color-shifting basecolor...")
t0 = time.time()

import cv2

def color_shift_texture(texture: Image.Image, target_rgb: np.ndarray) -> Image.Image:
    """Shift PBR basecolor to match target color preserving detail."""
    tex_np = np.array(texture).astype(np.float32)

    target_hsv = cv2.cvtColor(
        np.array([[target_rgb]], dtype=np.uint8), cv2.COLOR_RGB2HSV
    )[0, 0].astype(np.float32)

    tex_bgr = cv2.cvtColor(tex_np.astype(np.uint8), cv2.COLOR_RGB2BGR)
    tex_hsv = cv2.cvtColor(tex_bgr, cv2.COLOR_BGR2HSV).astype(np.float32)

    src_s_mean = tex_hsv[:, :, 1].mean()
    src_v_mean = tex_hsv[:, :, 2].mean()

    tex_hsv[:, :, 0] = target_hsv[0]
    tex_hsv[:, :, 1] = np.clip(tex_hsv[:, :, 1] - src_s_mean + target_hsv[1], 0, 255)

    if src_v_mean > 0:
        v_scale = target_hsv[2] / src_v_mean
        tex_hsv[:, :, 2] = np.clip(tex_hsv[:, :, 2] * v_scale, 0, 255)
    else:
        tex_hsv[:, :, 2] = target_hsv[2]

    result_bgr = cv2.cvtColor(tex_hsv.astype(np.uint8), cv2.COLOR_HSV2BGR)
    result_rgb = cv2.cvtColor(result_bgr, cv2.COLOR_BGR2RGB)
    return Image.fromarray(result_rgb)


diffuse_shifted = color_shift_texture(basecolor, dominant_color)
diffuse_1024 = diffuse_shifted.resize((1024, 1024), Image.LANCZOS)
normal_1024 = normal.resize((1024, 1024), Image.LANCZOS)
roughness_1024 = roughness.resize((1024, 1024), Image.LANCZOS)

# Save all maps
diffuse_1024.save(str(TEX_OUTPUT / "tier2_basecolor.png"))
basecolor.save(str(TEX_OUTPUT / "tier2_basecolor_original.png"))
normal_1024.save(str(TEX_OUTPUT / "tier2_normal.png"))
roughness_1024.save(str(TEX_OUTPUT / "tier2_roughness.png"))
height.resize((1024, 1024), Image.LANCZOS).save(str(TEX_OUTPUT / "tier2_height.png"))
metallic.resize((1024, 1024), Image.LANCZOS).save(str(TEX_OUTPUT / "tier2_metallic.png"))

print(f"  Color-shifted in {time.time() - t0:.1f}s")
print(f"  Saved all PBR maps (1024x1024)")

# =============================================================
# Step 4: Apply to mesh and export GLB
# =============================================================
print("\n[4] Applying to mesh...")
t0 = time.time()

import trimesh
import xatlas as xa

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
mesh = trimesh.Trimesh(vertices=mesh.vertices[vmapping], faces=indices, process=False)
uv_min = uvs.min(axis=0)
uv_max = uvs.max(axis=0)
uv_range = uv_max - uv_min
uv_range[uv_range == 0] = 1.0
uvs = (uvs - uv_min) / uv_range
print(f"  UV unwrapped: {len(uvs)} coords")

# Smooth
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

# Roughness factor from generated map
rough_arr = np.array(roughness.convert("L"))
roughness_factor = float(rough_arr.mean() / 255.0)

# PBR Material
pbr_material = trimesh.visual.material.PBRMaterial(
    baseColorTexture=diffuse_1024,
    normalTexture=normal_1024,
    metallicFactor=0.0,  # Fabric is never metallic
    roughnessFactor=roughness_factor,
)

textured_mesh = trimesh.Trimesh(
    vertices=smooth_verts,
    faces=mesh.faces,
    visual=trimesh.visual.TextureVisuals(uv=uvs, material=pbr_material),
)

# Export
stem = f"tier2_{img_path.stem}_{material}"
glb_path = RENDER_OUTPUT / f"{stem}.glb"
textured_mesh.export(str(glb_path), file_type="glb")

print(f"  Exported in {time.time() - t0:.1f}s")
print(f"  GLB: {glb_path} ({glb_path.stat().st_size / 1024**2:.1f} MB)")

# =============================================================
# Summary
# =============================================================
print(f"\n{'=' * 60}")
print(f" DONE — Tier 2 StableMaterials Pipeline")
print(f"{'=' * 60}")
print(f"  Material: {material}")
print(f"  Prompt: \"{prompt}\"")
print(f"  Color: RGB({dominant_color[0]}, {dominant_color[1]}, {dominant_color[2]})")
print(f"  PBR maps: basecolor, normal, roughness, height, metallic")
print(f"  Roughness: {roughness_factor:.2f}")
print(f"  Model load: {load_time:.1f}s")
print(f"  Generation: {gen_time:.1f}s (LCM 4 steps)")
print(f"  VRAM peak: {torch.cuda.max_memory_allocated() / 1024**3:.2f} GB")
print(f"  Mesh: {len(textured_mesh.vertices):,} verts, {len(textured_mesh.faces):,} faces")
print(f"")
print(f"  Output: {glb_path}")
print(f"  Maps: tier2_basecolor.png, tier2_normal.png, tier2_roughness.png")
print(f"         tier2_height.png, tier2_metallic.png")
print(f"{'=' * 60}")
