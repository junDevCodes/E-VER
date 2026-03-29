# UniRig: Automatic 3D Mesh Rigging (condacolab redesign)

## Goal
Colab notebook that takes a static textured GLB and outputs a rigged GLB
with humanoid skeleton + per-vertex skinning weights.

## Use Case
Canonical rigging stage between Trellis (3D generation) and Masking (clothing-only alpha):
Trellis 2 output (static textured GLB) -> UniRig -> rigged GLB (52-joint skeleton + skinning)
-> Masking -> masked rigged GLB -> WebAR runtime (webcam pose tracking).

## Scope
- Input: self-contained GLB (textures embedded, any pose)
- Output: rigged GLB with skins, JOINTS_0, WEIGHTS_0 (UV/texture preserved via merge)
- 3-step pipeline: skeleton prediction -> skinning weights -> merge

## Key Decision: condacolab isolation

Direct pip on Colab base Python 3.12 FAILED:
- spconv-cu126 pip installs but import triggers cumm JIT build failure
  (missing tensorview/pybind_utils.h headers)
- Same error on both Colab 2026.01 (torch 2.9/cu126) and 2026.04 (torch 2.10/cu128)
- UniRig GitHub issue #69 confirms: no fix, maintainers have not responded
- trellis2-work hit identical issue and solved it with condacolab

Solution: condacolab isolated conda environment (proven pattern from trellis2)

## Runtime Spec

| Item | Value | Reason |
|------|-------|--------|
| Colab runtime | **2025.07** | condacolab fails on Python 3.12 (2026.01) |
| GPU | **A100** | sm_80, cu124 native, upstream aligned |
| condacolab | 0.1.x branch | PREFIX=/usr/local, kernel restart |
| Python (conda) | 3.11 | UniRig requirement, bpy cp311 wheels exist |
| torch | 2.6.0+cu124 | spconv-cu124 wheel exists for this combo |
| spconv | spconv-cu124 | PyPI wheel, no JIT build needed |
| numpy | 1.26.4 | UniRig pin, safe in conda isolation |
| bpy | 4.2.0 | cp311 wheel likely available |
| flash-attn | SDPA shim | Build-free, torch native SDPA |

## Approach
1. Cell A: GPU check (A100 required)
2. Cell B: condacolab install -> kernel restart
3. Cell C: Verify conda + install torch 2.6.0+cu124 + spconv-cu124
4. Cell D: Clone UniRig + install deps (bpy, PyG, flash-attn shim, numpy 1.26.4)
5. Cell E: Download HuggingFace checkpoints
6. Cell F: Upload GLB + 3-step pipeline (skeleton -> skin -> merge)
7. Cell G: Verify rigged GLB + download
8. Cell H: FastAPI + pyngrok task endpoint (legacy Gradio out of scope)
