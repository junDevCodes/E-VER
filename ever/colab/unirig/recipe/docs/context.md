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

## Notebook Hardening Notes
- Upstream `launch/inference/*.sh` uses bare `python` and `pip`, so the notebook must patch those scripts to use `_UNIRIG_PYTHON` explicitly after clone.
- UniRig does not only import top-level `flash_attn`; it also uses `flash_attn.flash_attn_varlen_qkvpacked_func` and `flash_attn.modules.mha.MHA`, so the Colab shim must implement both surfaces.
- If an earlier shim left a top-level `site-packages/flash_attn.py`, it shadows the package directory and breaks `flash_attn.modules.*`; the notebook should delete that stale file before writing the package shim.
- Upstream skeleton config sets Hugging Face OPT `_attn_implementation: flash_attention_2`; with a Colab shim there is no real `flash_attn` wheel metadata, so the notebook should patch this to `eager` before inference.
- The SDPA shim MUST include `.dist-info` metadata (`flash_attn-0.0.0.dist-info/METADATA`). Without it, `importlib.metadata.version('flash_attn')` raises `PackageNotFoundError` and crashes the runtime. This happens because transformers 4.51.3 `_autoset_attn_implementation` auto-detects the importable shim and tries to validate its version, even when the config is patched to `eager`.
- Config patch (`flash_attention_2` → `eager`) must be verified with an assert after `str.replace()`; silent no-op on format mismatch is a crash waiting to happen.
- PyTorch 2.6 changed `torch.load` default to `weights_only=True`. UniRig skin checkpoints contain serialized `box.Box` objects → Lightning's `trainer.predict()` raises `UnpicklingError`. Fix: patch `run.py` to call `torch.serialization.add_safe_globals([Box])` before any checkpoint loading. Skeleton checkpoint passed because it doesn't serialize `Box` objects; only skin checkpoint does (via Lightning hyperparameter saving with `Box`-wrapped configs).
- Verification should fail fast on missing `spconv`, `torch_scatter`, `torch_cluster`, `bpy`, or flash-attn shim coverage; warnings are too late because the pipeline then dies in Cell F.
- Cell G also needs `subprocess` imported locally because verification is executed in a fresh notebook cell.

## Full Pipeline (verified on Colab A100, 2026-03-19)
```
1. [Colab] Trellis 2: photo → clothed 3D GLB
2. [Colab] UniRig: GLB → 52-joint rigged GLB (139s, A100)
3. [Local] postprocess_rigged.py: weight sync (anti-fragmentation)
4. [Browser] Three.js webcam sync (pending)
```

## Pipeline Position

UniRig is the canonical rigging stage in the 3-stage asset pipeline:

| Direction | Stage | Contract |
|-----------|-------|----------|
| **Upstream** | Trellis 2 | Provides static textured GLB (no skeleton). Self-contained with embedded textures. |
| **This stage** | UniRig | Static GLB -> rigged GLB with 52-joint humanoid skeleton + per-vertex skinning weights |
| **Downstream** | Masking | Expects rigged GLB with JOINTS_0/WEIGHTS_0. Applies clothing-only alpha mask. |

## Key Findings
- Trellis mesh has 83% duplicate vertices (same position, different UV for per-face UV islands)
- Vertex welding by position alone breaks UV seams → must weld by (position + UV) key
- Phase 1 Laplacian weight smoothing breaks co-located vertex sync → causes fragmentation
- Original UniRig weights already sync co-located vertices → no post-smoothing needed
- ~~Weight transfer from SAM3D Body (126-joint) to clothing failed due to arm alignment mismatch~~ (historical -- SAM3D approach abandoned in favor of UniRig end-to-end rigging)
- MHA shim must use Wq/Wkv/out_proj parameter names (not nn.MultiheadAttention) to match checkpoint

## Status: WORKING (Colab A100 verified)
End-to-end pipeline tested: 139s, 52 joints, 960K verts, 100% weight normalization, skinning 6/6 PASS.
