# Tasks

## Setup
- [x] Create recipe directory structure (`recipes/trellis2/`)
- [x] Write docs triad, recipe.yaml, install.sh, run.sh, requirements
- [x] Update `.claude/last_recipe.txt` -> `trellis2`

## Phase 1: Direct pip on Colab base (FAILED)
- [x] notebook_manifest.yaml — direct pip approach
- [x] Colab test: spconv-cu128/cu120 wheel 없음
- [x] Colab test: flash_attn stub → xformers.ops ValueError
- [x] Colab test: numpy._center missing (2.0.2 vs scipy 1.16)
- [x] Colab test: Pillow._Ink / _imaging version mismatch
- [x] Colab test: pipeline class name 오류 (Trellis2ImageTo3DPipeline)
- [x] Decision: direct pip 전략 실패 확정, Phase 2 전환

## Phase 2: conda isolated env
- [x] manifest v1 (condacolab + torch 2.6/cu124 + Blackwell auto-detect)
- [x] Colab test: torch 2.6.0/cu124 → Blackwell sm_120 미지원
- [x] Colab test: mamba install cuda-nvcc=12.4 실패
- [x] Colab test: condacolab → conda Python 생성 실패 (Python 3.12 런타임)
- [x] manifest v2 (interpreter 검증 + PYTHON 변수 + local ext 빌드)
- [x] manifest v3 (Blackwell auto-detect + TORCH_CUDA_ARCH_LIST 12.0)
- [x] Decision: Blackwell 포기 → A100 + runtime 2025.07로 전환
- [x] manifest v4 (A100 + 2025.07 + condacolab, torch 2.6.0+cu124 고정)

## Validation — v5 (A100 + runtime 2025.07, Colab 실제 테스트)
- [x] `generate_notebook.py trellis2` — .ipynb 생성 OK
- [x] `smoke_test.py` — compileall OK
- [x] Colab: Cell A (GPU check) — A100 40GB 확인
- [x] Colab: Cell B (condacolab) — mamba/conda 설치 + wrapper 로직
- [x] Colab: Cell C (conda 검증 + PyTorch) — torch 2.6.0+cu124 OK
- [x] Colab: Cell D (clone + trellis2 install) — sys.path 방식, import OK
- [x] Colab: Cell E (native CUDA ext) — 4/5 OK
  - nvdiffrast: OK (tag v0.4.0)
  - nvdiffrec: OK (import name: nvdiffrec_render)
  - CuMesh: OK (submodule init + LD_LIBRARY_PATH fix)
  - FlexGEMM: OK (LD_LIBRARY_PATH fix)
  - o-voxel: FAIL (ninja compile error — 추후 디버깅)
  - Key fix: LD_LIBRARY_PATH에 nvidia/*/lib/ 추가 (libcusparseLt.so.0)
- [x] Colab: Cell F (spconv-cu124 + xformers) — spconv 2.3.8 + xformers 0.0.35 OK
- [ ] Colab: Cell H (pipeline import + weight load)
  - torchvision::nms fix 적용됨 (import 순서), total_memory fix 적용됨
  - 아직 미실행
- [ ] Colab: Cell I (inference test)

---

> **Rule**: Check off each task immediately upon completion.
> Decisions -> `context.md` "Key Decisions".
