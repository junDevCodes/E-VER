# Context Pack

**Active Recipe**: `sam3d-body-avatar`
**Generated**: auto

## Recipe Docs

### plan.md

```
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
```

### context.md

```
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
... (9 more lines)

```

### tasks.md

```
# Tasks: SAM 3D Body Avatar

- [x] Research SAM 3D Body, MHR, SAM-Body4D requirements
- [x] Analyze Colab 2026.01 runtime for dependency conflicts
- [x] Design dependency installation strategy (Colab-safe)
- [x] Create recipe.yaml with runtime specs
- [x] Create requirements_opt1.txt (minimal, Colab-safe)
- [x] Write notebook: GPU & environment check
- [x] Write notebook: HuggingFace authentication
- [x] Write notebook: Dependency installation (no conflicts)
- [x] Write notebook: Clone SAM 3D Body + Detectron2 + MoGe
- [x] Write notebook: MHR installation + assets download
- [x] Write notebook: Model loading
- [x] Write notebook: Image upload + SAM 3D Body inference
- [x] Write notebook: 3D mesh visualization
- [x] Write notebook: T-pose generation via MHR
- [x] Write notebook: Rigged GLB export via Blender headless
- [x] Write notebook: Download results
- [x] Write notebook: Gradio endpoint
- [x] Create notebook_manifest.yaml
- [x] Generate .ipynb notebook file
- [x] Test on Colab A100: inference OK (6.1s, 18439 verts)
- [x] Test on Colab A100: Blender 4.2 FBX->GLB export with skinning OK
- [x] Test on Colab A100: skinning verification 5/5 PASS (126 joints)
- [x] Multiple review rounds (5 rounds of AI review + fix)
```

## Uncommitted Changes (IN PROGRESS)

```
M recipes/sam3d-body-avatar/docs/tasks.md
 M recipes/unirig/docs/tasks.md
?? .cache_unirig/
?? .claude/MEMORY.md
?? compositResearch/
?? recipes/sam3d-body-avatar/avatar_static.glb
```

Changed files:
```
recipes/sam3d-body-avatar/docs/tasks.md |  6 +++++-
 recipes/unirig/docs/tasks.md            | 10 +++++-----
 2 files changed, 10 insertions(+), 6 deletions(-)
```
