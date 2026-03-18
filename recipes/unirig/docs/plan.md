# UniRig: Automatic 3D Mesh Rigging

## Goal
Colab notebook that takes a static textured 3D mesh (GLB) and outputs a rigged GLB
with humanoid skeleton + per-vertex skinning weights (JOINTS_0, WEIGHTS_0).

## Use Case
SAM 3D Objects / Trellis 2 output (clothed human figurine) → UniRig → rigged GLB
→ drive with webcam pose tracking for virtual try-on avatar.

## Scope
- Input: static textured GLB (100K-500K verts, arbitrary topology, arbitrary pose)
- Output: rigged GLB with skeleton + skinning (texture/UV preserved via merge)
- 3-step pipeline: skeleton prediction → skin weight prediction → merge to original
- Gradio endpoint for public URL access

## Approach
1. Phase A-B: GPU check, dependency install (Colab-safe)
2. Phase C: Clone UniRig, install specialized deps (spconv, PyG, flash_attn)
3. Phase D: Download HuggingFace checkpoints (VAST-AI/UniRig)
4. Phase E: Upload mesh + run 3-step pipeline
5. Phase F: Verify rigged GLB (skins, JOINTS_0, WEIGHTS_0)
6. Phase G: Gradio endpoint

## Key Decisions
- Use Colab 2026.01 runtime (torch 2.9.0+cu126, Python 3.12)
- DO NOT downgrade numpy (2.0.2) or transformers (4.57.6) — test with Colab defaults
- bpy 4.2: try pip install first, fallback to Blender 4.2 portable subprocess
- spconv-cu126 for CUDA 12.6
- torch_scatter/torch_cluster from PyG wheels for torch 2.9.0+cu126
