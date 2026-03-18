# Context: UniRig Auto-Rigging Pipeline

## Architecture
```
Input GLB (textured, static, self-contained)
  -> Stage 1: Skeleton Prediction (OPT-125M + Skeleton Tree Tokenization)
  -> Stage 2: Skinning Weight Prediction (Point Transformer V3 + Cross Attention)
  -> Stage 3: Merge (bpy or Blender portable: skin.fbx + original.glb -> rigged.glb)
```

## Dependency Resolution (Colab 2026.01)

### Pre-installed (DO NOT TOUCH)
| Package | Colab Version | UniRig Pin | Risk |
|---------|--------------|------------|------|
| torch | 2.9.0+cu126 | >=2.3.1 | Low (compatible) |
| numpy | 2.0.2 | ==1.26.4 | **HIGH** (open3d/bpy may break) |
| transformers | 4.57.6 | ==4.51.3 | Low (backward compatible) |

### Specialized Dependencies (CUDA-version-sensitive)
| Package | Strategy | Fallback |
|---------|----------|----------|
| spconv | Try cu126 -> cu124 -> cu121 | Hard fail if all miss |
| torch_scatter | PyG wheel for torch 2.9.0+cu126 | Generic pip install |
| torch_cluster | PyG wheel for torch 2.9.0+cu126 | Generic pip install |
| flash-attn | --no-build-isolation | **HARD REQUIREMENT** — no fallback |
| bpy | pip bpy==4.2.0 | Blender 4.2 portable subprocess |

### Input Format: GLB ONLY
- OBJ/FBX/VRM explicitly NOT supported in this notebook
- Reason: OBJ needs MTL+textures (multi-file), FBX may not embed textures,
  VRM needs Blender addon. All break with single files.upload()
- User must convert to self-contained GLB before upload

## bpy Strategy (revised)
- **Primary**: `pip install bpy==4.2.0` — merge.sh works natively
- **Fallback**: If bpy pip fails (no cp312 wheel), download Blender 4.2 portable
  and run merge Python script via `blender -b -P merge.py --` subprocess
- **Both paths set `BPY_VIA_PIP` and `BLENDER_BIN`** — Cell E routes accordingly

## flash-attn Strategy
- UniRig's transformer attention layer REQUIRES flash_attn
- If flash-attn install fails, Cell C prints CRITICAL warning
- No silent fallback — inference will crash if flash_attn is missing
- Fix: `pip install flash-attn==2.7.4 --no-build-isolation` or build from source

## Checkpoint Download
- Repo: `VAST-AI/UniRig` on HuggingFace
- `snapshot_download()` to `/content/UniRig/checkpoints/`
- UniRig's scripts use `hf_hub_download()` internally — may use HF cache (~/.cache/huggingface/)
- If pre-download path doesn't match, UniRig re-downloads on first inference

## Known Risks (honest assessment)
| Item | Risk | Notes |
|------|------|-------|
| numpy 2.0 vs 1.26 | HIGH | open3d may crash. If so, `pip install numpy==1.26.4` (breaks Colab) |
| bpy cp312 wheel | HIGH | May not exist. Blender portable fallback handles this |
| flash-attn | HIGH | Hard requirement, no fallback. Build may fail on some CUDA versions |
| spconv wheel | MEDIUM | May not have cu126. cu124 fallback exists |
| Python 3.12 vs 3.11 | MEDIUM | UniRig officially requires 3.11. Most code works on 3.12 |
| 500K vertex mesh | UNKNOWN | UniRig samples 65K points internally. Should work but unverified |
| Skinning checkpoint quality | UNKNOWN | gptPro reported "experimental" status |
| Checkpoint path alignment | MEDIUM | snapshot_download vs hf_hub_download cache paths may differ |

## Status: PROTOTYPE
This recipe is a first-pass port. Runtime verification on Colab is required
before considering it production-ready. The three blocking unknowns are:
1. Does flash-attn build succeed on Colab 2026.01 (Python 3.12 + torch 2.9)?
2. Does bpy 4.2 have a cp312 manylinux wheel?
3. Does UniRig work with numpy 2.0?
