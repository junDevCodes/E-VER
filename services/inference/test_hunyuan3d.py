#!/usr/bin/env python3
"""
Test Hunyuan3D-2mini-Turbo: single garment image → 3D mesh.
Requires ~5GB VRAM (shape only, no texture).

Usage:
    python test_hunyuan3d.py [image_path]
"""
import sys
import time
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
img_path = Path(sys.argv[1]) if len(sys.argv) > 1 else SCRIPT_DIR.parent.parent / "cloth.jpg"
assert img_path.exists(), f"Image not found: {img_path}"

import torch
print("=" * 60)
print(f" Hunyuan3D-2mini-Turbo Test")
print(f" Image: {img_path.name}")
print(f" GPU: {torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU'}")
print(f" VRAM: {torch.cuda.get_device_properties(0).total_memory / 1024**3:.1f} GB")
print("=" * 60)

# 1. Load pipeline
print("\n[1] Loading Hunyuan3D-2mini pipeline...")
t0 = time.time()

from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline

pipeline = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
    "tencent/Hunyuan3D-2mini",
    subfolder="hunyuan3d-dit-v2-mini-turbo",
    use_safetensors=True,
    torch_dtype=torch.float16,
    device="cuda",
)

print(f"  Model loaded in {time.time() - t0:.1f}s")
print(f"  VRAM used: {torch.cuda.memory_allocated() / 1024**3:.2f} GB")

# 2. Run inference
print(f"\n[2] Running inference on {img_path.name}...")
t0 = time.time()

mesh = pipeline(
    image=str(img_path),
    num_inference_steps=5,  # turbo uses fewer steps
    guidance_scale=5.5,
    octree_resolution=256,
)[0]

elapsed = time.time() - t0
print(f"  Inference completed in {elapsed:.1f}s")
print(f"  VRAM peak: {torch.cuda.max_memory_allocated() / 1024**3:.2f} GB")

# 3. Export
OUTPUT_DIR = SCRIPT_DIR / "test_output" / "mesh"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
out_path = OUTPUT_DIR / f"hunyuan3d_{img_path.stem}.obj"

mesh.export(str(out_path))
print(f"\n[3] Exported: {out_path}")

# 4. Analyze mesh
import trimesh
loaded = trimesh.load(str(out_path))
ext = loaded.extents
print(f"  Vertices: {len(loaded.vertices)}")
print(f"  Faces: {len(loaded.faces)}")
print(f"  Extents: ({ext[0]:.3f}, {ext[1]:.3f}, {ext[2]:.3f})")
print(f"  W/H: {ext[0]/ext[1]:.3f}" if ext[1] > 0 else "")

print(f"\n{'=' * 60}")
print(f" DONE! Output: {out_path}")
print(f" Total time: {elapsed:.1f}s")
print(f"{'=' * 60}")
