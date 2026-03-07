# Common Colab Porting Errors — Quick Reference

AI 오픈소스 모델을 Colab에 포팅할 때 자주 만나는 에러와 수정법.
Claude Code가 자동으로 참조하도록 설계됨.

---

## PyTorch API Changes

### torch.load weights_only (PyTorch 2.6+)
```
Weights only load failed. ... default value of `weights_only` ... changed from `False` to `True`
```
**Fix**: `torch.load(path, weights_only=False)` (신뢰할 수 있는 소스일 때)

### torch.cuda.amp deprecated (PyTorch 2.4+)
```
FutureWarning: `torch.cuda.amp.autocast(args...)` is deprecated
```
**Fix**: `torch.amp.autocast("cuda")` / `torch.amp.GradScaler("cuda")`

### checkpoint use_reentrant (PyTorch 2.3+)
```
ValueError: please pass in use_reentrant=True or use_reentrant=False explicitly
```
**Fix**: `torch.utils.checkpoint.checkpoint(fn, *args, use_reentrant=False)`

### Removed linear algebra functions
```
RuntimeError: This function [torch.solve] was deprecated since version 1.9 and is now removed
```
**Fix**: `torch.solve(B, A)` → `torch.linalg.solve(A, B)` (인자 순서 반대!)

### Removed FFT functions
```
RuntimeError: This function was deprecated since version 1.7 and is now removed
```
**Fix**: `torch.rfft(x)` → `torch.fft.rfft(x)`

### weight_norm deprecation
**Fix**: `torch.nn.utils.weight_norm(m)` → `torch.nn.utils.parametrizations.weight_norm(m)`

### CUDA device properties
```
AttributeError: ... has no attribute 'total_mem'
```
**Fix**: `total_mem` → `total_memory` (정식 속성명)

---

## NumPy 2.0 Breaking Changes

### Removed type aliases
```
AttributeError: module 'numpy' has no attribute 'float'
```
**Fix**: `np.float` → `float` 또는 `np.float64`. 동일 패턴: `np.int` → `int`, `np.bool` → `bool`

### Removed dtype aliases
```
AttributeError: module 'numpy' has no attribute 'float_'
```
**Fix**: `np.float_` → `np.float64`, `np.complex_` → `np.complex128`, `np.Inf` → `np.inf`, `np.NaN` → `np.nan`

### Removed functions
**Fix**: `np.in1d()` → `np.isin()`, `np.trapz()` → `np.trapezoid()`, `np.msort(a)` → `np.sort(a, axis=0)`

### copy=False behavior change
```
ValueError: Unable to avoid a copy while creating an array as requested
```
**Fix**: `copy=False` → `copy=None` (이전 동작: "필요할 때만 복사")

### numpy.core → numpy._core
```
ModuleNotFoundError: No module named 'numpy.core'
```
**Fix**: `numpy.core.X` → public API `numpy.X` 사용. C extension은 NumPy 2.x 기준으로 재빌드.

### C extension binary incompatibility
```
ImportError: ... compiled against API version 0x10 but this version of numpy is 0x11
```
**Fix**: NumPy 1.x로 빌드된 패키지 업그레이드, 또는 conda 격리 환경 사용.

---

## Pillow Breaking Changes

### Resampling constants removed (Pillow 10+)
```
AttributeError: module 'PIL.Image' has no attribute 'ANTIALIAS'
```
**Fix**: `Image.ANTIALIAS` → `Image.Resampling.LANCZOS`

### Text size methods removed (Pillow 10+)
```
AttributeError: 'FreeTypeFont' object has no attribute 'getsize'
```
**Fix**: `font.getsize(text)` → `font.getbbox(text)` (returns `(left, top, right, bottom)`)

### ImageMath.eval() removed (Pillow 12+)
**Fix**: `ImageMath.eval(expr)` → `ImageMath.unsafe_eval(expr)` 또는 `ImageMath.lambda_eval(...)`

---

## Colab-Specific Gotchas

### Pre-loaded C extension conflict (.so mismatch)
```
ImportError: _imaging: built for another version of Pillow
ImportError: numpy._core.umath cannot import name '_center'
```
**Root cause**: Colab이 커널 시작 시 .so 파일을 메모리에 로드. pip upgrade 후에도 in-memory .so는 교체 불가.
**Fix**: 런타임 재시작 또는 conda 격리 환경(condacolab). **in-process reload 불가능.**

### pip install 후 패키지 버전 안 바뀜
**Root cause**: 동일 원인 — C extension이 이미 메모리에 로드됨.
**Fix**: 런타임 재시작 필수.

### sys.executable 함정
```python
# WRONG: Colab/condacolab에서 sys.executable이 wrapper script일 수 있음
subprocess.run([sys.executable, "-m", "pip", "install", ...])

# RIGHT: 검증된 Python 경로를 env var로 저장하고 사용
PYTHON = os.environ.get("_MY_PYTHON", sys.executable)
subprocess.run([PYTHON, "-m", "pip", "install", ...])
```

### GPU 런타임 미선택
```
torch.cuda.is_available() returns False
```
**Fix**: Runtime > Change runtime type > GPU 선택

### OOM 흔한 실수
```
torch.cuda.OutOfMemoryError: CUDA out of memory
```
1. `torch.no_grad()` 또는 `@torch.inference_mode()` 누락
2. `total_loss += loss` → `total_loss += loss.item()` (그래프 유지 방지)
3. `model.half()` 또는 `torch.float16`으로 VRAM 절반 사용

### RAM crash (GPU OOM 아님)
"Your session crashed after using all available RAM" — GPU 에러 없이 커널 사망.
**Fix**: `from_pretrained(..., device_map="auto", torch_dtype=torch.float16, low_cpu_mem_usage=True)`

---

## CUDA / GPU Compatibility

### GPU architecture mismatch (Blackwell sm_120)
```
RuntimeError: CUDA error: no kernel image is available for execution on the device
```
**Fix**: A100 런타임 사용, 또는 torch nightly (cu128). `TORCH_CUDA_ARCH_LIST="12.0"` + 소스 빌드.

### CUDA driver version insufficient
```
RuntimeError: CUDA driver version is insufficient for CUDA runtime version
```
**Fix**: `nvidia-smi`로 드라이버 지원 CUDA 버전 확인 → 맞는 torch 설치.

### CUDA_HOME / nvcc not found
```
OSError: CUDA_HOME environment variable is not set
```
**Fix**:
```python
os.environ["CUDA_HOME"] = "/usr/local/cuda"
os.environ["PATH"] = "/usr/local/cuda/bin:" + os.environ["PATH"]
```

---

## Build / Install Issues

### flash-attn 빌드 실패/무한 대기
**Fix**: precompiled wheel 사용 또는 `ATTN_BACKEND=xformers`로 우회.

### xformers 버전 불일치
```
WARNING: xFormers was built for PyTorch 2.4.0+cu121 but found PyTorch 2.6.0+cu124
```
**Fix**: `pip install -U xformers --index-url https://download.pytorch.org/whl/cu124`

### spconv wheel 없음
```
ERROR: No matching distribution found for spconv-cu128
```
**Fix**: 사용 가능 CUDA 태그: cu114, cu118, cu120, cu121, cu124. cu128은 없음.

### Python 3.12 wheel 없음
```
ERROR: No matching distribution found for <package>==<version>
```
**Fix**: 런타임 롤백 (2025.07 = Python 3.11) 또는 condacolab로 Python 3.10/3.11 환경.

---

## Transformers v5.0 Breaking Changes (Colab 2025+)

### TF/JAX 백엔드 제거
```
ImportError: cannot import name 'TFAutoModel' from 'transformers'
```
**Fix**: `TFAutoModel` → `AutoModel` (PyTorch only)

### use_auth_token 제거
```
TypeError: from_pretrained() got an unexpected keyword argument 'use_auth_token'
```
**Fix**: `use_auth_token="hf_..."` → `token="hf_..."`

### load_in_8bit 제거
**Fix**: `load_in_8bit=True` → `quantization_config=BitsAndBytesConfig(load_in_8bit=True)`

---

## condacolab

### 커널 Python 전환 안 됨
`condacolab.check()` 통과하지만 `sys.executable` = `/usr/bin/python3.real`
**Root cause**: `check()`는 `sys.executable` 미검증. wrapper 활성화 안 되면 시스템 Python 유지.
**Fix**: `/usr/local/bin/python` 직접 확인 (0.1.x install prefix).

### Python 3.12 호환성
condacolab 0.1.10 + Colab 2025.10+ (Python 3.12) = pinning mismatch.
**Fix**: runtime 2025.07 (Python 3.11) 사용.

---

## Quick Diagnostic Table

| 증상 | 확인할 것 |
|------|-----------|
| `AttributeError: module 'numpy'` | NumPy 2.0 removed alias |
| `ImportError: _imaging` | Pillow .so mismatch → 런타임 재시작 |
| `CUDA out of memory` | `torch.no_grad()` 누락 / `loss.item()` |
| 커널 무응답 사망 | RAM OOM → `device_map="auto"` |
| `weights_only` 에러 | PyTorch 2.6+ → `weights_only=False` |
| `no kernel image` | GPU arch 불일치 → GPU/torch 버전 확인 |
| `CUDA_HOME not set` | `os.environ["CUDA_HOME"] = "/usr/local/cuda"` |
| 설치 OK but import 실패 | 런타임 재시작 (pre-loaded .so) |
| `No matching distribution` | Python 버전 너무 높음 → 런타임 롤백 |
