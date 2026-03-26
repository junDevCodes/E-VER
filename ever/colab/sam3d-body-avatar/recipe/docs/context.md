# Context: SAM 3D Body Avatar Pipeline

## Architecture
```
Input Photo → SAM 3D Body (HMR) → shape_params (45-dim)
                                 → pred_vertices (camera-space)
                                 → body_pose_params
                                 → pred_keypoints_2d/3d

shape_params → MHR (zero pose) → T-pose vertices + skeleton_state

MHR FBX asset (LOD1) + T-pose vertices → Blender headless → Rigged GLB
```

## Dependency Resolution (Colab 2026.01)

### Pre-installed (DO NOT TOUCH)
| Package | Colab Version |
|---------|--------------|
| torch | 2.9.0+cu126 |
| numpy | 2.0.2 |
| scipy | 1.16.3 |
| pillow | 11.3.0 |
| opencv-python | 4.12.0.88 |
| transformers | 4.57.6 |
| huggingface-hub | 0.36.0 |

### Must Install (version-sensitive)
| Package | Pin | Reason |
|---------|-----|--------|
| networkx | ==3.2.1 | SAM 3D Body hard requirement |
| detectron2 | @a1ce2f9 | Specific commit for compatibility |
| PyOpenGL | ==3.1.7 | osmesa headless rendering |

### Must Install (no pin needed)
pytorch-lightning, einops, timm, roma, loguru, rich, yacs,
hydra-core/submitit/colorlog, pyrootutils, webdataset, chump,
dill, jsonlines, xtcocotools, optree, fvcore, pycocotools,
trimesh, pygltflib, pyrender

### Git-based installs
- detectron2: `git+https://github.com/facebookresearch/detectron2.git@a1ce2f9` (--no-build-isolation --no-deps)
- MoGe: `git+https://github.com/microsoft/MoGe.git` (optional, FOV estimation)

## MHR Strategy
- `pymomentum-gpu` has **NO Linux wheels** (only `win_amd64` on PyPI) → cannot install on Colab
- `mhr` pip package depends on `pymomentum` → also unusable on Colab
- **Primary**: TorchScript `mhr_model.pt` from MHR v1.0.0 assets (works standalone with torch)
- **Fallback**: Access MHR via `estimator.model` internal attributes
- Assets: MHR v1.0.0 release `assets.zip` (lod0-6.fbx + mhr_model.pt + correctives)

## GLB Export Strategy
- Step 1: Probe each lod*.fbx vertex count via Blender headless
- Step 2: Match T-pose vertex count to correct LOD FBX
- Step 3: Override vertices + export GLB with skins (Blender headless)
- **STRICT**: Abort on vertex mismatch (never silently export stock mesh)
- Fallback: pygltflib static GLB (no rigging) → trimesh static GLB

## Key URLs
- SAM 3D Body: https://github.com/facebookresearch/sam-3d-body
- MHR: https://github.com/facebookresearch/MHR
- HF Checkpoint: https://huggingface.co/facebook/sam-3d-body-dinov3
- SAM License (gated, requires HF access approval)

## Colab Notes
- pyrender needs `PYOPENGL_PLATFORM=osmesa` + apt libosmesa6-dev
- `from notebook.utils import ...` conflicts with Jupyter's `notebook` package
  → use importlib.util.spec_from_file_location workaround
- Blender apt version on Ubuntu 22.04 is 3.1 (sufficient for FBX↔GLB)
