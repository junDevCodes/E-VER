#!/usr/bin/env python3
"""
Standalone Design2Cloth module test.

Tests each step of the D2C pipeline independently:
  1. Load checkpoint
  2. Init model (Design2Cloth_Model)
  3. Preprocess sample mask
  4. Encode to latent space
  5. Define UDF function
  6. Extract mesh via meshudf
  7. Smooth + export OBJ

Usage (from services/inference/, inside venv):
    python test_d2c_standalone.py
"""

import sys
import time
from pathlib import Path

# Add vendor repo to path
SCRIPT_DIR = Path(__file__).resolve().parent
D2C_DIR = SCRIPT_DIR / "vendor" / "design2cloth"
sys.path.insert(0, str(D2C_DIR))

import numpy as np
import torch

print("=" * 60)
print(" Design2Cloth Standalone Module Test")
print("=" * 60)

# --- Step 0: Environment ---
print(f"\n[0] Environment")
print(f"  PyTorch: {torch.__version__}")
print(f"  CUDA available: {torch.cuda.is_available()}")
if torch.cuda.is_available():
    print(f"  GPU: {torch.cuda.get_device_name(0)}")
    print(f"  VRAM: {torch.cuda.get_device_properties(0).total_memory / 1024**3:.1f} GB")

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
print(f"  Using: {device}")

# --- Step 1: Load checkpoint ---
print(f"\n[1] Loading checkpoint...")
CKPT_PATH = SCRIPT_DIR / "models" / "design2cloth" / "D2C_ckpt.pt"
assert CKPT_PATH.exists(), f"Checkpoint not found: {CKPT_PATH}"

t0 = time.time()
ckpt = torch.load(str(CKPT_PATH), map_location=device, weights_only=False)
print(f"  Loaded in {time.time() - t0:.2f}s")
print(f"  Keys: {list(ckpt.keys())}")

# --- Step 2: Patch StyleGAN2 ops (no nvcc) ---
print(f"\n[2] Patching StyleGAN2 ops...")
import shutil
import importlib

has_nvcc = shutil.which("nvcc") is not None
print(f"  nvcc available: {has_nvcc}")

for mod_name in [
    "torch_utils.ops.bias_act",
    "torch_utils.ops.upfirdn2d",
    "torch_utils.ops.filtered_lrelu",
]:
    try:
        mod = importlib.import_module(mod_name)
        if not has_nvcc:
            mod._init = lambda: False
            print(f"  Patched {mod_name} → fallback (no nvcc)")
        else:
            print(f"  {mod_name} → native CUDA")
    except (ImportError, AttributeError) as e:
        print(f"  {mod_name} → skip ({e})")

# --- Step 3: Init model ---
print(f"\n[3] Initializing Design2Cloth_Model...")
t0 = time.time()
try:
    from models.D2C_Model import Design2Cloth_Model

    model = Design2Cloth_Model(ckpt, latent_size=64)
    model.to(device)
    model.eval()
    print(f"  Model loaded in {time.time() - t0:.2f}s")
    print(f"  Model type: {type(model).__name__}")
except Exception as e:
    print(f"  FAILED: {e}")
    import traceback
    traceback.print_exc()
    sys.exit(1)

# --- Step 4: Preprocess sample mask ---
print(f"\n[4] Preprocessing sample mask...")
import cv2
from torchvision import transforms

# Use the bundled sample data
MASK_PATH = D2C_DIR / "sample_data" / "dress.png"
SHAPE_PATH = D2C_DIR / "sample_data" / "dress_shape.npy"

assert MASK_PATH.exists(), f"Sample mask not found: {MASK_PATH}"
assert SHAPE_PATH.exists(), f"Sample shape not found: {SHAPE_PATH}"

mask_img = cv2.imread(str(MASK_PATH)) / 255.0
print(f"  Mask shape: {mask_img.shape}, dtype: {mask_img.dtype}")

masks_A = torch.tensor(mask_img, dtype=torch.float32).permute(2, 0, 1).unsqueeze(0)
print(f"  Tensor shape: {masks_A.shape}")

mask_preprocess = transforms.Compose([
    transforms.Resize(224, antialias=True),
    transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
])
masks_C = mask_preprocess(masks_A)
print(f"  Preprocessed shape: {masks_C.shape}")

shape_C = torch.tensor(np.load(str(SHAPE_PATH)))
print(f"  Shape vector: {shape_C.shape} → {shape_C}")

# --- Step 5: Encode to latent space ---
print(f"\n[5] Encoding to latent space...")
t0 = time.time()
with torch.no_grad():
    latent_codes = model(masks_C.to(device), shape_C.to(device))
print(f"  Latent codes shape: {latent_codes.shape}")
print(f"  Encoding took {time.time() - t0:.2f}s")

# --- Step 6: Define UDF function ---
print(f"\n[6] Defining UDF function...")
udf_max_dist = 0.05

def udf_func(c):
    coords_encoded = model.coords_encoder.encode(c.unsqueeze(0))
    ray_dirs = torch.zeros((c.size(0), c.size(1), 3), device=c.device)
    ray_dirs[..., -1] = -1
    sampled_features = model.G.sample_mixed(
        c.unsqueeze(0),
        ray_dirs,
        latent_codes,
        truncation_psi=1,
        noise_mode="const",
    )
    p = model.decoder(coords_encoded, sampled_features)
    p = torch.sigmoid(p)
    p = (1 - p) * udf_max_dist
    return p

print(f"  UDF function defined (max_dist={udf_max_dist})")

# --- Step 7: Extract mesh via meshudf ---
print(f"\n[7] Extracting mesh via meshudf...")

# Patch trimesh compat (trimesh 4.x removed some methods)
import trimesh

if not hasattr(trimesh.Trimesh, "remove_duplicate_faces"):
    def _rdf(self):
        if len(self.faces) == 0:
            return
        sf = np.sort(self.faces, axis=1)
        _, ui = np.unique(sf, axis=0, return_index=True)
        if len(ui) < len(self.faces):
            m = np.zeros(len(self.faces), dtype=bool)
            m[ui] = True
            self.update_faces(m)
    trimesh.Trimesh.remove_duplicate_faces = _rdf

if not hasattr(trimesh.Trimesh, "remove_degenerate_faces"):
    def _rdgf(self):
        if len(self.faces) == 0:
            return
        f = self.faces
        deg = (f[:, 0] == f[:, 1]) | (f[:, 1] == f[:, 2]) | (f[:, 0] == f[:, 2])
        if deg.any():
            self.update_faces(~deg)
    trimesh.Trimesh.remove_degenerate_faces = _rdgf

from meshudf.meshudf import get_mesh_from_udf

GRID_N = 256  # 512 for higher quality but more VRAM
print(f"  Grid resolution: {GRID_N}")
print(f"  This may take 30-120 seconds...")

t0 = time.time()
try:
    v, t_faces = get_mesh_from_udf(
        udf_func,
        coords_range=(-1, 1),
        max_dist=udf_max_dist,
        N=GRID_N,
        max_batch=2**10,
        differentiable=False,
    )
    elapsed = time.time() - t0
    print(f"  Mesh extracted in {elapsed:.2f}s")
    print(f"  Vertices: {v.shape}")
    print(f"  Faces: {t_faces.shape}")
except Exception as e:
    print(f"  FAILED: {e}")
    import traceback
    traceback.print_exc()
    sys.exit(1)

# --- Step 8: Smooth + export ---
print(f"\n[8] Post-processing + export...")
verts_np = v.detach().cpu().numpy()
faces_np = t_faces.cpu().numpy()

try:
    import open3d as o3d

    o3d_mesh = o3d.geometry.TriangleMesh(
        vertices=o3d.utility.Vector3dVector(verts_np),
        triangles=o3d.utility.Vector3iVector(faces_np),
    )
    o3d_mesh = o3d_mesh.filter_smooth_simple(number_of_iterations=2)
    o3d_mesh.compute_vertex_normals()
    verts_np = np.asarray(o3d_mesh.vertices)
    faces_np = np.asarray(o3d_mesh.triangles)
    print(f"  Open3D smoothing: OK")
except ImportError:
    print(f"  Open3D not available, skipping smoothing")

mesh = trimesh.Trimesh(vertices=verts_np, faces=faces_np)

OUTPUT_DIR = SCRIPT_DIR / "test_output"
OUTPUT_DIR.mkdir(exist_ok=True)
output_path = OUTPUT_DIR / "d2c_test_output.obj"
mesh.export(str(output_path))
print(f"  Exported: {output_path}")
print(f"  Final: {len(mesh.vertices)} verts, {len(mesh.faces)} faces")

# --- Summary ---
print(f"\n{'=' * 60}")
print(f" ALL STEPS PASSED!")
print(f" Output: {output_path}")
print(f"{'=' * 60}")
