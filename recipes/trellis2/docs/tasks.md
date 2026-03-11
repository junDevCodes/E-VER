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
- [x] xformers SDPA shim 검증: upstream 6개 파일 확인 (dense/sparse/windowed attention)
  - dense: `memory_efficient_attention(q, k, v)` — attn_bias 없음
  - sparse: `memory_efficient_attention(q, k, v, BlockDiagonalMask)` — shim 처리 OK
  - windowed: `memory_efficient_attention(q, k, v, BlockDiagonalMask)` — shim 처리 OK
- [x] output.simplify(16M) 제거 (upstream에 없는 호출)
- [x] Cell I: rembg u2net 배경 제거 추가 + np import fix
- [x] Cell I: mesh 3D 진단 추가 (XYZ range, depth ratio, matplotlib preview)
- [x] 심층 분석: HF Space app.py vs Colab 코드 비교
  - xformers shim: 조건부 → 강제 활성화 (ABI mismatch 위험 제거)
  - sampler params: 미전달 → HF Space 기본값 명시 전달
  - decimation: 100K → 300K (HF Space 기본값)
  - pipeline_type: 미전달 → "1024_cascade" 명시
- [x] Colab 테스트: v7 (forced shim + HF params + 300K decimation)
  - shim 4560 calls, 0 NaN — 정상 동작 확인
  - depth ratio 12.5% → 65.6% 개선 (.contiguous() 효과)
- [x] Stage 1 sparse structure 진단: 899 voxels, 0% isolated, mean 4.67 neighbors — 완벽
- [x] 최종 voxel 진단: 463K voxels, 5.6% isolated, 71% 2+ neighbors — 잘 연결됨
- [x] 근본 원인 재확정: **SPARSE_CONV_BACKEND=spconv → intersected 8.7% → dust**
  - 이전 가설 (hashmap 버그) 기각, 상류 shape decoder 문제
  - flex_gemm 전환 후 intersected 87.2%로 정상화 확인
- [x] 외부 리서치 4건 (GPT2, GPTPRO, Gemini, clad) 분석
  - attrs는 PBR 직접값 (latent 아님), to_glb()는 외부 mesh 수용 가능
- [x] Cell D: SPARSE_CONV_BACKEND = spconv → flex_gemm 변경
- [x] Cell E: FlexGEMM autotune cache 다운로드 (HF Space에서 1.8MB)
- [x] Cell I: backend 진단 코드 추가 (STEP 0)
- [x] Cell I: FDG monkey-patch 제거 → importlib.reload 기반 이전 패치 청소
- [ ] Colab: Cell H부터 재시작 → flex_gemm 기반 inference + GLB export 검증
  - 커널 재시작 필요 (이전 monkey-patch wrapper 잔류)
- [ ] Cell J: 정상 mesh 확인 시 to_glb(remesh=False) 테스트
- [ ] 최종 GLB 품질 검증 (dust 해결 여부)

---

> **Rule**: Check off each task immediately upon completion.
> Decisions -> `context.md` "Key Decisions".
