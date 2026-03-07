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

## Validation — v4 (A100 + runtime 2025.07, Colab 테스트 대기)
- [x] `generate_notebook.py trellis2` — .ipynb 생성 OK
- [x] `smoke_test.py` — compileall OK
- [ ] Colab: Cell A-B (GPU check + condacolab + restart)
- [ ] Colab: Cell C (conda 검증 + PyTorch 2.6.0+cu124 설치)
- [ ] Colab: Cell D (clone + trellis2 install)
- [ ] Colab: Cell E (native CUDA ext builds)
- [ ] Colab: Cell F (spconv-cu124 + xformers)
- [ ] Colab: Cell H (pipeline import + weight load)
- [ ] Colab: Cell I (inference test)

---

> **Rule**: Check off each task immediately upon completion.
> Decisions -> `context.md` "Key Decisions".
