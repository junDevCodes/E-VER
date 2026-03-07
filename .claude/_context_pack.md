# Context Pack

**Active Recipe**: `trellis2`
**Generated**: auto

## Recipe Docs

### plan.md

```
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
- Gradio UI (`app.py`)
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
4. **Base deps install** - Colab native torch 활용, ATTN_BACKEND=xformers, SPARSE_CONV_BACKEND=spconv
5. **Staged native ext install** - 각각 독립 try/except, 실패 허용
6. **Pipeline load + inference** - preprocess_image=False, RGBA 입력

## Success Criteria

- [ ] Notebook generates without error (`generate_notebook.py`)
- [ ] Colab A100에서 셀 A-D 실행 성공 (clone + patch + base deps)
- [ ] Pipeline import 성공 (lazy import 패치 적용 후)
- [ ] Weight load 성공
- [ ] Single image -> output (latent shape 또는 mesh vertex count)
```

### context.md

```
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
- **condacolab**: Mambaforge 설치 → runtime restart → clean Python env.
  condacolab.check()로 검증 + interpreter fallback 로직 유지.
- **`_TRELLIS_PYTHON` env var**: 검증된 conda Python 경로를 저장.
  모든 셀에서 `PYTHON = os.environ.get("_TRELLIS_PYTHON", sys.executable)` 사용.
- **torch 2.6.0+cu124**: upstream setup.sh 기본값과 동일. A100(sm_80) 네이티브 지원.
- **TORCH_CUDA_ARCH_LIST**: `"8.0;8.6;8.9;9.0"` (A100 = sm_80).
- **Host CUDA toolkit**: `/usr/local/cuda` 사용. conda nvidia 채널 설치 실패 이력.
- **Native ext from local paths**: upstream `setup.sh` 패턴 따라 `extensions/` 하위에서 빌드.
- **spconv-cu124**: A100+cu124에서는 PyPI wheel 존재. torchsparse fallback 유지.
- **ATTN_BACKEND=xformers**: flash-attn 빌드 회피.
... (31 more lines)

```

### tasks.md

```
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
```

## Uncommitted Changes (IN PROGRESS)

```
M .claude/_context_pack.md
 D docs/SWIFTTRY_API_SPEC.md
 D recipes/colab-snippet.txt
?? .claude/_resume_state.md
?? bash.exe.stackdump
```

Changed files:
```
.claude/_context_pack.md  |  56 ++--
 docs/SWIFTTRY_API_SPEC.md | 759 ----------------------------------------------
 recipes/colab-snippet.txt |  95 ------
 3 files changed, 32 insertions(+), 878 deletions(-)
```

## Resume State (from /fresh-start)

## Uncommitted Changes (진행 중인 작업의 근거)
- D `docs/SWIFTTRY_API_SPEC.md` — 구 문서 정리 (trellis2 브랜치에 불필요)
- D `recipes/colab-snippet.txt` — 레거시 스니펫 정리
- M `.claude/_context_pack.md` — session-start hook 자동 재생성 (무시 가능)

## Current Work
- 인프라 동기화 완료. 코드 작업 진행 중인 것 없음.
- 완료된 것: harness master 영어 README 보강 + 양쪽 prototype 브랜치에 인프라 동기화 푸시

## Next Steps
- trellis2 v4 노트북 Colab 실제 테스트 (Cell A~I 순차)
- tasks.md "Validation — v4" 섹션의 미완료 항목들 참조

## Key Files
- `recipes/trellis2/notebook_manifest.yaml` — v4 매니페스트
- `outputs/notebooks/trellis2.ipynb` — 생성된 Colab 노트북
- `recipes/trellis2/docs/tasks.md` — 체크리스트

## Notes
- Branch: prototype/trellis2 | Remote: origin (lab.ssafy.com)
- harness remote: github.com/Chocochip-213/AI-OpenSource-Harness (master)
- worktree: /c/Users/kmw16/AppData/Local/Temp/harness (master 브랜치용)
- 삭제된 파일 2개는 정리 차원, 커밋해도 무방
