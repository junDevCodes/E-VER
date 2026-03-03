#!/usr/bin/env bash
# ==============================================================================
# AR-VTON Backend Setup — RTX 4050 Laptop (WSL2 Ubuntu)
#
# Run this inside WSL2 (Ubuntu 22.04+):
#   chmod +x setup_laptop.sh
#   ./setup_laptop.sh
#
# Prerequisites (Windows host):
#   - NVIDIA GPU driver 525+ installed on Windows
#   - WSL2 with Ubuntu 22.04 (wsl --install -d Ubuntu-22.04)
#   - CUDA is auto-exposed to WSL2 via the Windows driver
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "=========================================="
echo " AR-VTON Backend Setup (RTX 4050 Laptop)"
echo "=========================================="
echo ""

# --- 0. Check WSL2 + NVIDIA ---
echo "[0/7] Checking environment..."

if ! grep -qi microsoft /proc/version 2>/dev/null; then
    echo "WARNING: Not running in WSL2. This script is designed for WSL2 Ubuntu."
    echo "Continue anyway? (y/N)"
    read -r yn
    [[ "$yn" =~ ^[Yy] ]] || exit 1
fi

if command -v nvidia-smi &>/dev/null; then
    echo "  GPU detected:"
    nvidia-smi --query-gpu=name,memory.total --format=csv,noheader
else
    echo "  WARNING: nvidia-smi not found. CUDA may not be available."
    echo "  Make sure NVIDIA driver 525+ is installed on the Windows host."
fi

# --- 1. Install uv (fast Python installer) ---
echo ""
echo "[1/7] Installing uv..."

if ! command -v uv &>/dev/null; then
    curl -LsSf https://astral.sh/uv/install.sh | sh
    export PATH="$HOME/.local/bin:$PATH"
    echo "  uv installed: $(uv --version)"
else
    echo "  uv already installed: $(uv --version)"
fi

# --- 2. Create Python 3.10 venv ---
echo ""
echo "[2/7] Creating Python 3.10 virtual environment..."

VENV_DIR="$SCRIPT_DIR/.venv"

if [ ! -d "$VENV_DIR" ]; then
    uv venv --python 3.10 "$VENV_DIR"
    echo "  Created venv at $VENV_DIR"
else
    echo "  Venv already exists at $VENV_DIR"
fi

# Activate venv
source "$VENV_DIR/bin/activate"
echo "  Python: $(python --version)"

# --- 3. Install PyTorch + CUDA 11.8 ---
echo ""
echo "[3/7] Installing PyTorch 2.x + CUDA 11.8..."

uv pip install torch torchvision --index-url https://download.pytorch.org/whl/cu118

python -c "import torch; print(f'  PyTorch {torch.__version__}, CUDA available: {torch.cuda.is_available()}')"

# --- 4. Install requirements.txt ---
echo ""
echo "[4/7] Installing Python dependencies..."

uv pip install -r "$SCRIPT_DIR/requirements.txt"

# Additional deps for Design2Cloth
uv pip install scikit-image pymeshlab rembg open3d einops Cython

echo "  Dependencies installed."

# --- 5. Clone Design2Cloth + download checkpoint ---
echo ""
echo "[5/7] Setting up Design2Cloth..."

VENDOR_DIR="$SCRIPT_DIR/vendor"
mkdir -p "$VENDOR_DIR"

D2C_DIR="$VENDOR_DIR/design2cloth"
if [ ! -d "$D2C_DIR" ]; then
    echo "  Cloning Design2Cloth (official repo)..."
    git clone https://github.com/jiali-zheng/Design2Cloth.git "$D2C_DIR"
    echo "  Design2Cloth cloned."
else
    echo "  Design2Cloth already cloned."
fi

# Auto-download checkpoint from Dropbox
MODELS_DIR="$SCRIPT_DIR/models"
D2C_CKPT_DIR="$MODELS_DIR/design2cloth"
mkdir -p "$D2C_CKPT_DIR"

D2C_CKPT="$D2C_CKPT_DIR/D2C_ckpt.pt"
if [ ! -f "$D2C_CKPT" ]; then
    echo "  Downloading Design2Cloth checkpoint (~200MB)..."
    curl -L -o "$D2C_CKPT" \
        "https://www.dropbox.com/scl/fi/gkl438vim579p0j21jif8/D2C_ckpt.pt?rlkey=9pvzm8tqdg2juu0et2z11yhhe&st=y74tu0yv&dl=1"
    echo "  Checkpoint downloaded: $D2C_CKPT"
else
    echo "  Checkpoint already exists: $D2C_CKPT"
fi

# Build MeshUDF Cython extension (required for mesh extraction)
MESHUDF_DIR="$D2C_DIR/meshudf"
MESHUDF_SO=$(find "$MESHUDF_DIR" -name "_marching_cubes_lewiner_cy*.so" 2>/dev/null | head -1)
if [ -z "$MESHUDF_SO" ]; then
    echo "  Building MeshUDF Cython extension..."
    (cd "$MESHUDF_DIR" && python setup.py build_ext --inplace)
    echo "  MeshUDF Cython extension built."
else
    echo "  MeshUDF Cython extension already built."
fi

# --- 6. Clone Fabric Diffusion + pre-download HuggingFace models ---
echo ""
echo "[6/7] Setting up Fabric Diffusion..."

FD_DIR="$VENDOR_DIR/fabric-diffusion"
if [ ! -d "$FD_DIR" ]; then
    echo "  Cloning Fabric Diffusion (official repo)..."
    git clone https://github.com/humansensinglab/fabric-diffusion.git "$FD_DIR"
    echo "  Fabric Diffusion cloned."
else
    echo "  Fabric Diffusion already cloned."
fi

# Pre-download HuggingFace model so first inference isn't slow
echo "  Pre-downloading Fabric Diffusion texture model from HuggingFace..."
python -c "
from huggingface_hub import snapshot_download
print('  Downloading Yuanhao-Harry-Wang/fabric-diffusion-texture...')
snapshot_download('Yuanhao-Harry-Wang/fabric-diffusion-texture')
print('  Model cached.')
" 2>/dev/null || echo "  WARNING: HuggingFace pre-download failed. Model will download on first run."

# --- 7. VRM Reference Body ---
echo ""
echo "[7/7] Setting up VRM reference body..."

REF_DIR="$MODELS_DIR/reference"
mkdir -p "$REF_DIR"

if [ ! -f "$REF_DIR/vrm_body.obj" ]; then
    echo "  NOTE: VRM reference body not found."
    echo "  Download a VRM model and extract the body mesh to: $REF_DIR/vrm_body.obj"
    echo "  Recommended: VRoid Hub free models (CC0/CC-BY)"
else
    echo "  VRM reference body found."
fi

# --- Final: Firewall + Run ---
echo ""
echo "=========================================="
echo " Setup Complete!"
echo "=========================================="
echo ""

# Check for missing assets
MISSING=0
if [ ! -f "$D2C_CKPT" ]; then
    echo "MISSING: Design2Cloth checkpoint: $D2C_CKPT"
    MISSING=1
fi
if [ ! -f "$REF_DIR/vrm_body.obj" ]; then
    echo "MISSING: VRM reference body: $REF_DIR/vrm_body.obj"
    MISSING=1
fi
if [ "$MISSING" -eq 0 ]; then
    echo "All models downloaded!"
fi

echo ""
echo "To open firewall port 8000 (run in Windows PowerShell as Admin):"
echo '  New-NetFirewallRule -DisplayName "AR-VTON Backend" -Direction Inbound -LocalPort 8000 -Protocol TCP -Action Allow'
echo ""
echo "To start the server:"
echo "  cd $SCRIPT_DIR"
echo "  source .venv/bin/activate"
echo "  uvicorn main:app --host 0.0.0.0 --port 8000"
echo ""
echo "Then on the frontend PC, create apps/web/.env.local:"
echo '  VITE_BACKEND_URL=http://<this-machine-ip>:8000'
echo ""

# Show local IP for convenience
echo "This machine's IP addresses:"
hostname -I 2>/dev/null || ip addr show | grep "inet " | awk '{print "  " $2}'
