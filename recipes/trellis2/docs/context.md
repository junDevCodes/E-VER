# Context

## Architecture

TRELLIS.2는 image-conditioned 3D generation pipeline:
1. Image encoder (DINOv3) -> latent conditioning
2. Structured latent diffusion (sparse 3D representation)
3. Latent decoder -> MeshWithVoxel (cumesh + flex_gemm dependent)

## Dependencies

| Package | Upstream | Colab 2025.07 Stock | Conda Env Target |
|---------|----------|---------------------|------------------|
| Python | 3.10 | 3.11 | 3.11 (condacolab) |
| PyTorch | 2.6.0/cu124 | 2.6.0/cu124 | 2.6.0/cu124 (A100) |
| CUDA | 12.4 | 12.4 (host) | host /usr/local/cuda |
| transformers | - | 5.0.0 | pip install |
| flash-attn | required | N/A | xformers fallback |
| nvdiffrast | CUDA ext | N/A | from cloned extensions/ |
| CuMesh | CUDA ext | N/A | from cloned extensions/ |
| FlexGEMM | CUDA ext | N/A | from cloned extensions/ |
| o-voxel | CUDA ext | N/A | from cloned extensions/ |
| spconv | - | N/A | spconv-cu{tag} pip |
| xformers | - | N/A | pip install |

## Key Decisions

### Phase 1: Direct pip on Colab base (FAILED)

Direct pip으로 Colab base Python 3.12 위에 overlay 설치 시도.
**결과: 실패** — pre-compiled C extension 충돌이 연쇄 발생:

| Iteration | Error | Root Cause |
|-----------|-------|------------|
| 1 | spconv-cu128/cu120 없음 | Colab CUDA 12.8에 맞는 wheel 부재 |
| 2 | `flash_attn.__spec__ is None` → xformers.ops ValueError | stub module의 __spec__=None |
| 3 | `numpy._core.umath._center` ImportError | numpy 2.0.2 vs scipy 1.16 버전 불일치 |
| 4 | numpy reload → `__module__` AttributeError | C extension in-process reload 불가능 |
| 5 | `PIL._typing._Ink` ImportError | trimesh/PyMCubes가 Pillow 다운그레이드 |
| 6 | `_imaging built for another version` | Pillow 11.3→12.1 업그레이드 후 C ext 불일치 |
| 7 | `Trellis2ImageTo3DPipeline` (not `TrellisImageTo3DPipeline`) | 클래스명 오류 |

**교훈**: Colab base runtime의 pre-loaded C extension (.so)은 pip upgrade/downgrade로 교체 불가.
in-process reload 시도하면 ABI mismatch crash 발생.

### Phase 2: conda isolated env (CURRENT — v4, A100 + 2025.07)

- **Runtime 2025.07 + A100**: condacolab가 Python 3.12에서 실패 → 2025.07(Python 3.11)로 다운그레이드.
  A100 선택 이유: upstream 기본축(torch 2.6.0/cu124, sm_80)과 완벽 일치.
  Blackwell(sm_120)은 torch 2.7+/cu128 필요 → 별도 고난도 경로로 분리.
- **condacolab 0.1.10 (0.1.x branch)**: Miniforge를 **`/usr/local`**에 overlay 설치.
  원본 Python(`sys.executable`)을 `*.renamed_by_condacolab.bak`으로 이름 변경하고,
  해당 경로에 bash wrapper script 배치. wrapper가 `/usr/local/bin/python`(conda Python)을 exec.
  kernel restart 필수 (LD_LIBRARY_PATH 갱신). `condacolab.check()`는 sys.executable 미검증 — 별도 확인 필요.
  주의: pip install condacolab는 0.1.x branch (PREFIX=/usr/local), main branch (PREFIX=/opt/conda)와 다름.
- **`_TRELLIS_PYTHON` env var**: 검증된 conda Python 경로(`/usr/local/bin/python`)를 저장.
  모든 셀에서 `PYTHON = os.environ.get("_TRELLIS_PYTHON", sys.executable)` 사용.
- **torch 2.6.0+cu124**: upstream setup.sh 기본값과 동일. A100(sm_80) 네이티브 지원.
- **TORCH_CUDA_ARCH_LIST**: `"8.0;8.6;8.9;9.0"` (A100 = sm_80).
- **Host CUDA toolkit**: `/usr/local/cuda` 사용. conda nvidia 채널 설치 실패 이력.
- **Native ext from local paths**: upstream `setup.sh` 패턴 따라 `extensions/` 하위에서 빌드.
- **spconv-cu124**: A100+cu124에서는 PyPI wheel 존재. torchsparse fallback 유지.
- **ATTN_BACKEND=xformers**: flash-attn 빌드 회피.
- **preprocess_image=False**: rembg/BiRefNet 우회. RGBA 직접 입력.
- **HF gated model**: `facebook/dinov3-vitl16-pretrain-lvd1689m` (DINOv3 image encoder)은
  Meta gated model. HF 로그인 + Meta license 동의 + HF_TOKEN 필수.
  동의 없이 접근하면 HF가 404 반환 (403이 아님).
  model ID는 `microsoft/TRELLIS.2-4B` (dot, not hyphen). 500M/1B 없음, 4B만 존재.

### Discovered Issues (Colab Test 중 발견)

- **condacolab Cell B skip 버그**: mamba/conda가 PATH에 있으면 install 건너뜀 →
  하지만 wrapper가 안 걸려있으면 kernel은 여전히 system Python 사용.
  Fix: Cell B에서 wrapper 활성화 여부 검사 + 필요 시 condacolab.install() 재실행.
- **sys.executable = /usr/bin/python3.real**: condacolab의 known issue (#21).
  `condacolab.check()`는 통과하지만 sys.executable은 원본 backup을 가리킴.
  Fix: Cell C에서 sys.executable 대신 `/usr/local/bin/python`을 직접 확인.
- `mamba install cuda-nvcc=12.4 -c nvidia` 실패 → host CUDA toolkit 사용으로 전환.
- condacolab + Python 3.12: pinning mismatch (issue #74, 미해결) →
  runtime 2025.07(Python 3.11)로 다운그레이드. 2025.07은 ~2026.07까지 유지 예상.
- Blackwell GPU(sm_120) + torch 2.6.0 비호환 → A100으로 GPU 변경 (upstream 축 일치).
- **libcusparseLt.so.0 missing**: pip build subprocess에서 `import torch` 시 nvidia 패키지의
  .so를 못 찾음. torch cu124 wheel은 `nvidia-cusparselt-cu12` 등을 별도 경로에 설치:
  `site-packages/nvidia/*/lib/`. LD_LIBRARY_PATH에 이 경로들을 추가해야 빌드 가능.
  Fix: Cell E에서 `pip install nvidia-cusparselt-cu12` 명시 + `find`로 .so 탐색 +
  `site-packages/nvidia/*/lib/` 전부 LD_LIBRARY_PATH에 추가.
- **torchvision::nms operator not exist**: trellis2 import 시 torchvision C++ ops가
  미등록 상태에서 fake op 등록 시도. Fix: `import torch, torchvision` 선행 후 trellis2 import.
- **o-voxel 빌드 실패**: ninja compile 단계에서 `Error compiling objects for extension`.
  Root cause: `--depth 1` clone이 `third_party/eigen` submodule을 초기화하지 않음 → Eigen 헤더 부재.
  Fix: Cell D에 `git submodule update --init --recursive` 추가 +
  Cell E에서 Eigen 부재 시 gitlab에서 직접 clone하는 fallback 추가.
  **o-voxel은 core inference에 필수** (`shape_slat_decoder` 모델이 `import o_voxel` 함).
  이전에 "mesh export에만 필요"로 잘못 판단했음 → 수정됨.
- **torchvision::nms operator does not exist**: Cell H에서 TRELLIS import 시 발생.
  torchvision의 C++ compiled ops (`torchvision._C`)가 제대로 로드되지 않음.
  Root cause 후보: mixed CUDA wheel source, CPU-only torchvision, stale install, 중복 site-packages.
  Fix: Cell C에서 기존 torch/vision/audio를 pip uninstall 후 cu124 단일 소스로 --no-cache-dir 재설치.
  Cell C에서 `torchvision::nms` op registration을 검증 gate로 추가.
  Cell H에서도 PREFLIGHT check로 TRELLIS import 전 torchvision ops 검증.
- **BiRefNet meta tensor 에러**: `briaai/RMBG-2.0` 로딩 시 transformers v5 + accelerate가
  init_empty_weights(meta device) 위에 모델을 생성. BiRefNet의 SwinTransformer.__init__에서
  `dpr = [x.item() for x in torch.linspace(0, drop_path_rate, sum(depths))]` 호출 →
  meta tensor에서 .item() 불가 → RuntimeError.
  위치: `trellis2/pipelines/trellis2_image_to_3d.py:105`
  `pipeline.rembg_model = getattr(rembg, args['rembg_model']['name'])(**args['rembg_model']['args'])`
  Fix 방안: (1) 소스 패치로 rembg 로딩을 try/except 감싸기 (preprocess_image=False면 불필요),
  (2) BiRefNet 코드의 .item()을 .tolist()로 교체, (3) accelerate의 init_empty_weights 비활성화.
  pipeline.json에서 rembg_model 키를 제거하면 KeyError 발생 (코드가 하드코딩).
- **TRELLIS.2 from_pretrained fallback 버그**: `models.from_pretrained(f"{path}/{v}")`
  실패 시 `models.from_pretrained(v)` fallback → 상대경로 `ckpts/model_name`이 HF repo ID로
  해석되어 fake 404 발생. 실제 에러(예: ModuleNotFoundError)가 가려짐.
  Fix: snapshot_download로 전체 repo를 로컬에 받고 로컬 경로로 from_pretrained 호출.

- **Cell F xformers가 torch를 2.10.0으로 업그레이드**: `pip install xformers --extra-index-url`가
  PyPI 최신 xformers 해석 → torch 2.10.0+cu128 의존성 체인으로 torch 업그레이드 발생.
  torchvision 0.21.0은 torch 2.6.0용 → `undefined symbol: _ZNK5torch8autograd4Node4nameEv` ABI 불일치.
  Fix: xformers install에 `torch==2.6.0` constraint 추가 + Cell E/F 끝에 torch 버전 guard 추가.
- **Cell H torchvision::nms in-kernel 실패 (interpreter 분리)**: Cell C는 subprocess로 nms 검증 →
  통과하지만 커널에서 import 시 다른 site-packages의 torchvision 로드 가능.
  Fix: Cell C에서 conda site-packages를 sys.path에 주입 + Cell H에서 RTLD_GLOBAL pre-load +
  dist-packages를 sys.path 후순위로 이동.

### GLB Export "Dust" 문제 (미해결, 디버깅 중)

**증상**: Cell J에서 to_glb() export한 GLB를 로컬에서 열면 "알록달록한 먼지"로 보임.
모든 decimation target (20K, 100K, 500K)에서 동일 증상. 배경 제거된 RGBA 이미지에서도 동일.

**검증 완료 (문제 아님)**:
- xformers SDPA shim: upstream 4개 call site와 완벽 호환 확인
- to_glb() 파라미터: upstream example.py와 동일 (voxel_size ≡ grid_size, layout ≡ pbr_attr_layout)
- output.simplify(16M): 제거 (upstream에 없는 호출이었음)
- GLB 파일 자체: 84K faces, 155K verts, UV/normal/PBR texture 포함, vertex 위치 coherent

**미확인 가설**:
1. 뷰어 호환성 — 로컬 뷰어가 WebP texture 또는 PBR material을 렌더링 못 할 수 있음
2. inference 품질 — Z range 0.12 (전체 0.96), depth ratio 12.5%로 매우 납작한 메시
   → 배경이 3D 평면으로 생성됐을 가능성 (rembg 실패 시) 또는 inference 자체 문제
3. Colab matplotlib 프리뷰 추가함 — 아직 결과 미확인

**HF Space UI 참고** (스크린샷 확보):
- Resolution: 512/1024/1536 (기본 1024)
- Decimation Target: 100K~500K (기본 300K)
- Texture Size: 1024~4096 (기본 2048)
- 3-stage advanced settings: Guidance/Rescale/Steps/RescaleT per stage

## Risks

| Risk | Prob | Impact | Mitigation |
|------|------|--------|------------|
| condacolab 2025.07에서도 실패 | Low | 전체 차단 | interpreter fallback + direct pip 실험 |
| Native ext build fail (ABI) | Medium | mesh decode 불가 | staged install, latent-only fallback |
| spconv-cu124 import fail | Low | sparse conv 불가 | torchsparse fallback |
| VRAM < 24GB | Low | OOM | A100 40GB 사용 |

## References

- [TRELLIS.2 repo](https://github.com/microsoft/TRELLIS.2)
- [setup.sh](https://github.com/microsoft/TRELLIS.2/raw/refs/heads/main/setup.sh)
- [Issue #99](https://github.com/microsoft/TRELLIS.2/issues/99) - spconv workaround
- [Issue #111](https://github.com/microsoft/TRELLIS.2/issues/111) - CUDA mismatch
- Research report: `docs/TrellisColabPortingResearch.txt`

---

> **Rule**: When a decision is made during implementation, add it to "Key Decisions" with the reasoning.
