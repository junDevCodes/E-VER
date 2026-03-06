#!/usr/bin/env bash
# ==============================================================================
# T-pose Full Pipeline: image.jpg -> preprocessed -> 3D mesh -> texture -> rig
# Run in WSL2: bash run_tpose_pipeline.sh [image_path]
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Input image (default: project root image.jpg)
INPUT_IMAGE="${1:-$SCRIPT_DIR/../../image.jpg}"
INPUT_IMAGE="$(realpath "$INPUT_IMAGE")"
STEM="$(basename "$INPUT_IMAGE" | sed 's/\.[^.]*$//')"

echo "============================================================"
echo " T-pose Full Pipeline"
echo " Input: $INPUT_IMAGE"
echo " Stem:  $STEM"
echo "============================================================"

# --- 0. Setup venv ---
VENV_DIR="$SCRIPT_DIR/.venv"
if [ ! -d "$VENV_DIR" ]; then
    echo ""
    echo "[0/6] Creating Python 3.10 venv..."
    uv venv --python 3.10 "$VENV_DIR"
fi

source "$VENV_DIR/bin/activate"
echo "[0/6] Python: $(python --version) from $(which python)"

# Check if torch is installed
if ! python -c "import torch" 2>/dev/null; then
    echo "  Installing PyTorch + CUDA 11.8..."
    uv pip install torch torchvision --index-url https://download.pytorch.org/whl/cu118
fi

# Check key deps
if ! python -c "import trimesh" 2>/dev/null; then
    echo "  Installing dependencies..."
    uv pip install -r "$SCRIPT_DIR/requirements.txt"
    uv pip install xatlas rembg open3d scikit-image
fi

# Check hy3dgen
if ! python -c "from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline" 2>/dev/null; then
    echo "  Installing Hunyuan3D-2 (hy3dgen)..."
    uv pip install git+https://github.com/Tencent/Hunyuan3D-2.git
fi

python -c "import torch; print(f'  torch={torch.__version__}, cuda={torch.cuda.is_available()}, gpu={torch.cuda.get_device_name(0) if torch.cuda.is_available() else \"N/A\"}')"

# --- Output dirs ---
PREPROCESS_DIR="$SCRIPT_DIR/test_output/preprocess"
MESH_DIR="$SCRIPT_DIR/test_output/mesh"
RENDER_DIR="$SCRIPT_DIR/test_output/render"
mkdir -p "$PREPROCESS_DIR" "$MESH_DIR" "$RENDER_DIR"

CLEAN_IMAGE="$PREPROCESS_DIR/${STEM}_clean.png"
MESH_OBJ="$MESH_DIR/hunyuan3d_${STEM}_clean.obj"
COMPOSITE_GLB="$RENDER_DIR/composite_${STEM}.glb"
RIGGED_GLB="$RENDER_DIR/rigged_tpose_${STEM}.glb"

# --- 1. Preprocess (remove BG + inpaint logo) ---
echo ""
if [ -f "$CLEAN_IMAGE" ]; then
    echo "[1/6] Preprocessed image already exists: $CLEAN_IMAGE (skip)"
else
    echo "[1/6] Preprocessing garment image..."
    python "$SCRIPT_DIR/preprocess_garment.py" "$INPUT_IMAGE" "$CLEAN_IMAGE"
fi

# --- 2. Hunyuan3D mesh generation ---
echo ""
if [ -f "$MESH_OBJ" ]; then
    echo "[2/6] Mesh already exists: $MESH_OBJ (skip)"
else
    echo "[2/6] Generating 3D mesh with Hunyuan3D-2mini-Turbo..."
    python "$SCRIPT_DIR/test_hunyuan3d.py" "$CLEAN_IMAGE"
fi

# Verify mesh exists (test_hunyuan3d.py outputs to test_output/mesh/hunyuan3d_<stem>.obj)
ACTUAL_MESH="$MESH_DIR/hunyuan3d_${STEM}_clean.obj"
if [ ! -f "$ACTUAL_MESH" ]; then
    # Try without _clean suffix
    ACTUAL_MESH="$MESH_DIR/hunyuan3d_${STEM}.obj"
fi
if [ ! -f "$ACTUAL_MESH" ]; then
    echo "ERROR: Mesh not found at $MESH_DIR/hunyuan3d_${STEM}*.obj"
    ls "$MESH_DIR/" 2>/dev/null
    exit 1
fi
echo "  Mesh: $ACTUAL_MESH"

# --- 3. Composite texture ---
echo ""
if [ -f "$COMPOSITE_GLB" ]; then
    echo "[3/6] Composite GLB already exists: $COMPOSITE_GLB (skip)"
else
    echo "[3/6] Applying composite texture..."
    # composite_texture needs the original image (for logo) and the mesh
    python "$SCRIPT_DIR/test_composite_texture.py" "$INPUT_IMAGE" "$ACTUAL_MESH"
fi

# Find the actual composite GLB output
ACTUAL_COMPOSITE="$RENDER_DIR/composite_${STEM}.glb"
if [ ! -f "$ACTUAL_COMPOSITE" ]; then
    # test_composite_texture.py uses img_path.stem for naming
    ACTUAL_COMPOSITE=$(ls "$RENDER_DIR"/composite_*.glb 2>/dev/null | tail -1)
fi
if [ -z "$ACTUAL_COMPOSITE" ] || [ ! -f "$ACTUAL_COMPOSITE" ]; then
    echo "ERROR: Composite GLB not found"
    ls "$RENDER_DIR/" 2>/dev/null
    exit 1
fi
echo "  Composite GLB: $ACTUAL_COMPOSITE"

# --- 4. Analyze mesh (for bone placement debug info) ---
echo ""
echo "[4/6] Analyzing mesh for bone placement..."
python "$SCRIPT_DIR/analyze_mesh.py" "$ACTUAL_MESH" 2>/dev/null || echo "  (analyze_mesh.py skipped or failed — not critical)"

# --- 5. Blender T-pose rigging ---
echo ""
if [ -f "$RIGGED_GLB" ]; then
    echo "[5/6] Rigged GLB already exists: $RIGGED_GLB (skip)"
else
    echo "[5/6] Rigging with Blender (T-pose skeleton)..."
    blender --background --python "$SCRIPT_DIR/blender_rig_tpose.py" -- "$ACTUAL_COMPOSITE" "$RIGGED_GLB"
fi

# --- 6. Summary ---
echo ""
echo "============================================================"
echo " Pipeline Complete!"
echo "============================================================"
echo ""
echo " Input image:      $INPUT_IMAGE"
echo " Preprocessed:     $CLEAN_IMAGE"
echo " 3D mesh:          $ACTUAL_MESH"
echo " Composite GLB:    $ACTUAL_COMPOSITE"
echo " Rigged GLB:       $RIGGED_GLB"
echo ""

if [ -f "$RIGGED_GLB" ]; then
    SIZE=$(du -sh "$RIGGED_GLB" | cut -f1)
    echo " Rigged GLB size: $SIZE"
    echo ""
    echo " To view in browser:"
    echo "   1. Copy to frontend: cp '$RIGGED_GLB' '$SCRIPT_DIR/../../apps/web/public/garment.glb'"
    echo "   2. Or serve: cd '$RENDER_DIR' && python -m http.server 8888"
    echo "   3. Open test_bone_viewer.html or use the frontend"
fi
