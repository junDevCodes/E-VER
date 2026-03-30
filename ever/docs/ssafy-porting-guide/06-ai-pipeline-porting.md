# 06. AI Pipeline Porting

이 문서는 E-VER의 외부 GPU 파이프라인(Trellis, UniRig, Masking, VTON FLUX)을 실제 노트북과 backend 코드를 기준으로 정리한다. 이 파트는 포팅 난도가 가장 높다.

---

## 1. 전체 개요

현재 프로젝트의 3D/이미지 생성 계층은 backend 내부에서 연산하지 않는다. backend는 외부 GPU 서비스에 HTTP 요청을 보내고 결과를 받아 저장/노출하는 orchestrator 역할만 한다.

실제 구성:

- Trellis - Colab A100
- UniRig - Colab A100
- VTON FLUX - Colab A100
- Masking - 로컬 GPU 서버

backend는 `ever/backend/app/services/colab_api.py`를 공통 클라이언트로 사용한다.

---

## 2. 공통 HTTP 계약

### 2.1 문서 위치

- `docs/COLAB_HTTP_CONTRACT.md`

### 2.2 표준 계약

기본 계약:

- 인증: `X-API-Key`
- `GET /health`
- 비동기 submit endpoint
- `GET /tasks/{task_id}`
- `GET /tasks/{task_id}/result`

상태값:

- `queued`
- `waiting_gpu`
- `running`
- `completed`
- `failed`

### 2.3 backend 공통 클라이언트 동작

`colab_api.py`는 아래 순서를 수행한다.

1. `/health` 확인
2. submit request
3. `task_id` 획득
4. `/tasks/{task_id}` polling
5. 완료 시 파일 다운로드

추가 특징:

- `model_ready`가 명시적으로 `false`인 경우만 실패 처리
- submit은 `200` 또는 `202` 둘 다 허용
- 결과 다운로드는 `result.download_url` 우선, 없으면 `image_url`, 마지막 fallback으로 `/tasks/{task_id}/result`
- `service_instance_id`가 바뀌면 노트북 재시작으로 간주

---

## 3. 실제 오케스트레이션 구조

### 3.1 일반 3D 생성 경로

구현 파일: `ever/backend/app/services/pipeline.py`

실제 순서:

```text
image_path 존재 시:
  Trellis -> UniRig -> Masking

image_path 없고 GLB만 존재 시:
  UniRig -> Masking
```

### 3.2 카탈로그 고정모델 경로

구현 파일: `ever/backend/app/services/garment_catalog_pipeline.py`

실제 순서:

```text
VTON analyze -> size별 prompt 생성
-> size별 VTON generate
-> size별 Trellis
-> size별 UniRig
-> size별 Masking
```

### 3.3 재시도/실패 정책

- Trellis: 명시적 재시도 있음
- UniRig/Masking: stage 내부 재시도는 없고 scanner 재시도 예산에 의존
- Masking: fail-closed
- scanner: 실패/중단 상태 garment를 주기적으로 다시 시도

---

## 4. backend 설정 포인트

### 4.1 실제 환경변수

`backend/.env.example` 기준 주요 변수:

#### Trellis

- `TRELLIS_API_URL`
- `TRELLIS_API_KEY`
- `TRELLIS_SUBMIT_TIMEOUT_SECONDS`
- `TRELLIS_POLL_INTERVAL_SECONDS`
- `TRELLIS_TASK_TIMEOUT_SECONDS`
- `TRELLIS_DOWNLOAD_TIMEOUT_SECONDS`
- `TRELLIS_MAX_RETRIES`
- `TRELLIS_RETRY_BACKOFF_BASE_SECONDS`

#### UniRig

- `UNIRIG_API_URL`
- `UNIRIG_API_KEY`
- `UNIRIG_SUBMIT_TIMEOUT_SECONDS`
- `UNIRIG_POLL_INTERVAL_SECONDS`
- `UNIRIG_TASK_TIMEOUT_SECONDS`
- `UNIRIG_DOWNLOAD_TIMEOUT_SECONDS`
- `UNIRIG_CONCURRENCY_LIMIT`

#### Masking

- `MASKING_API_URL`
- `MASKING_API_KEY`
- `MASKING_SUBMIT_TIMEOUT_SECONDS`
- `MASKING_POLL_INTERVAL_SECONDS`
- `MASKING_TASK_TIMEOUT_SECONDS`
- `MASKING_DOWNLOAD_TIMEOUT_SECONDS`
- `MASKING_CONCURRENCY_LIMIT`

#### VTON FLUX

- `VTON_FLUX_API_URL`
- `VTON_FLUX_API_KEY`
- `VTON_FLUX_ANALYZE_TIMEOUT_SECONDS`
- `VTON_FLUX_SUBMIT_TIMEOUT_SECONDS`
- `VTON_FLUX_POLL_INTERVAL_SECONDS`
- `VTON_FLUX_TASK_TIMEOUT_SECONDS`
- `VTON_FLUX_DOWNLOAD_TIMEOUT_SECONDS`

### 4.2 실제 기본값

| 서비스 | submit | poll | task timeout | download |
| --- | --- | --- | --- | --- |
| Trellis | 30s | 5s | 300s | 300s |
| UniRig | 30s | 10s | 900s | 900s |
| Masking | 30s | 5s | 120s | 120s |
| VTON FLUX | 30s | 5s | 600s | 60s |

---

## 5. 서비스별 요약 표

| 서비스 | 위치 | 입력 | 출력 | 운영 위치 |
| --- | --- | --- | --- | --- |
| Trellis | `ever/colab/trellis2/trellis2.ipynb` | 이미지 | static GLB | Colab A100 |
| UniRig | `ever/colab/unirig/unirig.ipynb` | static GLB | rigged GLB | Colab A100 |
| Masking | `ever/backend/scripts/masking_server.py` | rigged GLB | masked GLB | 로컬 GPU |
| VTON FLUX | `ever/colab/vton-flux/vton-flux.ipynb` | person image + garment info | 착장 이미지 / 분석 결과 | Colab A100 |

---

## 6. Trellis 포팅

### 6.1 검증 파일

- `ever/colab/trellis2/trellis2.ipynb`
- `ever/colab/trellis2/recipe/docs/context.md`
- `ever/colab/trellis2/recipe/requirements_opt1.txt`
- `ever/colab/trellis2/recipe/recipe.yaml`

### 6.2 실행 전제

- Colab runtime `2025.07`
- Python `3.11`
- GPU `A100 40GB+` 권장
- HuggingFace gated model 접근 가능

### 6.3 노트북 핵심 순서

1. Cell B - condacolab 설치 -> 커널 재시작
2. Cell C - conda Python 검증 + torch 2.6.0/cu124 설치
3. Cell D - TRELLIS.2 clone, submodule init, 환경변수 설정
4. Cell E - native CUDA extension staged install
5. Cell F - spconv + xformers 설치
6. Cell G - HF login
7. Cell H - pipeline load
8. 마지막 API 셀 - FastAPI + ngrok 서버 실행

### 6.4 반드시 지켜야 하는 값

가장 중요한 값:

```text
SPARSE_CONV_BACKEND=flex_gemm
```

실제 context 문서와 노트북은 모두 `spconv`를 active backend로 쓸 경우 dust mesh가 생긴다고 명시한다.

### 6.5 필수 추가 작업

- `git submodule update --init --recursive`
- `nvidia-cusparselt-cu12` 설치
- `LD_LIBRARY_PATH`에 site-packages/nvidia lib 경로 추가
- `FLEX_GEMM_AUTOTUNE_CACHE_PATH` 설정

### 6.6 endpoint 실제 형태

- `POST /generate`
- `GET /tasks/{task_id}`
- `GET /tasks/{task_id}/result`

submit form field:

- `image`
- `seed`
- `randomize_seed`
- `steps`
- `ss_guidance`
- `slat_guidance`
- `tex_guidance`
- `decimation_target`
- `texture_size`
- `remesh`
- `remesh_band`
- `remesh_project`

### 6.7 코드에 남아 있는 하드코딩 값

- ngrok token
- reserved domain
- `API_KEY = "ever-pipeline-2026"`

운영 전 정리 필수.

---

## 7. UniRig 포팅

### 7.1 검증 파일

- `ever/colab/unirig/unirig.ipynb`
- `ever/colab/unirig/recipe/docs/context.md`
- `ever/colab/unirig/recipe/requirements_opt1.txt`
- `ever/colab/unirig/recipe/recipe.yaml`

### 7.2 실행 전제

- Colab runtime `2025.07`
- Python `3.11`
- torch 2.6.0+cu124
- `spconv-cu124`
- `bpy==4.2.0` 가능 환경

### 7.3 노트북 핵심 순서

1. Cell B - condacolab 설치 후 재시작
2. Cell C - conda Python 검증, torch 2.6.0, spconv, numpy 1.26.4
3. Cell D - UniRig clone, launch script patch, config patch, run.py patch, PyG wheel, bpy, flash-attn shim 설치
4. API 셀 - FastAPI + ngrok 실행

### 7.4 Hard blocker

| 항목 | 이유 |
| --- | --- |
| `bpy` | `extract.py` top-level import |
| `spconv` | PTv3 skinning stage 필요 |
| `torch_scatter`, `torch_cluster` | PyG wheel 필요 |
| flash-attn shim | upstream attention 구현 우회 필요 |

### 7.5 실제 코드 패치 포인트

노트북은 upstream UniRig repo에 직접 patch를 넣는다.

- launch script에서 bare `python` -> `${_UNIRIG_PYTHON}` 사용
- config `_attn_implementation: flash_attention_2` -> `eager`
- `run.py`에 `torch.serialization.add_safe_globals([Box])` 삽입
- fake `flash_attn` 패키지와 `.dist-info` 생성

즉 이 노트북은 단순 설치 노트북이 아니라, upstream 소스를 Colab runtime에 맞게 보정하는 포팅 스크립트에 가깝다.

### 7.6 처리 시간과 출력

context 문서 기준 A100에서 약 139초/GLB, 52-joint rigged GLB 생성으로 기록되어 있다.

### 7.7 실제 API 형태의 차이

submit 응답은 계약과 유사하지만, status 응답은 문서 계약보다 단순하다.

누락되는 대표 필드:

- `service_instance_id`
- `created_at`/`started_at`/`completed_at` ISO 형식 정보
- `result.download_url` 구조

따라서 backend `service_instance_id` restart detection은 UniRig에서 완전하게 작동하지 않을 수 있다.

---

## 8. Masking 포팅

### 8.1 검증 파일

- `ever/backend/scripts/masking_server.py`
- `ever/backend/scripts/clothing_mask_v4.py`

### 8.2 실제 운영 위치

이 서비스만 Colab이 아니라 로컬 GPU 머신에서 돌아간다.

### 8.3 실행 명령

```bash
cd ever/backend/scripts
python masking_server.py
python masking_server.py --no-ngrok
```

### 8.4 기본값

| 항목 | 실제 기본값 |
| --- | --- |
| 포트 | `7860` |
| API key | `ever-pipeline-2026` |
| task TTL | 21600초 (6시간) |
| 동시 실행 | `_gpu_lock`으로 1개 직렬화 |

### 8.5 알고리즘 요약

`clothing_mask_v4.py` 기준:

1. GLB 로드
2. 위치 기반 중복 정점 그룹핑
3. multi-view render
4. SegFormer semantic segmentation
5. label keep/hide voting
6. rig-aware prior 적용
7. alpha 포함 GLB 재작성

### 8.6 설치 주의

- `torch`는 반드시 CUDA 빌드여야 한다.
- `pyrender.OffscreenRenderer` 제약 때문에 main thread에서 동작한다.
- health 응답에서 GPU 이름과 VRAM 정보가 정상 노출되는지 확인해야 한다.

### 8.7 ngrok 이슈

reserved domain 충돌 시 `ERR_NGROK_334`가 날 수 있다. 기존 에이전트를 dashboard에서 내리거나 로컬 ngrok 프로세스를 정리해야 한다.

---

## 9. VTON FLUX 포팅

### 9.1 검증 파일

- `ever/colab/vton-flux/vton-flux.ipynb`
- `ever/colab/vton-flux/recipe/docs/context.md`
- `ever/colab/vton-flux/recipe/recipe.yaml`

### 9.2 역할

사용자/고정 모델 이미지와 의류 정보를 받아 착장 full-body 이미지를 생성한다.

카탈로그 파이프라인에서는 size별 착장 이미지 생성 단계로 사용된다.

### 9.3 주요 구성 모델

- Qwen2.5-VL-3B-Instruct
- FLUX.2-klein-base-9B
- InsightFace buffalo_l
- `inswapper_128.onnx`
- MediaPipe Pose Landmarker

### 9.4 노트북 핵심 순서

1. 패키지 설치
2. HF_TOKEN login
3. Qwen2.5-VL-3B load
4. MediaPipe Pose model load
5. FLUX.2-klein-base-9B load
6. face swapper load
7. FastAPI + ngrok server start

### 9.5 실제 endpoint

- `POST /analyze`
- `POST /generate`
- `GET /tasks/{task_id}`
- `GET /tasks/{task_id}/image`
- `POST /recognize`

### 9.6 실제 생성 파라미터

`generate_image()` 기준:

- `num_inference_steps=28`
- `guidance_scale=4.0`
- `height=1024`
- `width=768`

### 9.7 실제 계약 차이

문서 계약과 다른 부분:

1. `allow_origins=['*']` 사용
2. `POST /generate` 응답이 `{'task_id': tid}`만 반환
3. status 응답이 `image_url`을 사용
4. 결과 다운로드 endpoint가 `/tasks/{task_id}/image`

backend는 이 차이를 고려해 `image_url` fallback을 이미 구현해 두었다.

---

## 10. backend와 AI 서비스 연결 검증

### 10.1 backend `.env` 예시

```dotenv
TRELLIS_API_URL=https://your-trellis.example.com
TRELLIS_API_KEY=your-key
UNIRIG_API_URL=https://your-unirig.example.com
UNIRIG_API_KEY=your-key
MASKING_API_URL=https://your-masking.example.com
MASKING_API_KEY=your-key
VTON_FLUX_API_URL=https://your-vton.example.com
VTON_FLUX_API_KEY=your-key
```

### 10.2 health 확인

```bash
curl http://localhost/api/v1/internal/dependencies/health
```

### 10.3 generate-3d 기능 켜기

```dotenv
INTERNAL_GENERATE_3D_ENABLED=true
```

### 10.4 카탈로그 파이프라인 기능 켜기

```dotenv
CATALOG_FIXED_MODEL_PIPELINE_ENABLED=true
```

---

## 11. 실제 문제 포인트 정리

### 11.1 Trellis dust mesh

원인: `SPARSE_CONV_BACKEND=spconv`

해결: `flex_gemm` 강제

### 11.2 UniRig에서 `bpy` 설치 실패

원인: Colab wheel 미호환 또는 Python 버전 불일치

해결: runtime 2025.07 / Python 3.11 유지, `bpy==4.2.0` 우선 시도

### 11.3 VTON에서 HF_TOKEN 문제

증상: FLUX 또는 Qwen 모델 로드 실패

해결: HF login 및 gated model 라이선스 확인

### 11.4 Masking에서 GPU 미탐지

증상: `/health` 응답 GPU `none`

해결: CUDA torch 재설치, `python -c "import torch; print(torch.version.cuda)"` 확인

---

## 12. 인수인계 체크리스트

- [ ] Trellis notebook 기동 성공
- [ ] UniRig notebook 기동 성공
- [ ] Masking server 기동 성공
- [ ] 필요 시 VTON FLUX notebook 기동 성공
- [ ] backend health aggregator에서 expected status 확인
- [ ] 하드코딩 secret 교체 완료

---

## 13. 다음 단계

- nginx/monitoring/jenkins: `07-monitoring-nginx-cicd.md`
- 운영 배포: `08-production-deployment.md`
