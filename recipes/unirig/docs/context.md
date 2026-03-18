# Context: UniRig Auto-Rigging Pipeline

## Architecture
```
Input GLB (textured, static)
  → Stage 1: Skeleton Prediction
      OPT-125M transformer + Skeleton Tree Tokenization
      65,536 surface points sampled as point cloud
      → skeleton.fbx (joint hierarchy)
  → Stage 2: Skinning Weight Prediction
      Point Transformer V3 (frozen) + Bone-Point Cross Attention
      Geodesic distance features
      → skin.fbx (skeleton + per-vertex weights)
  → Stage 3: Merge
      Blender bpy: combine skin.fbx onto original GLB
      → rigged.glb (original UV/texture preserved)
```

## Dependency Resolution (Colab 2026.01)

### Pre-installed (DO NOT TOUCH)
| Package | Colab Version | UniRig Pin | Action |
|---------|--------------|------------|--------|
| torch | 2.9.0+cu126 | >=2.3.1 | Keep Colab (compatible) |
| numpy | 2.0.2 | ==1.26.4 | **Keep Colab** (test, pin is conservative) |
| transformers | 4.57.6 | ==4.51.3 | **Keep Colab** (backward compatible) |
| huggingface_hub | 0.36.0 | latest | Keep Colab |

### Must Install (not in Colab)
| Package | Version | Notes |
|---------|---------|-------|
| spconv-cu126 | latest | Sparse convolution, CUDA 12.6 |
| torch_scatter | latest | PyG wheel for torch 2.9.0+cu126 |
| torch_cluster | latest | PyG wheel for torch 2.9.0+cu126 |
| flash-attn | latest | --no-build-isolation |
| bpy | ==4.2 | Blender Python module; fallback: Blender 4.2 portable |
| open3d | latest | 3D processing |
| trimesh | latest | Mesh I/O |
| einops | latest | Tensor ops |
| omegaconf | latest | Config |
| pytorch_lightning | latest | Training framework |
| lightning | latest | Training framework |
| addict | latest | Dict utility |
| timm | latest | Vision models |
| fast-simplification | latest | Mesh decimation |
| python-box | latest | Dict utility |
| pyrender | latest | Rendering (may need osmesa) |

### bpy Strategy
- **Primary**: `pip install bpy==4.2` (may not have cp312 wheel)
- **Fallback**: Use Blender 4.2 portable + subprocess (proven in SAM 3D Body pipeline)
- Merge step is the only step that needs bpy

## HuggingFace Checkpoints
- Repo: `VAST-AI/UniRig`
- Auto-downloaded on first run via `hf_hub_download()`
- Available: skeleton model (Articulation-XL2.0), skinning model
- Pending: Rig-XL/VRoid-specific models

## Known Risks
| Item | Risk | Mitigation |
|------|------|------------|
| numpy 2.0 vs 1.26 | open3d/bpy may break | Test first; pin if needed |
| bpy pip on cp312 | May not have wheel | Blender 4.2 portable fallback |
| spconv-cu126 | May not have cp312 wheel | Try spconv-cu124 as fallback |
| 500K vertex mesh | Point cloud sampled to 65K | Should work (no decimation needed) |
| Skinning checkpoint | May be "experimental" per gptPro | Test quality on humanoid mesh |
