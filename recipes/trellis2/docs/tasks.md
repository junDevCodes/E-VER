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
- [x] Colab: Cell E — o-voxel 빌드 성공 (Eigen submodule fix)
  - Root cause: --depth 1 clone이 third_party/eigen submodule 초기화 안 함
  - Fix: gitlab에서 Eigen 직접 clone → 빌드 OK, import OK
  - o-voxel은 core inference에 필수 (shape_slat_decoder가 import o_voxel)
- [x] Colab: Cell C — torchvision::nms 검증 gate 통과
  - pip uninstall + cu124 단일 소스 재설치 + nms ops 검증 추가
- [x] Colab: Cell H — pipeline import (CLASS_OK) + torchvision PREFLIGHT OK
- [x] Colab: Cell H — snapshot_download + 로컬 로딩 전략 적용
  - model ID: microsoft/TRELLIS.2-4B (dot, not hyphen)
  - HF gated model (DINOv3) → HF_TOKEN + Meta license 동의 필요
  - TRELLIS models 415개 weight 로딩 OK
- [x] Cell H — BiRefNet(rembg) meta tensor 에러 수정
  - Root cause: transformers v5 + accelerate의 init_empty_weights → meta tensor .item() 불가
  - Fix: trellis2_image_to_3d.py:105 rembg 로딩을 try/except 감싸기 (rembg_model=None)
  - 안전성: run(preprocess_image=False) → rembg 호출 경로 없음, to(device)도 None 체크 있음
- [x] Colab: Cell H — rembg monkey-patch + xformers shim + pipeline.cuda() OK
  - BiRefNet: rembg 모듈의 BiRefNet 클래스를 DummyBiRefNet으로 교체
  - xformers: PyPI 버전이 torch 2.10용 → sys.modules shim으로 PyTorch SDPA 대체
  - shim 구현: memory_efficient_attention + BlockDiagonalMask (sparse attention 포함)
- [x] Colab: Cell I — inference SUCCESS (24.5s)
  - Sparse structure 12/12, Shape SLat 12/12×2, Texture SLat 12/12
  - Output: MeshWithVoxel (375568 verts)
  - Native ext 5/5 OK
- [x] Colab: Cell J — GLB export (o_voxel.postprocess.to_glb) — 파이프라인 동작, 파일 생성 OK
- [ ] Colab: Cell J — GLB "먼지" 렌더링 문제 해결

## Robustness Fixes (v6)
- [x] Cell C: conda site-packages → sys.path 주입 (interpreter 분리 방어)
- [x] Cell E: torch 버전 guard 추가 (native ext 빌드 후)
- [x] Cell F: xformers install에 torch==2.6.0 constraint + post-install torch guard
- [x] Cell H: RTLD_GLOBAL pre-load + ldd 진단 + dist-packages 후순위 이동
- [x] Colab 재검증: factory reset → Cell A~J full run 완료 (export까지 동작)

## GLB Export 디버깅 (현재 진행 중)
- [x] upstream 코드 분석 (app.py, example.py, postprocess.py, base.py)
- [x] to_glb 파라미터 검증: voxel_size ≡ grid_size, layout ≡ pbr_attr_layout
- [x] xformers SDPA shim 검증: 4개 call site 모두 호환
- [x] output.simplify(16M) 제거 (upstream에 없는 호출)
- [x] Cell I: rembg u2net 배경 제거 추가 + np import fix
- [x] Cell I: mesh 3D 진단 추가 (XYZ range, depth ratio, matplotlib preview)
- [ ] Colab에서 matplotlib 프리뷰 결과 확인 → 메시 자체가 flat인지 뷰어 문제인지 판별
- [ ] flat이면: inference 문제 디버깅 (ATTN_BACKEND=sdpa 시도, DINOv3 확인 등)
- [ ] 뷰어 문제면: WebP 제거 확인, 온라인 뷰어로 테스트

---

> **Rule**: Check off each task immediately upon completion.
> Decisions -> `context.md` "Key Decisions".
