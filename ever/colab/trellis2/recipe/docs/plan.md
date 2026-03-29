# Plan

## Goal

TRELLIS.2 (microsoft/TRELLIS.2) 3D generation pipeline을 Google Colab A100에서 실행 가능하게 포팅한다.
Core inference bring-up (single image -> 3D latent/mesh)을 최우선 목표로 한다.

## Scope

**In scope**
- Core pipeline import + weight load + single image inference
- Colab compatibility patches (lazy import, backend fallback)
- Staged native CUDA extension install (nvdiffrast, CuMesh, FlexGEMM)
- Latent-only fallback path (native ext 실패 시)
- Pre-cutout RGBA input (BiRefNet/rembg 의존성 제거)

**Out of scope**
- legacy Gradio UI (`app.py`) 직접 포팅
- Video rendering
- GLB export (후순위, native ext 전부 성공 시에만)
- `example.py` full pipeline
- Blackwell GPU 지원 (별도 경로 — torch 2.7+/cu128 필요)

**전략 변경 이력**
- Phase 1 (direct pip on Colab base): 실패 — C extension 충돌 구조적 해결 불가
- Phase 2 (condacolab isolated env): 현재 전략
  - Runtime: 2025.07 (Python 3.11, condacolab 호환)
  - GPU: A100 (upstream 기본축 일치)
  - Torch: 2.6.0+cu124 (upstream default)

## Approach

1. **GPU/VRAM check** - A100 필수 명시, T4/L4는 VRAM 부족
2. **Clone upstream** at pinned commit SHA
3. **Colab compat patches** - lazy import (cumesh, flex_gemm, nvdiffrast, o_voxel), latent-only run() 경로
4. **Base deps install** - Colab native torch 활용, ATTN_BACKEND=xformers, SPARSE_CONV_BACKEND=flex_gemm
5. **Staged native ext install** - 각각 독립 try/except, 실패 허용
6. **Pipeline load + inference** - preprocess_image=False, RGBA 입력

## Success Criteria

- [ ] Notebook generates without error (`generate_notebook.py`)
- [ ] Colab A100에서 셀 A-D 실행 성공 (clone + patch + base deps)
- [ ] Pipeline import 성공 (lazy import 패치 적용 후)
- [ ] Weight load 성공
- [ ] Single image -> output (latent shape 또는 mesh vertex count)
