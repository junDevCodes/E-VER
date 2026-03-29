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

### GLB Export "Dust" 문제 (v7 수정 적용, 재테스트 필요)

**증상**: Cell J에서 to_glb() export한 GLB를 로컬에서 열면 "알록달록한 먼지"로 보임.
모든 decimation target (20K, 100K, 500K)에서 동일 증상. 배경 제거된 RGBA 이미지에서도 동일.

**v7 수정 사항** (3대 근본 원인 대응):
1. **xformers shim 강제 활성화**: 기존에는 `import xformers.ops` 성공 시 real xformers 사용.
   xformers 0.0.35는 torch 2.10용 → torch 2.6과 ABI 불일치로 silent numerical corruption 가능.
   → 이제 무조건 shim 활성화 (PyTorch native SDPA 보장).
2. **sampler params 명시 전달**: HF Space app.py 기본값과 동일하게 3단계 모두 전달.
   특히 Stage 3: guidance_strength=1, guidance_rescale=0 (기존: pipeline 내부 기본값 사용).
3. **Decimation 300K**: 기존 100K → 300K (HF Space 기본값). example.py는 1M 사용.

**upstream 코드 심층 분석 (확인 완료)**:
- attention 파일 6개 분석: full_attn.py, sparse/full_attn.py, windowed_attn.py, modules.py 등
- dense attention: `memory_efficient_attention(q, k, v)` — attn_bias 없음 (shim safe)
- sparse attention: `memory_efficient_attention(q, k, v, BlockDiagonalMask)` (shim safe)
- windowed attention: 동일 BlockDiagonalMask 패턴 (shim safe)
- sparse config: ATTN_BACKEND에 'sdpa' 없음 → xformers 필수 (shim 유지)
- pipeline.run(): pipeline_type 기본값은 self.default_pipeline_type("1024_cascade")
- HF Space app.py: return_latent=True + mesh.simplify(16M) + 300K decimation

**HF Space UI 참고** (스크린샷 확보):
- Resolution: 512/1024/1536 (기본 1024)
- Decimation Target: 100K~500K (기본 300K)
- Texture Size: 1024~4096 (기본 2048)
- Stage 1: gs=7.5, gr=0.7, steps=12, rt=5
- Stage 2: gs=7.5, gr=0.5, steps=12, rt=3
- Stage 3: gs=1, gr=0, steps=12, rt=3

### 근본 원인 확정: SPARSE_CONV_BACKEND=spconv → intersected 파괴 (Session 26)

**이전 가설 (기각)**: o_voxel CUDA hashmap 버그. 실제로는 hashmap 상류 문제.

**확정된 근본 원인**: `SPARSE_CONV_BACKEND=spconv`일 때 shape decoder가
`intersected` flags를 corrupt → **8.7%**만 edge 생성 (정상 87.2%).
- spconv → 343K/3.95M (8.7%) intersected → 126K faces → dust
- flex_gemm → 1.39M/1.60M (87.2%) intersected → 정상 mesh 기대

**진단 방법**: `flexible_dual_grid_to_mesh` 입력 텐서 가로채기 (monkey-patch)
- `intersected.any(dim=-1).sum()` / N → <50% = decoder/backend 문제, >50% = hashmap 문제

**수정**: Cell D에서 `SPARSE_CONV_BACKEND=flex_gemm` 설정 (기존 spconv에서 변경)
+ Cell E에서 FlexGEMM autotune cache 다운로드 (HF Space에서 1.8MB)
+ `FLEX_GEMM_AUTOTUNE_CACHE_PATH` 환경변수 설정

**참고**: HF Space는 pre-built wheels (JeffreyXiang/Storages) + autotune cache 사용.
Colab에서는 source build이므로 autotune cache 수동 설정 필요.

**attrs/layout 확인** (외부 리서치 4건 교차 검증):
- `output.attrs`는 직접 PBR 값 (0~1), latent 아님 (`*0.5+0.5` 정규화 후 저장)
- `output.layout`: base_color(0:3), metallic(3:4), roughness(4:5), alpha(5:6)
- `to_glb()`는 mesh extraction 안 함, UV+bake+GLB export만 수행
- `to_glb(vertices, faces, ...)` 외부 mesh 수용 가능 (remesh=False 권장)
- `MeshWithVoxel.query_vertex_attrs()` 내장 trilinear sampling 메서드 존재

## Pipeline Contract (Upstream/Downstream)

Trellis is the first stage of the 3-stage asset pipeline:

| Direction | Stage | Contract |
|-----------|-------|----------|
| **Upstream** (input) | Garment photo | Single RGBA image, 1024x1024+, white/transparent background, clothing only (no person) |
| **This stage** | Trellis 2 | Image -> textured static GLB (MeshWithVoxel, PBR materials) |
| **Downstream** (output) | UniRig | Expects self-contained GLB with embedded textures. No skeleton/skinning required (UniRig adds these). UV seams must be intact. |

> **SPARSE_CONV_BACKEND**: Must be `flex_gemm` (not `spconv`). spconv corrupts `intersected` flags in the shape decoder, producing dust instead of mesh. See "Key Decisions" section for root cause analysis.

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
