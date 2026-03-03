"""
Configuration for garment converter pipeline.
Model paths, GPU settings, and conversion parameters.
"""

from pathlib import Path
import os
import logging

logger = logging.getLogger(__name__)

# Base directory for model weights and caches
MODELS_DIR = Path(os.getenv("VTON_MODELS_DIR", "./models"))
CACHE_DIR = Path(os.getenv("VTON_CACHE_DIR", "./cache"))

# --- Vendor repos (cloned by setup_laptop.sh) ---
VENDOR_DIR = Path(os.getenv("VTON_VENDOR_DIR", "./vendor"))

# Design2Cloth settings
DESIGN2CLOTH_DIR = VENDOR_DIR / "design2cloth"
DESIGN2CLOTH_CHECKPOINT = Path(
    os.getenv(
        "DESIGN2CLOTH_CHECKPOINT",
        str(MODELS_DIR / "design2cloth" / "D2C_ckpt.pt"),
    )
)
DESIGN2CLOTH_AVAILABLE = (
    DESIGN2CLOTH_DIR.exists()
    and DESIGN2CLOTH_CHECKPOINT.exists()
    and (DESIGN2CLOTH_DIR / "models" / "D2C_Model.py").exists()
)

# D2C model parameters
D2C_LATENT_SIZE = 64
D2C_UDF_MAX_DIST = 0.05
D2C_GRID_RESOLUTION = 256  # 512 needs 10GB+ VRAM; 256 is safe for 12GB GPU
D2C_DEFAULT_SHAPE = DESIGN2CLOTH_DIR / "sample_data" / "dress_shape.npy"
REMBG_MODEL = "u2net_cloth_seg"

# TripoSR settings (fallback)
TRIPOSR_MODEL_ID = "stabilityai/TripoSR"

# Fabric Diffusion settings
FABRIC_DIFFUSION_DIR = VENDOR_DIR / "fabric-diffusion"
FABRIC_DIFFUSION_CHECKPOINT = Path(
    os.getenv(
        "FABRIC_DIFFUSION_CHECKPOINT",
        str(MODELS_DIR / "fabric-diffusion" / "model"),
    )
)
# HuggingFace model IDs for Fabric Diffusion (auto-download via diffusers)
FABRIC_DIFFUSION_HF_TEXTURE = "Yuanhao-Harry-Wang/fabric-diffusion-texture"
FABRIC_DIFFUSION_HF_PRINT = "Yuanhao-Harry-Wang/fabric-diffusion-logo"
FABRIC_DIFFUSION_AVAILABLE = FABRIC_DIFFUSION_DIR.exists()

# VRM reference body for auto-rigging
VRM_BODY_MESH_PATH = MODELS_DIR / "reference" / "vrm_body.obj"
VRM_SKELETON_PATH = MODELS_DIR / "reference" / "vrm_skeleton.json"

# --- GPU settings ---
def _detect_device() -> str:
    """Auto-detect best available compute device."""
    env = os.getenv("VTON_DEVICE")
    if env:
        return env
    try:
        import torch
        if torch.cuda.is_available():
            name = torch.cuda.get_device_name(0)
            logger.info("CUDA device detected: %s", name)
            return "cuda"
    except ImportError:
        pass
    return "cpu"


DEVICE = _detect_device()
HALF_PRECISION = os.getenv("VTON_HALF", "1") == "1"

# Auto-rigging parameters
RIGGING_KNN_K = 4  # Number of nearest body vertices for weight interpolation
RIGGING_MAX_DISTANCE = 0.1  # Max distance for weight transfer (meters)

# Conversion parameters
MESH_TARGET_FACES = 10000  # Target polygon count for output mesh
MESH_INPUT_SIZE = 224  # D2C expects ImageNet 224x224 input
TEXTURE_RESOLUTION = 1024  # Output texture resolution

# Export settings
GLB_DRACO_COMPRESSION = True
