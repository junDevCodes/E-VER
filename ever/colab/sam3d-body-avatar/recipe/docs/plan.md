# SAM 3D Body → Rigged GLB Avatar

## Goal
Create a Colab notebook that takes a single full-body photo and outputs a rigged GLB avatar
using Meta's SAM 3D Body model + MHR (Momentum Human Rig).

## Scope
- Single image input (not video/SAM-Body4D)
- Shape parameter extraction via SAM 3D Body (DINOv3 variant)
- T-pose avatar generation via MHR
- Rigged GLB export with skeleton + skinning weights via Blender headless
- Target: Colab with A100 or RTX 6000 Pro Blackwell 96GB

## Approach
1. **Phase A-C**: Environment setup (GPU check, HF auth, dependency install)
2. **Phase D-E**: Clone SAM 3D Body + install Detectron2/MoGe + MHR assets
3. **Phase F-G**: Load model, upload image, run inference
4. **Phase H**: Extract shape_params → MHR T-pose generation
5. **Phase I-J**: Blender headless FBX→GLB pipeline + download

## Key Decisions
- Use Colab 2026.01 runtime (torch 2.9.0+cu126, Python 3.12)
- DO NOT pin torch/numpy/scipy/pillow (use Colab defaults)
- Pin networkx==3.2.1 (SAM 3D Body hard requirement)
- Use Blender headless for rigged GLB (most reliable for skeleton preservation)
- Fallback: static mesh via trimesh if Blender fails
