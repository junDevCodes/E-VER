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

## Known Pitfalls (from trellis2)
| Issue | Fix |
|-------|-----|
| condacolab + Python 3.12 | Use runtime 2025.07 (Python 3.11) |
| sys.executable = /usr/bin/python3.real | Use `_UNIRIG_PYTHON` env var |
| condacolab Cell B skip bug | Check wrapper activation |
| libcusparseLt.so.0 missing | Add nvidia lib paths to LD_LIBRARY_PATH |
| pip xformers upgrades torch | Pin torch version constraint |

## Status: PROTOTYPE v2 (condacolab redesign)
Redesigned from direct-pip v1 which failed on spconv.
Pending Colab runtime verification.
