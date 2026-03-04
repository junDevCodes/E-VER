#!/usr/bin/env python3
"""
Test: Hunyuan3D mesh + Fabric Diffusion texture.

Pipeline:
1. Load Hunyuan3D shape-only mesh (already generated)
2. Generate UV coordinates (planar projection)
3. Run Fabric Diffusion to create tileable texture from garment photo
4. Bake texture onto mesh via UV mapping
5. Export as textured OBJ (with MTL + texture image)

Usage:
    python test_hunyuan3d_fabric.py [mesh_path] [image_path]
"""
import sys
import time
from pathlib import Path

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent

# Inputs
mesh_path = Path(sys.argv[1]) if len(sys.argv) > 1 else SCRIPT_DIR / "test_output" / "hunyuan3d_cloth.obj"
img_path = Path(sys.argv[2]) if len(sys.argv) > 2 else SCRIPT_DIR.parent.parent / "cloth.jpg"

assert mesh_path.exists(), f"Mesh not found: {mesh_path}"
assert img_path.exists(), f"Image not found: {img_path}"

import torch
print("=" * 60)
print(f" Hunyuan3D + Fabric Diffusion Texture Test")
print(f" Mesh: {mesh_path.name} ({mesh_path.stat().st_size / 1024**2:.1f} MB)")
print(f" Image: {img_path.name}")
print(f" GPU: {torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU'}")
print(f" VRAM: {torch.cuda.get_device_properties(0).total_memory / 1024**3:.1f} GB")
print("=" * 60)

OUTPUT_DIR = SCRIPT_DIR / "test_output"
OUTPUT_DIR.mkdir(exist_ok=True)

# =============================================================
# Step 1: Load mesh
# =============================================================
print("\n[1] Loading Hunyuan3D mesh...")
t0 = time.time()

import trimesh

mesh = trimesh.load(str(mesh_path), process=False)
print(f"  Loaded in {time.time() - t0:.1f}s")
print(f"  Vertices: {len(mesh.vertices):,}")
print(f"  Faces: {len(mesh.faces):,}")
ext = mesh.extents
print(f"  Extents: ({ext[0]:.3f}, {ext[1]:.3f}, {ext[2]:.3f})")

# =============================================================
# Step 2: Decimate mesh for manageable size
# =============================================================
TARGET_FACES = 200000  # keep more detail for smooth look
if len(mesh.faces) > TARGET_FACES:
    print(f"\n[2] Decimating mesh: {len(mesh.faces):,} → {TARGET_FACES:,} faces...")
    t0 = time.time()
    try:
        mesh = mesh.simplify_quadric_decimation(face_count=TARGET_FACES)
    except TypeError:
        ratio = TARGET_FACES / len(mesh.faces)
        mesh = mesh.simplify_quadric_decimation(percent=ratio)
    print(f"  Decimated in {time.time() - t0:.1f}s → {len(mesh.faces):,} faces, {len(mesh.vertices):,} verts")
else:
    print("\n[2] Mesh already small enough, skipping decimation")

# =============================================================
# Step 3: Generate UV coordinates
# =============================================================
print("\n[3] Generating UV coordinates...")
t0 = time.time()

# Try xatlas for proper UV unwrapping, fallback to planar projection
try:
    import xatlas as xa

    vmapping, indices, uvs = xa.parametrize(
        mesh.vertices.astype(np.float32),
        mesh.faces.astype(np.uint32),
    )
    # xatlas may remap vertices
    mesh = trimesh.Trimesh(
        vertices=mesh.vertices[vmapping],
        faces=indices,
    )
    # Normalize UVs to [0, 1]
    uv_min = uvs.min(axis=0)
    uv_max = uvs.max(axis=0)
    uv_range = uv_max - uv_min
    uv_range[uv_range == 0] = 1.0
    uvs = (uvs - uv_min) / uv_range
    print(f"  xatlas UV unwrap in {time.time() - t0:.1f}s")
    print(f"  UV range: [{uvs.min():.3f}, {uvs.max():.3f}]")
    uv_method = "xatlas"
except ImportError:
    print("  xatlas not installed, using planar projection")
    verts = mesh.vertices
    xy = verts[:, :2]  # Front-view projection (XY plane)
    mn = xy.min(axis=0)
    mx = xy.max(axis=0)
    span = mx - mn
    span[span == 0] = 1.0
    uvs = ((xy - mn) / span).astype(np.float32)
    print(f"  Planar UV projection in {time.time() - t0:.1f}s")
    uv_method = "planar"

# =============================================================
# Step 4: Run Fabric Diffusion for texture generation
# =============================================================
print("\n[4] Running Fabric Diffusion texture generation...")
t0 = time.time()

from PIL import Image as PILImage

garment_img = PILImage.open(str(img_path)).convert("RGB")
print(f"  Input image: {garment_img.size}")

# Center-crop to square
w, h = garment_img.size
side = min(w, h)
left = (w - side) // 2
top = (h - side) // 2
garment_crop = garment_img.crop((left, top, left + side, top + side))
garment_crop = garment_crop.resize((512, 512), PILImage.LANCZOS)

# Also try with a fabric patch (cropped center region for better texture)
# Crop center 60% to get fabric detail
margin = int(512 * 0.2)
fabric_patch = garment_crop.crop((margin, margin, 512 - margin, 512 - margin))
fabric_patch = fabric_patch.resize((512, 512), PILImage.LANCZOS)

# Save input crops for reference
garment_crop.save(str(OUTPUT_DIR / "fabric_input_full.png"))
fabric_patch.save(str(OUTPUT_DIR / "fabric_input_patch.png"))
print(f"  Saved input crops")

# Load Fabric Diffusion pipeline
print(f"  Loading InstructPix2Pix pipeline...")
t_load = time.time()

from diffusers import StableDiffusionInstructPix2PixPipeline
import torch.nn as nn

pipe = StableDiffusionInstructPix2PixPipeline.from_pretrained(
    "Yuanhao-Harry-Wang/fabric-diffusion-texture",
    torch_dtype=torch.float16,
    safety_checker=None,
)
pipe = pipe.to("cuda")

# Circular padding for tileable textures
for module in pipe.unet.modules():
    if isinstance(module, nn.Conv2d):
        module.padding_mode = "circular"
for module in pipe.vae.modules():
    if isinstance(module, nn.Conv2d):
        module.padding_mode = "circular"

# Memory optimization
pipe.enable_attention_slicing()

print(f"  Pipeline loaded in {time.time() - t_load:.1f}s")
print(f"  VRAM used: {torch.cuda.memory_allocated() / 1024**3:.2f} GB")

# Generate tileable texture from fabric patch
print(f"  Generating tileable texture...")
t_gen = time.time()

with torch.no_grad():
    # Use fabric patch (center crop) for better texture detail
    result = pipe(
        "",
        image=fabric_patch,
        num_inference_steps=20,
        image_guidance_scale=1.5,
        guidance_scale=7.0,
    )

texture_img = result.images[0]
texture_1024 = texture_img.resize((1024, 1024), PILImage.LANCZOS)

gen_time = time.time() - t_gen
print(f"  Texture generated in {gen_time:.1f}s")
print(f"  VRAM peak: {torch.cuda.max_memory_allocated() / 1024**3:.2f} GB")

# Save texture
texture_path = OUTPUT_DIR / "fabric_texture.png"
texture_1024.save(str(texture_path))
print(f"  Saved: {texture_path}")

# Also save raw 512x512 output
texture_img.save(str(OUTPUT_DIR / "fabric_texture_raw.png"))

# Free GPU memory
del pipe
torch.cuda.empty_cache()
print(f"  Freed GPU memory")

# =============================================================
# Step 5: Export textured mesh
# =============================================================
print("\n[5] Exporting textured mesh...")
t0 = time.time()

# Create OBJ + MTL with texture
stem = f"hunyuan3d_textured_{img_path.stem}"
obj_path = OUTPUT_DIR / f"{stem}.obj"
mtl_path = OUTPUT_DIR / f"{stem}.mtl"
tex_name = "fabric_texture.png"

# Write MTL file
with open(str(mtl_path), "w") as f:
    f.write(f"# Material for {stem}\n")
    f.write(f"newmtl garment_material\n")
    f.write(f"Ka 0.1 0.1 0.1\n")       # Ambient (low)
    f.write(f"Kd 0.9 0.9 0.9\n")       # Diffuse (high - fabric reflects diffusely)
    f.write(f"Ks 0.02 0.02 0.02\n")    # Specular (almost none - matte fabric)
    f.write(f"Ns 5.0\n")               # Shininess (very low)
    f.write(f"d 1.0\n")                # Opacity
    f.write(f"illum 1\n")              # Diffuse-only illumination (no specular)
    f.write(f"map_Kd {tex_name}\n")    # Diffuse texture map

# Write OBJ file with UVs
verts = mesh.vertices
faces = mesh.faces

with open(str(obj_path), "w") as f:
    f.write(f"# Hunyuan3D mesh with Fabric Diffusion texture\n")
    f.write(f"# Vertices: {len(verts)}, Faces: {len(faces)}\n")
    f.write(f"# UV method: {uv_method}\n")
    f.write(f"mtllib {mtl_path.name}\n\n")

    # Vertices
    for v in verts:
        f.write(f"v {v[0]:.6f} {v[1]:.6f} {v[2]:.6f}\n")

    f.write(f"\n")

    # Texture coordinates
    for uv in uvs:
        f.write(f"vt {uv[0]:.6f} {uv[1]:.6f}\n")

    f.write(f"\n")

    # Vertex normals (compute from mesh)
    mesh_normals = mesh.vertex_normals
    for n in mesh_normals:
        f.write(f"vn {n[0]:.6f} {n[1]:.6f} {n[2]:.6f}\n")

    f.write(f"\nusemtl garment_material\n")

    # Faces (v/vt/vn, 1-indexed)
    for face in faces:
        f.write(f"f {face[0]+1}/{face[0]+1}/{face[0]+1} "
                f"{face[1]+1}/{face[1]+1}/{face[1]+1} "
                f"{face[2]+1}/{face[2]+1}/{face[2]+1}\n")

print(f"  Exported in {time.time() - t0:.1f}s")
print(f"  OBJ: {obj_path} ({obj_path.stat().st_size / 1024**2:.1f} MB)")
print(f"  MTL: {mtl_path}")
print(f"  Texture: {texture_path}")

# =============================================================
# Step 6: Also export GLB with embedded texture
# =============================================================
print("\n[6] Exporting GLB (embedded texture)...")
t0 = time.time()

try:
    # Create material — fabric is matte, no shine
    material = trimesh.visual.material.PBRMaterial(
        baseColorTexture=texture_1024,
        metallicFactor=0.0,
        roughnessFactor=0.95,  # fabric is very matte, no specular shine
    )

    # Create mesh with smooth vertex normals
    textured_mesh = trimesh.Trimesh(
        vertices=verts,
        faces=faces,
        visual=trimesh.visual.TextureVisuals(
            uv=uvs,
            material=material,
        ),
    )

    # Smooth normals via Laplacian smoothing on the mesh surface
    # This helps hide polygon edges in rendering
    try:
        import open3d as o3d
        o3d_mesh = o3d.geometry.TriangleMesh(
            vertices=o3d.utility.Vector3dVector(textured_mesh.vertices),
            triangles=o3d.utility.Vector3iVector(textured_mesh.faces),
        )
        o3d_mesh.compute_vertex_normals()
        # Apply light Laplacian smoothing to vertex positions
        o3d_mesh = o3d_mesh.filter_smooth_laplacian(
            number_of_iterations=3, lambda_filter=0.5
        )
        o3d_mesh.compute_vertex_normals()
        smoothed_verts = np.asarray(o3d_mesh.vertices, dtype=np.float32)
        textured_mesh = trimesh.Trimesh(
            vertices=smoothed_verts,
            faces=faces,
            visual=trimesh.visual.TextureVisuals(
                uv=uvs,
                material=material,
            ),
        )
        print(f"  Applied Laplacian smoothing (3 iterations)")
    except ImportError:
        print(f"  open3d not available, skipping smoothing")

    glb_path = OUTPUT_DIR / f"{stem}.glb"
    textured_mesh.export(str(glb_path), file_type="glb")
    print(f"  GLB: {glb_path} ({glb_path.stat().st_size / 1024**2:.1f} MB)")
except Exception as e:
    print(f"  GLB export failed: {e}")
    glb_path = None

# =============================================================
# Summary
# =============================================================
total_time = gen_time  # Main cost is texture generation
print(f"\n{'=' * 60}")
print(f" DONE!")
print(f" Input: {img_path.name} → Hunyuan3D mesh + Fabric Diffusion texture")
print(f" Vertices: {len(verts):,}")
print(f" Faces: {len(faces):,}")
print(f" UV method: {uv_method}")
print(f" Texture size: 1024x1024")
print(f" Texture gen time: {gen_time:.1f}s")
print(f"")
print(f" Output files:")
print(f"   {obj_path}")
print(f"   {mtl_path}")
print(f"   {texture_path}")
if glb_path:
    print(f"   {glb_path}")
print(f"{'=' * 60}")
