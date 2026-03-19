# Context Pack

**Active Recipe**: `unirig`
**Generated**: auto

## Recipe Docs

### plan.md

```
# UniRig: Automatic 3D Mesh Rigging (condacolab redesign)

## Goal
Colab notebook that takes a static textured GLB and outputs a rigged GLB
with humanoid skeleton + per-vertex skinning weights.

## Use Case
SAM 3D Objects / Trellis 2 output (clothed human figurine) -> UniRig -> rigged GLB
-> drive with webcam pose tracking.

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
8. Cell H: Gradio endpoint
```

### context.md

```
# Context: UniRig Auto-Rigging (condacolab)

## Architecture
```
Input GLB (textured, static, self-contained)
  -> extract.sh: bpy loads GLB, samples 65K surface points (REQUIRES bpy)
  -> Stage 1: Skeleton (OPT-125M + Skeleton Tree Tokenization)
  -> Stage 2: Skinning (Point Transformer V3 + Bone-Point Cross Attention)
     PTv3 uses spconv SparseUNet internally (REQUIRES spconv)
  -> Stage 3: Merge (bpy: skin.fbx + original.glb -> rigged.glb)
```

## Why condacolab is Required

### Direct pip on Colab base FAILED (both 2026.01 and 2026.04)
| Attempt | Error | Root Cause |
|---------|-------|------------|
| spconv-cu126 import | cumm JIT build: `tensorview/pybind_utils.h not found` | cumm wheel lacks prebuilt .so, JIT compile fails |
| spconv-cu124 fallback | Same cumm JIT error | cumm version is global, same broken build |
| cumm-cu126 preinstall | Already installed (0.7.11), still JIT fails | cumm __init__.py ALWAYS tries JIT build |

**UniRig GitHub #69**: "Can we get rid of spconv?" — no maintainer response.
**trellis2-work**: Hit identical issue, solved with condacolab.

### condacolab Strategy (from trellis2 proven pattern)
- **condacolab 0.1.x**: Miniforge at `/usr/local`, wrapper replaces system Python
- **Runtime 2025.07**: Python 3.11 required (condacolab fails on 3.12)
- **A100 GPU**: sm_80, cu124 native (spconv-cu124 wheel exists)
- **Kernel restart**: Required after condacolab.install()
- **`_UNIRIG_PYTHON` env var**: Store verified conda Python path for subprocess

## Dependency Matrix (conda env)

| Package | Version | Source | Notes |
|---------|---------|--------|-------|
| python | 3.11 | conda | UniRig requirement |
| torch | 2.6.0+cu124 | pip (pytorch index) | A100 native |
| torchvision | 0.21.0+cu124 | pip (pytorch index) | |
| spconv-cu124 | latest | pip | PyPI wheel, NO JIT |
| numpy | 1.26.4 | pip | UniRig pin, isolated |
| bpy | 4.2.0 | pip | cp311 wheel |
| flash-attn | SDPA shim | in-notebook code | Build-free |
| torch_scatter | latest | PyG wheels | torch 2.6.0+cu124 |
| torch_cluster | latest | PyG wheels | torch 2.6.0+cu124 |
| transformers | 4.51.3 | pip | UniRig pin, isolated |
| open3d | latest | pip | |
| trimesh | latest | pip | |
| einops | latest | pip | |
| omegaconf | latest | pip | |
| timm | latest | pip | |

## bpy Strategy
- `pip install bpy==4.2.0` in conda env (Python 3.11 -> cp311 wheel likely exists)
- bpy is HARD REQUIREMENT: extract.py imports bpy at top level
- No Blender portable fallback (extract.py needs torch+spconv in same process)

## flash-attn Strategy
- DO NOT attempt to build flash-attn (fails on Colab)
- SDPA monkey-patch: inject fake flash_attn module -> torch.nn.functional.scaled_dot_product_attention
- Same pattern as trellis2's xformers shim
... (24 more lines)

```

### tasks.md

```
# Tasks: UniRig Auto-Rigging (condacolab redesign)

## v1 (direct pip) — FAILED
- [x] Research UniRig architecture, dependencies, API
- [x] Cross-reference 5 auto-rigging research documents
- [x] Create recipe + SSOT docs + notebook (direct pip approach)
- [x] Review round 1-3: bpy, flash-attn, GLB-only, fail-fast
- [x] Test on Colab 2026.01: spconv FAILED (cumm JIT build error)
- [x] Test on Colab 2025.07: spconv FAILED (same cumm error)
- [x] Root cause: cumm __init__.py always JIT builds, headers missing
- [x] Decision: condacolab isolation required (same as trellis2)

## v2 (condacolab) — CURRENT
- [x] Read trellis2 context.md for condacolab patterns/pitfalls
- [x] Plan condacolab redesign (6 phases)
- [x] Update recipe docs (plan, context, tasks)
- [x] Phase 2: Notebook Cell A-B (GPU check + condacolab install)
- [x] Phase 3: Notebook Cell C (conda verify + torch + spconv)
- [x] Phase 4: Notebook Cell D-E (UniRig clone + deps + checkpoints)
- [x] Phase 5: Notebook Cell F-H (pipeline + verify + Gradio)
- [x] Phase 6: Commit + push
- [x] Audit notebook against upstream UniRig launch scripts and flash-attn imports
- [x] Patch notebook for `_UNIRIG_PYTHON` propagation, fail-fast verification, and Cell G import safety
- [x] Sync recipe metadata and notebook manifest with condacolab v2 notebook
- [x] Harden flash-attn shim against stale `flash_attn.py` shadowing in site-packages
- [x] Patch skeleton model config to avoid Hugging Face `flash_attention_2` metadata check
- [x] Test on Colab 2025.07 + A100: spconv import
- [x] Test on Colab 2025.07 + A100: bpy import
- [x] Test on Colab 2025.07 + A100: full pipeline end-to-end (139s, 52 joints, textures preserved)
- [x] Test skinning quality on clothed humanoid mesh (decimated_clothing_v4.glb → 58MB rigged GLB, 6/6 PASS)
```

## Uncommitted Changes (IN PROGRESS)

```
M .claude/CLAUDE.md
 M .claude/_context_pack.md
 M .claude/last_recipe.txt
 M outputs/notebooks/unirig.ipynb
 M recipes/unirig/docs/context.md
 M recipes/unirig/docs/tasks.md
 M recipes/unirig/notebook_manifest.yaml
 M recipes/unirig/recipe.yaml
 M recipes/unirig/requirements_opt1.txt
?? .cache_unirig/
?? compositResearch/
?? recipes/sam3d-body-avatar/avatar_static.glb
```

Changed files:
```
.claude/CLAUDE.md                     | 255 +++++----
 .claude/_context_pack.md              | 220 +++++---
 .claude/last_recipe.txt               |   2 +-
 outputs/notebooks/unirig.ipynb        | 946 ++++++++++++++++++++++++++++++++--
 recipes/unirig/docs/context.md        |  11 +
 recipes/unirig/docs/tasks.md          |  13 +-
 recipes/unirig/notebook_manifest.yaml | 894 +++++++++++++++++++++++++++++++-
 recipes/unirig/recipe.yaml            |   3 +-
 recipes/unirig/requirements_opt1.txt  |  19 +-
 9 files changed, 2134 insertions(+), 229 deletions(-)
```
