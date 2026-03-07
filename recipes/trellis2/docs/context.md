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
  4/5 ext로 진행 가능 (o-voxel은 voxel 연산용, core inference에 필수 아닐 수 있음).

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
