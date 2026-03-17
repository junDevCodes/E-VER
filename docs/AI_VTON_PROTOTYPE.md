# AI GPU 파이프라인 설계 문서

> **문서 버전**: 2.0
> **최종 갱신**: 2026-03-17
> **적용 범위**: T-Pose 정규화 → TRELLIS.2 3D 생성 → SAM3DBody 아바타 생성 → SwiftTry 비디오 VTON → FLUX.2 이미지 VTON → 백엔드 연동
> **운영 환경**: Google Colab (NVIDIA Blackwell 102GB / A100 80GB / RTX PRO 6000 96GB)

---

## 1. 개요

### 1.1 목적

본 문서는 Google Colab GPU 런타임에서 Gradio endpoint로 서빙되는 **전체 AI 파이프라인**의
기술 스택, 구현 방법, 데이터 흐름, 설계 결정사항을 기록한다.

v1.0은 의류 에셋 생성(T-Pose + TRELLIS.2)만 다루었으나, v2.0에서는 다음 파이프라인을 추가한다:
- **SAM 3D Body**: 전신 사진 → 개인화 리깅 3D 아바타(GLB) 생성
- **SwiftTry**: 비디오 기반 가상 시착 (사용자 비디오 + 의류 이미지 → 시착 결과 비디오)
- **FLUX.2 VTON**: 이미지 기반 가상 시착 + 사이즈 제어 (사용자 사진 + 의류 → 사이즈별 시착 이미지)

### 1.2 Colab GPU 파이프라인 전체 맵

```
┌─────────────────────────────────────────────────────────────────────┐
│                    Google Colab GPU 파이프라인                        │
│                                                                     │
│  ═══ 의류 에셋 생성 경로 (운영자 트리거, Post-Launch/internal) ═══    │
│                                                                     │
│  ┌──────────────┐     ┌──────────────┐     ┌──────────────┐        │
│  │ flux2-tpose  │────▶│  TRELLIS.2   │────▶│   Blender    │        │
│  │ T-Pose 정규화 │     │ Image-to-3D  │     │   후처리     │        │
│  │ /convert     │     │ Gradio API   │     │ (Colab 내)   │        │
│  └──────────────┘     └──────────────┘     └──────┬───────┘        │
│                                                    │ GLB            │
│  ═══ 바디 아바타 생성 경로 (운영자 트리거) ═══        │                │
│                                                    ▼                │
│  ┌──────────────┐                          ┌──────────────┐        │
│  │ SAM 3D Body  │─────────────────────────▶│  인프라 서버  │        │
│  │ 전신 사진 →   │        리깅 GLB           │  에셋 저장    │        │
│  │ 리깅 아바타   │                          └──────────────┘        │
│  └──────────────┘                                                   │
│                                                                     │
│  ═══ 가상 시착 경로 (소비자 요청 → 결과 직접 반환) ═══               │
│                                                                     │
│  ┌──────────────┐     ┌──────────────┐                              │
│  │ SwiftTry     │     │ FLUX.2 VTON  │                              │
│  │ 비디오 VTON   │     │ 이미지 VTON   │                              │
│  │ (전처리+추론) │     │ 사이즈 제어   │                              │
│  └──────┬───────┘     └──────┬───────┘                              │
│         │ MP4                │ PNG                                   │
│         └────────┬───────────┘                                      │
│                  ▼                                                   │
│         소비자 브라우저에 반환                                         │
└─────────────────────────────────────────────────────────────────────┘
```

### 1.3 Gradio Endpoint 요약

| 서비스 | Gradio API | 입력 | 출력 | VRAM | 소요 시간 |
|--------|-----------|------|------|------|----------|
| flux2-tpose | `/convert` | 정면+후면 의류 이미지 | T-Pose PNG 2장 + 로그 | ~35GB | 10~15초/장 |
| TRELLIS.2 | Gradio API | RGBA 단일 이미지 1장 | GLB with PBR | ≥24GB | 수십 초 |
| SAM 3D Body | Gradio API | 전신 사진 1장 | 리깅 GLB + 상태 텍스트 | ≥16GB | 30~50초 |
| SwiftTry | 전처리 + 추론 | 사용자 비디오 + 의류 이미지 | 시착 결과 MP4 | ~6GB (순차) | 수 분 |
| FLUX.2 VTON | 계획 중 | 사용자 사진 + 의류 이미지 | 사이즈별 시착 PNG | ~40GB | TBD |

### 1.4 런타임 인프라: AI OpenSource Harness

본 설계는 **AI OpenSource Harness** 기반의 Colab 런타임 운용 방식을 참고한다.

| 항목 | 설명 |
|------|------|
| 코드 관리 | YAML notebook manifest (`recipes/<name>/notebook_manifest.yaml`) |
| 노트북 생성 | `tools/generate_notebook.py` — YAML → `.ipynb` 자동 변환 |
| 문서화 | 레시피별 `docs/context.md` (아키텍처), `docs/plan.md` (목표), `docs/tasks.md` (체크리스트) |
| 컨텍스트 관리 | Claude Code hooks 기반 세션 관리, `scripts/make_context_pack.py` |
| 유효성 검증 | `scripts/smoke_test.py` — Python 구문 + 임포트 검증 |

**Colab 레시피 디렉토리 구조:**

```
[trellis2-work 리포지토리]
recipes/
├── flux2-tpose/               # T-Pose 정규화
│   ├── notebook_manifest.yaml
│   ├── recipe.yaml
│   └── docs/
├── trellis2/                  # Image-to-3D 메쉬 생성
│   ├── notebook_manifest.yaml
│   ├── recipe.yaml
│   └── docs/
├── flux2-vton/                # 이미지 VTON (계획 중)
│   ├── notebook_manifest.yaml
│   ├── recipe.yaml
│   └── docs/
└── swifttry/                  # 비디오 VTON
    ├── notebook_manifest.yaml
    ├── recipe.yaml
    ├── patches/
    └── docs/

[SAM3DBody 리포지토리]
recipes/
└── sam3d-body-avatar/         # 전신 사진 → 리깅 아바타
    ├── notebook_manifest.yaml
    ├── recipe.yaml
    └── docs/

[TPoseTest 리포지토리]
recipes/
├── flux2-tpose/               # T-Pose (별도 운용 인스턴스)
├── swifttry/                  # SwiftTry (별도 운용 인스턴스)
└── flux2-vton/                # VTON (별도 운용 인스턴스)
```

---

## 2. flux2-tpose: T-Pose 정규화

> 에셋 파이프라인 내 위치: `docs/ASSET_PIPELINE.md` Step 0.5 참조

### 2.1 목적

다양한 촬영 조건(플랫레이, 행거샷)의 단일 의류 사진을 **표준 T-Pose 이미지**로
변환하여 하류 3D 메쉬 생성(TRELLIS.2)의 입력 품질을 표준화한다.

**T-Pose 정규화가 필요한 이유:**
- 팔이 접히거나 몸에 붙은 사진 → TRELLIS.2가 소매와 몸통을 하나로 인식 → **소매가 몸통에 붙은 메쉬** 생성
- 소매가 붙은 메쉬 → 리깅 시 소매 본에 독립 웨이트 할당 불가 → **팔 움직임이 몸통과 뭉개짐**
- T-Pose로 양팔을 펼치면 소매/몸통 분리 → VRM 본 구조(T-Pose 기준)와 일치 → **정상 리깅 가능**

### 2.2 기술 스택

| 구성 요소 | 모델/라이브러리 | 사양 |
|-----------|----------------|------|
| 이미지 생성 | FLUX.2 Klein 9B (`black-forest-labs/FLUX.2-klein-9B`) | 9B 증류, bfloat16, `Flux2KleinPipeline` |
| VLM 분석 | Qwen2.5-VL-3B-Instruct (`Qwen/Qwen2.5-VL-3B-Instruct`) | 3B, bfloat16, SDPA attention |
| 파이프라인 | `diffusers` (git HEAD) | Flux2KleinPipeline 지원 |
| 텍스트 인코더 | Qwen3-8B (FLUX.2 내장) | CLIP이 아닌 151K 어휘, 512 토큰, 119개 언어 |
| 추론 최적화 | `torch.compile(mode="reduce-overhead")` | Blackwell GPU 가속 |
| VRAM | ~29GB (FLUX.2) + ~6GB (Qwen2.5-VL) = ~35GB | A100 80GB / Blackwell 102GB |

### 2.3 데이터 흐름

```
입력: 단일 의류 사진 (정면 + 후면 필수, 사람 착용샷 제외)
    │
    ▼
[Phase 1] VLM 분석 (Qwen2.5-VL-3B, 이미지당 3회 쿼리)
    │ ├── caption_garment(img) → "a black long-sleeve hooded jacket"
    │ ├── detect_orientation(img) → "front" / "back"
    │ └── detect_logo(img) → true / false
    │
    ▼
[Phase 2] 전처리
    │ └── 1536×1024 흰색 캔버스에 70% 채움 비율로 중앙 배치
    │     상의는 소매를 좌우로 최대한 펼친 T-pose 유사 배치 권장
    │     (배경 제거 불필요 — in-context conditioning이 처리)
    │
    ▼
[Phase 3] 조건부 프롬프트 생성 (Anchor-Delta 패턴)
    │ ├── 4분기: (정면/후면) × (로고 유/무)
    │ ├── 반소매 감지 → T-Pose 변환 스킵 (패스스루)
    │ ├── 후드 감지 → "laid flat behind neckline" 정규화 구문 추가
    │ └── 앵커: 직물/색상/넥라인/비율 유지
    │     델타: 양팔 수평 T-shape 펼침 지시
    │
    ▼
[Phase 4] In-Context Conditioned Generation
    │ └── pipe(prompt=..., image=[preprocessed], steps=8, guidance=2.5)
    │     정면/후면 독립 생성 (2단계 방식 시도 후 폐기)
    │
    ▼
출력: tpose_front.png + tpose_back.png (1536×1024, 흰색 배경)
```

### 2.4 핵심 설계 결정

| # | 결정 | 근거 | 시도 후 폐기된 대안 |
|---|------|------|-------------------|
| 1 | In-context conditioning | FLUX.2 Klein은 strength 파라미터 미지원, 시각 토큰으로 참조 이미지 전달 | 기존 img2img (strength 기반) |
| 2 | Anchor-Delta 프롬프트 패턴 | BFL 공식 권장, 변경/비변경 속성 분리로 형태 보존율 향상 | 단순 지시형 프롬프트 |
| 3 | 조건부 로고 프롬프트 | "keep same logos" 사용 시 무지 의류에 로고 환각 발생 | 로고 언급 없는 단일 프롬프트 |
| 4 | 독립 정면/후면 생성 | 2단계 방식(정면 → 후면 템플릿) 시 색상/소재 손실 | 정면 T-Pose를 후면의 형태 참조로 사용 |
| 5 | 반소매 패스스루 | 반소매는 소매 수평 확장 불필요 | 모든 의류 T-Pose 변환 |
| 6 | Florence-2 → Qwen2.5-VL 교체 | transformers 5.x `lm_head` 가중치 연결 버그 | Florence-2 (0.7B, 더 경량) |

### 2.5 알려진 제한사항

| # | 제한사항 | 영향 | 완화 방안 |
|---|---------|------|----------|
| 1 | 후드 상태 프롬프트 제어 불가 | 정면/후면 후드 불일치 → 3D 메쉬 불일치 | 후드 의류 별도 QA 필수 |
| 2 | 로고 위치/크기 미세 변화 | 브랜드 로고 정확도 제한 | 프로덕션에서 로고 텍스처 별도 처리 검토 |
| 3 | 8 스텝 생성 한계 | 복잡한 패턴(체크, 스트라이프)의 공간 정확도 한계 | 스텝 수 증가 (속도 트레이드오프) |

### 2.6 API 인터페이스

**Gradio Web UI + API** (`api_name="/convert"`):

| 파라미터 | 타입 | 기본값 | 설명 |
|---------|------|--------|------|
| `front_image` | Image | 필수 | 정면 의류 사진 |
| `back_image` | Image | 필수 | 후면 의류 사진 |
| `guidance` | float | 2.5 | Guidance scale (1~10) |
| `num_steps` | int | 8 | 추론 스텝 수 (4~50) |
| `seed` | int | 42 | 랜덤 시드 |
| `out_w` | int | 1536 | 출력 너비 (1024/1280/1536) |
| `out_h` | int | 1024 | 출력 높이 (768/1024) |

**반환값**: `(front_tpose: Image, back_tpose: Image, info: str)`

**호출 예시:**

```python
from gradio_client import Client
client = Client("https://xxxxx.gradio.live")
front, back, info = client.predict(
    front_image="front.jpg",
    back_image="back.jpg",
    guidance=2.5,
    num_steps=8,
    seed=42,
    out_w=1536,
    out_h=1024,
    api_name="/convert"
)
```

---

## 3. TRELLIS.2: Image-to-3D 메쉬 생성

> 에셋 파이프라인 내 위치: `docs/ASSET_PIPELINE.md` Step 1 참조

### 3.1 목적

TRELLIS.2 단계의 목표는 **single image → 3D GLB export** 경로를 Google Colab A100 환경에서 안정적으로 운영 가능한 endpoint 형태로 구성하는 것이다.

본 설계의 TRELLIS 입력 규격은 멀티뷰가 아니라 **RGBA 단일 이미지 1장**이다.
따라서 T-Pose 파이프라인이 출력하는 정면/후면 이미지 중, MVP의 shape 입력은 우선 **정면 T-Pose 1장**으로 해석해야 한다.
후면 이미지는 texture QA 또는 후처리 참조 데이터로 별도 보관한다.

### 3.2 기술 설계 반영 기준

| 항목 | 설계 기준 |
|------|------|
| 런타임 | Google Colab A100 |
| 입력 스키마 | RGBA 단일 이미지 1장 |
| 출력 포맷 | GLB with PBR |
| API 서빙 | Gradio endpoint |
| 백엔드 연동 | 동기식 proxy 호출 |

### 3.3 핵심 기술 스택

| 구성 요소 | 선택 |
|-----------|------|
| 파이프라인 | `Trellis2ImageTo3DPipeline` |
| 런타임 | Google Colab A100 + condacolab |
| Python | 3.11 |
| PyTorch | 2.6.0+cu124 |
| 필수 CUDA 확장 | nvdiffrast, CuMesh, FlexGEMM, o-voxel, spconv |
| attention 백엔드 | xformers shim + PyTorch SDPA |
| 입력 전처리 | `preprocess_image=False`, cutout/RGBA 직접 입력 |

### 3.4 Colab 환경 제약 및 해결

| 제약 | 해결 방법 |
|------|----------|
| 5개 네이티브 CUDA 확장 빌드 | condacolab으로 `/usr/local/`에 격리 환경 구성 |
| Colab 런타임 2025.10+ Python 3.12 충돌 | 런타임 2025.07 고정 (Python 3.11) |
| spconv 메쉬 아티팩트 ("intersected" dust) | `SPARSE_CONV_BACKEND=flex_gemm` 사용 |
| flash-attn 빌드 실패 | `ATTN_BACKEND=xformers` 우회 |
| HF gated 모델 (DINOv3) 접근 제한 | `HF_TOKEN` + Meta 라이선스 동의 필요 |

### 3.5 통합 해석

- 기술기획서 기준 MVP 연동 방식은 **백엔드가 Colab Gradio endpoint를 순차 호출하는 동기식 proxy 구조**다.
- T-Pose 정규화와 TRELLIS.2 3D 생성은 동일한 Colab + Gradio 인터페이스 계층으로 맞춘다.
- 관리자 워크플로는 사진 업로드 → T-Pose 변환 → TRELLIS.2 GLB 생성 → 후처리 결과 저장의 단일 요청 흐름으로 구성한다.

---

## 4. SAM 3D Body: 전신 사진 → 리깅 3D 아바타 생성

### 4.1 목적

사용자의 **전신 사진 1장**으로부터 개인화된 체형의 **리깅된 3D GLB 아바타**를 자동 생성한다.
기존 정적 바디 프리셋(12종 representative anchor)을 대체하거나 보완하여,
사용자 체형에 더 정확하게 맞는 의류 피팅을 가능하게 한다.

**기존 바디 프리셋 대비 장점:**
- 정적 프리셋 12종 → 사용자 고유 체형 반영
- 어깨너비, 허리, 힙 등 개인 체형 파라미터가 메쉬에 직접 반영
- 스켈레톤 + 스키닝 웨이트 포함 리깅 GLB 출력 → 그대로 시착에 사용 가능

### 4.2 기술 스택

| 구성 요소 | 모델/라이브러리 | 사양 |
|-----------|----------------|------|
| 체형 추론 | SAM 3D Body DINOv3 (`facebook/sam-3d-body-dinov3`) | Meta HMR 기반, gated 모델 |
| T-Pose 생성 | MHR TorchScript (`mhr_model.pt`) | shape_params → T-Pose 정점 |
| 리깅 + 익스포트 | Blender 4.2 LTS (헤드리스) | FBX 임포트 → 정점 오버라이드 → GLB 익스포트 |
| 스키닝 검증 | pygltflib | GLB skins/joints/weights 유효성 검증 |
| 런타임 | Google Colab A100 | VRAM 16GB+ (24GB 권장) |

### 4.3 데이터 흐름

```
입력: 전신 사진 1장 (정면, 서 있는 자세, 좋은 조명)
    │
    ▼
[Phase 1] SAM 3D Body 추론 (8~15초, A100)
    │ └── estimator.process_one_image(img)
    │     출력: shape_params (45차원), pred_vertices, body_pose_params, pred_keypoints_3d
    │
    ▼
[Phase 2] MHR T-Pose 생성 (TorchScript)
    │ └── mhr_model(shape_params, zero_pose, zero_expression)
    │     shape_params로 개인화된 T-Pose 정점 생성
    │
    ▼
[Phase 3] LOD FBX 매칭 + 정점 오버라이드
    │ ├── MHR assets에서 LOD FBX (lod0~lod6) 정점 수 프로빙
    │ ├── T-Pose 정점 수와 일치하는 LOD 선택
    │ └── 불일치 시 → 기본 FBX 형상 유지 (비개인화 폴백)
    │
    ▼
[Phase 4] Blender 헤드리스 GLB 익스포트
    │ ├── FBX 임포트 (아마추어 + 스키닝 웨이트 보존)
    │ ├── 메쉬 정점을 T-Pose 정점으로 오버라이드
    │ └── GLB 익스포트 (스켈레톤 + 스키닝 포함)
    │
    ▼
[Phase 5] 스키닝 검증 (pygltflib)
    │ ├── skins 존재 여부
    │ ├── joints 유효성
    │ ├── weights 할당 여부
    │ └── 실패 시 → avatar_unverified.glb로 플래그 처리
    │
    ▼
출력: rigged_avatar.glb (50~200KB, 스켈레톤 + 스키닝 포함)
```

### 4.4 폴백 전략

| 상황 | 폴백 처리 |
|------|----------|
| 인물 미검출 | 에러 반환: "No person detected. Use a clear full-body photo." |
| MHR TorchScript NaN/Inf 출력 | 에러 반환: "MHR output contains NaN/Inf. Try a different photo." |
| FBX 정점 수 불일치 | 비개인화 기본 FBX 형상으로 리깅 GLB 생성 (형상만 기본값) |
| Blender 스키닝 검증 실패 | `avatar_unverified.glb`로 이름 변경 + 경고 메시지 |
| Blender 익스포트 완전 실패 | trimesh 기반 정적(비리깅) GLB 폴백 |

### 4.5 핵심 설계 결정

| # | 결정 | 근거 |
|---|------|------|
| 1 | pymomentum-gpu 미사용 | Linux wheels 미제공, torch<2.9 비호환 → TorchScript mhr_model.pt 대체 |
| 2 | MHR v1.0.0 assets 직접 다운로드 | GitHub Release에서 assets.zip (FBX LOD0-6 + mhr_model.pt) |
| 3 | Blender 4.2 LTS portable | apt 버전 3.0은 numpy 미포함, 4.2 portable로 직접 설치 |
| 4 | `importlib.util.spec_from_file_location` 사용 | SAM 3D Body 내부 `notebook.utils`와 Jupyter `notebook` 패키지 충돌 우회 |
| 5 | LOD FBX 프로빙 | 정점 수 매칭으로 적절한 LOD 자동 선택 → 개인화 정확도 보장 |

### 4.6 Colab 환경 요구사항

| 항목 | 값 |
|------|-----|
| GPU | A100 40/80GB 또는 Blackwell 96GB |
| VRAM 최소 | 16GB (기능), 24GB (권장) |
| Python | 3.12 (Colab 2026.01) |
| 디스크 | 30GB (체크포인트 ~10GB + assets + 작업 공간) |
| HuggingFace | `facebook/sam-3d-body-dinov3` gated 모델 → 접근 승인 + HF_TOKEN 필요 |

### 4.7 API 인터페이스

**Gradio Web UI + API** (Cell M):

| 파라미터 | 타입 | 설명 |
|---------|------|------|
| `input_image` | Image (numpy.ndarray) | 전신 사진 (RGB, ~1000×1500px 이상 권장) |

**반환값**: `(output_file: str, output_status: str)`

- `output_file`: 생성된 GLB 파일 경로
- `output_status`: 진단 텍스트 (추론 시간, 정점 수, 관절 수, 스키닝 결과, 파일 크기)

**상태 텍스트 예시:**

```
Inference: 8.3s | Total: 42.1s
Vertices: 7432 | Joints: 53 | Skins: PASS
Method: personalized | Size: 128 KB
```

### 4.8 에셋 파이프라인 내 위치

```
┌─ 기존 경로: 정적 바디 프리셋 ─────────────────────────┐
│ assets/optimized/body-presets/body_{preset_id}.vrm    │
│ → 12종 representative anchor (성별×체형 조합)          │
└───────────────────────────────────────────────────────┘

┌─ 신규 경로: AI 개인화 아바타 ─────────────────────────┐
│ SAM 3D Body → 사용자 전신 사진 → 개인화 리깅 GLB      │
│ → 사용자별 고유 체형 반영, 정적 프리셋 대체/보완        │
└───────────────────────────────────────────────────────┘
```

---

## 5. SwiftTry: 비디오 기반 가상 시착

### 5.1 목적

사용자의 **비디오**에 선택한 **의류 이미지**를 입혀 시착 결과 비디오를 생성한다.
AAAI 2025 SwiftTry (VinAI Research) 모델을 Colab에 포팅하여 Gradio endpoint로 서빙한다.

### 5.2 기술 스택

| 구성 요소 | 모델/라이브러리 | 사양 |
|-----------|----------------|------|
| 포즈 추출 | DWPose (ONNX, YOLOX + Wholebody) | 134 키포인트 (18 body + 116 face/hand) |
| 마스크 생성 | SAM2 Image Predictor (`facebook/sam2.1-hiera-large`) | FP16, per-frame negative points 지원 |
| 소매 감지 | SegFormer (`mattmdjaga/segformer_b2_clothes`) | 1-shot 의류 소매 비율 분석 |
| 시착 추론 | SwiftTry (SD1.5 + MotionModules) | ReferenceUNet + DenoisingUNet, 25 DDIM 스텝 |
| 비디오 인코딩 | ffmpeg (H.264, CRF=18) | yuv420p, OpenCV + imageio |
| 런타임 | Google Colab (torch 2.9.0+cu126) | ~6GB VRAM (순차 실행) |

### 5.3 데이터 흐름

```
입력: 사용자 비디오 (.mp4) + 의류 이미지 (.png)
    │
    ▼
═══ [전처리 단계] ═══════════════════════════════════════
    │
    ▼
[H-2a] DWPose 포즈 추출
    │ ├── YOLOX 인물 검출 + Wholebody 포즈 추정
    │ └── 출력: pose_frames/{i:05d}.png (134 키포인트)
    │
    ▼
[H-2b] 의류 소매 감지 (SegFormer 1-shot)
    │ └── arm_ratio = 의류 팔 영역 / 의류 상체 영역
    │     < 5% → INCLUDE_ARMS = True (긴소매: 마스크에 팔 포함)
    │     ≥ 5% → INCLUDE_ARMS = False (반소매: 마스크에서 팔 제외)
    │
    ▼
[H-2c] SAM2 Image Predictor (프레임별 마스크)
    │ ├── Positive points: 목(1), 어깨(2,5), 몸통 중앙(50%, 75%)
    │ ├── Negative points: 코(0), 눈(14-15), 귀(16-17)
    │ │   + 반소매 시 손목(4,7)도 negative 추가
    │ └── 출력: raw_masks[i] (H×W 이진 마스크)
    │
    ▼
[H-2d] 마스크 후처리
    │ ├── 시간적 스무딩 (median window=3)
    │ ├── 구멍 채우기 (마스크 면적의 10% 이하)
    │ ├── 모폴로지 닫기 (선택)
    │ ├── 엣지 기반 팽창 (Canny edge barrier)
    │ ├── 인물 바운딩 박스 AND (배경 객체 제거)
    │ ├── 얼굴/머리카락 제외 (DWPose 타원 마스크)
    │ └── 최대 블롭 보존
    │
    ▼
[H-2e] ffmpeg 인코딩
    │ ├── videos_mask/{id}.mp4 (흰색 = 인페인트 영역)
    │ ├── videos_masked/{id}.mp4 (회색(128) 인페인트 영역)
    │ ├── videos_dwpose/{id}.mp4 (포즈 시각화)
    │ └── test_pairs.txt ("video.mp4 garment.png")
    │
    ▼
═══ [추론 단계] ═════════════════════════════════════════
    │
    ▼
[H-3a] TryOnController 파이프라인
    │ ├── SD1.5 + MotionModules 로드 (globals 기반 캐싱)
    │ ├── context_scheduler(context_frames=16, random_shift)
    │ ├── ShiftCaching (attention 캐시 최적화)
    │ ├── 25 DDIM 스텝, CFG 3.5, v-prediction, zero-SNR
    │ └── VAE decode
    │
    ▼
[H-3b] Repaint (마스크 외부 원본 블렌딩)
    │ ├── 마스크 이진화 (≥128 → 255, <128 → 0)
    │ ├── GaussianBlur(kernel_size=1) — 하드 엣지 유지
    │ └── result × mask + original × (1-mask)
    │
    ▼
출력: canvas/{video_name}-{garment_name}.mp4 (30fps, 384×512, H.264)
```

### 5.4 핵심 설계 결정

| # | 결정 | 근거 | 시도 후 폐기된 대안 |
|---|------|------|-------------------|
| 1 | SAM2 Image Predictor (per-frame) | negative points 지원 → 얼굴 제외 가능 | SAM2 Video Predictor (negative points 무시, GitHub Issue #695) |
| 2 | Repaint 이진화 + NEAREST 리사이즈 | H.264 압축이 마스크에 회색 경계 생성 → 이진화 필수 | 원본 마스크 직접 사용 (회색 아티팩트) |
| 3 | Colab 네이티브 torch 2.9 유지 | diffusers 0.24 패치로 호환, torch 재설치 불필요 | torch 재설치 + diffusers 0.36 (실패) |
| 4 | 의류 적응형 팔 포함/제외 | 긴소매→팔 포함, 반소매→팔 제외로 마스크 정확도 향상 | 고정 팔 포함/제외 |
| 5 | SegFormer → SAM2 전환 (마스크 v5) | SegFormer 허리선 불안정 → SAM2 1-shot이 더 정확 | SegFormer 단독, DWPose convex hull |

### 5.5 필수 패치 (Colab 호환성)

SwiftTry를 Colab 환경에서 실행하기 위해 diffusers 0.24→0.36 호환 패치가 필요하다:

| 패치 | 대상 | 설명 |
|------|------|------|
| CaptionProjection 이동 | diffusers | 임포트 경로 변경 대응 |
| AdaLayerNorm 이동 | diffusers | 임포트 경로 변경 대응 |
| ADDED_KV attention | diffusers | AttnProcessor2_0 호환 |
| DualTransformer | diffusers | API 변경 대응 |
| LoRA 호환 | diffusers | LoRA 로더 API 변경 대응 |

### 5.6 Repaint 파라미터 (성능 핵심)

| 파라미터 | 값 | 설명 |
|---------|-----|------|
| `REPAINT_KERNEL` | 1 | 하드 엣지 (가상 의류 경계 보존) |
| `REPAINT_BINARIZE` | True | **필수** — H.264 회색 경계 제거 |
| `MASK_RESIZE_NEAREST` | True | **필수** — BICUBIC 회색 아티팩트 방지 |
| `DILATION_ITER` | 3 | 마스크 팽창 반복 |
| `EDGE_DILATION` | True | Canny 엣지 기반 팽창 |
| `TEMPORAL_WINDOW` | 3 | 시간적 스무딩 윈도우 |

### 5.7 VRAM 사용량 (순차 실행 기준)

| 모델 | VRAM |
|------|------|
| DWPose (ONNX) | ~0.5GB |
| SAM2 hiera-large (FP16) | ~1.5GB |
| SegFormer | ~0.85GB |
| TryOnVideoPipeline (SD1.5 + MotionModules) | ~6.0GB |
| **순차 최대** | **~6.0GB** (전처리 모델 언로드 후 추론) |

---

## 6. FLUX.2 VTON: 이미지 기반 가상 시착 + 사이즈 제어

> **상태**: 설계 + 연구 단계. 파이프라인 D (Two-Pass Torso Warp)가 주 접근 방식.

### 6.1 목적

사용자 **정지 사진** 1장에 선택한 의류를 입혀, **사이즈별(M/L/XL/2XL) 시착 결과 이미지**를 생성한다.
FLUX.2 Klein 9B + VTON LoRA 기반이며, 사이즈 제어를 위한 마스크 기반 방향성 팽창을 적용한다.

### 6.2 기술 스택

| 구성 요소 | 모델/라이브러리 | 사양 |
|-----------|----------------|------|
| 베이스 모델 | FLUX.2 Klein 9B (`black-forest-labs/FLUX.2-klein-9B`) | 9B, 4-step 증류, bfloat16 |
| VTON LoRA | `fal/flux-klein-9b-virtual-tryon-lora` | Apache 2.0 |
| 텍스트 인코더 | Qwen3-8B-FP8 | FITSPEC v4 프롬프트 생성 |
| 의류 세그멘테이션 | SegFormer (`mattmdjaga/segformer_b2_clothes`) | label 4 (upper-clothes) |
| 런타임 | Google Colab A100-80GB | ~40GB VRAM |

### 6.3 파이프라인 D: Two-Pass Torso Warp

```
입력: 사용자 사진 + 의류 이미지 + 목표 사이즈(M/L/XL/2XL)
    │
    ▼
[Step 1] 의류 프리스케일링 (SV-VTON Dual-Factor)
    │ M(1.00x) → L(1.08x) → XL(1.15x) → 2XL(1.25x)
    │
    ▼
[Step 2] Pass 1 — 품질 VTON (M 베이스라인)
    │ └── Flux2KleinPipeline + VTON LoRA → 피팅된 결과
    │
    ▼
[Step 3] 의류 세그멘테이션
    │ └── SegFormer label 4 (upper-clothes) + 마스크 팽창
    │     얼굴(11), 팔(14,15) 보호
    │
    ▼
[Step 4] SiCo 방향성 팽창 (사이즈 제어 핵심)
    │ ├── 상단: 절대 확장 금지 (어깨 앵커)
    │ ├── 좌우: delta × 8px
    │ └── 하단: delta × 12px
    │ 스케일: M(0px) → L(+8/12px) → XL(+16/24px) → 2XL(+24/36px)
    │
    ▼
[Step 5] Pass 2 — 이미지 공간 합성
    │ ├── 기하학적 의류 확장 + Poisson MIXED_CLONE
    │ └── 추가 디퓨전 없음 (callback latent blending 4회 시도 후 폐기)
    │
    ▼
출력: 사이즈별 시착 이미지 (PNG)
```

### 6.4 FITSPEC 버전 이력

| 버전 | 접근 방식 | 결과 |
|------|----------|------|
| v1 | cm 절대값 직접 프롬프트 | 실패 — 약한 수치 조건화 |
| v2 | cm → 신체 랜드마크 큐 | 개선, 약한 제어력 |
| v3 | 패션 용어 하드코딩 | 정적 — 체형별 미대응 |
| **v4 (현재)** | **신체-의류 비율 기반 동적 프롬프트** | 체형별 적응, Qwen3 생성 |

**FITSPEC v4 입력:**
- 11개 신체 치수 (어깨너비, 가슴둘레, 허리둘레 등)
- 4개 의류 치수 (어깨너비, 가슴단면, 총장, 소매길이)
- 계산: `shoulder_ratio`, `chest_ease`, `length_ratio`, `sleeve_ratio`

### 6.5 핵심 설계 결정

| # | 결정 | 근거 |
|---|------|------|
| 1 | Klein 9B (Base 아님) | 더 나은 구도 보존 |
| 2 | 방향성 팽창 (균일 아님) | 균일 팽창은 "부유" 외관 발생 → 상단 앵커 + 좌우/하단 차등 |
| 3 | Callback latent blending 제거 | 4회 이터레이션 후 sigma/seam/halo 문제 지속 → Poisson 합성으로 전환 |
| 4 | Two-Pass (VTON + 합성 분리) | "이중 VTON" 과적합 방지, 원본 인물 보존 |

### 6.6 알려진 제한사항

| # | 제한사항 | 영향 | 현재 상태 |
|---|---------|------|----------|
| 1 | Callback latent blending 실패 | sigma/seam/halo 아티팩트 | Poisson 합성으로 대체 |
| 2 | 하의 VTON 미지원 | 상의만 처리 가능 | 향후 확장 예정 |
| 3 | ~40GB VRAM 요구 | A100-80GB 필수 | Klein 9B + LoRA + Qwen3 동시 적재 |

---

## 7. 단계별 역할 및 통합 경로

### 7.1 Colab 서비스별 역할

| 서비스 | 역할 | 호출 주체 | 결과 소비 |
|--------|------|----------|----------|
| flux2-tpose | 의류 사진 → T-Pose 표준화 | 운영자/내부 파이프라인 | TRELLIS.2 입력 |
| TRELLIS.2 | T-Pose → 3D GLB 메쉬 생성 | 운영자/내부 파이프라인 | Blender 후처리 입력 |
| SAM 3D Body | 전신 사진 → 리깅 아바타 GLB | 운영자/소비자 트리거 | WebAR 피팅 바디 |
| SwiftTry | 비디오 + 의류 → 시착 비디오 | 소비자 요청 | 브라우저 직접 표시 |
| FLUX.2 VTON | 사진 + 의류 → 사이즈별 시착 이미지 | 소비자 요청 | 브라우저 직접 표시 |

### 7.2 통합 데이터 흐름

```
[의류 에셋 생성 — 운영자/내부]
의류 원본 사진 ──▶ flux2-tpose ──▶ TRELLIS.2 ──▶ Blender ──▶ gltf-transform ──▶ CDN

[바디 아바타 생성 — 운영자/소비자]
전신 사진 ──▶ SAM 3D Body ──▶ 리깅 GLB ──▶ 에셋 스토리지 or 브라우저 직접 사용

[비디오 시착 — 소비자]
사용자 비디오 + 의류 이미지 ──▶ SwiftTry 전처리 ──▶ SwiftTry 추론 ──▶ 시착 MP4 반환

[이미지 시착 — 소비자]
사용자 사진 + 의류 이미지 + 사이즈 ──▶ FLUX.2 VTON ──▶ 사이즈별 시착 PNG 반환
```

### 7.3 MVP 기준 문서화 원칙

- 현재 문서는 **셀프호스트 큐 기반 비동기 파이프라인**이 아니라 **Colab + Gradio + 동기식 round-trip**을 MVP 기준으로 본다.
- `asset_status`는 별도 job 상태 스트림이 아니라 `pending/processing/ready/failed`의 최소 상태만 기록한다.
- 의류 실측 치수는 TRELLIS.2 직접 입력이 아니라 Blender 후처리의 스케일 보정/검수 기준으로 사용한다.
- 멀티뷰 입력은 Hunyuan fallback에서 이미 검증되었고, TRELLIS.2 주 경로는 현재 single-image recipe를 따른다.

### 7.4 향후 전환 포인트

| 항목 | 현재 문서 기준 MVP | 후속 전환 가능성 |
|------|-------------------|------------------|
| 런타임 | Google Colab A100 / Blackwell | 셀프호스트 GPU 서버 |
| API | Gradio endpoint 동기 호출 | FastAPI job queue / 내부 inference worker |
| 상태 알림 | 요청 중 로딩 UI | 별도 polling / SSE |
| TRELLIS 입력 | 정면 T-Pose 단일 이미지 | 향후 multi-view 또는 texture-aware 확장 |
| 바디 아바타 | SAM 3D Body 1장 입력 | 멀티뷰 또는 비디오 기반 체형 추출 |
| 비디오 VTON | SwiftTry (SD1.5 기반) | 차세대 비디오 생성 모델 전환 |
| 이미지 VTON | FLUX.2 + LoRA | 전용 VTON 파인튜닝 모델 |

---

## 8. 주요 실패 기록 및 교훈

| # | 서비스 | 시도 | 실패 원인 | 교훈 |
|---|--------|------|----------|------|
| 1 | flux2-tpose | Florence-2 VLM | transformers 5.x `lm_head` 버그 | 메이저 프레임워크 버전 업 시 모델 호환성 반드시 사전 검증 |
| 2 | flux2-tpose | 2단계 T-Pose (정면→후면 템플릿) | 색상/소재 정보 손실 | In-context conditioning은 시각 토큰 의존도가 매우 높음 |
| 3 | TRELLIS.2 | direct pip Colab 포팅 | C extension / Pillow / NumPy ABI 충돌 | 3D 계열은 isolated env + staged install이 사실상 필수 |
| 4 | 공통 | 입력·출력 계약 없이 모델만 먼저 붙이기 | 파이프라인 단계별 책임이 흐려짐 | endpoint 단위로 분리 설계 필수 |
| 5 | SwiftTry | SegFormer 단독 마스크 (v1-2) | 허리선 불안정, 30+ 파라미터 튜닝 필요 | SAM2 Image Predictor로 전환 |
| 6 | SwiftTry | SAM2 Video Predictor | negative points 무시 (얼굴 제외 불가) | Image Predictor per-frame이 정확 |
| 7 | SwiftTry | diffusers 0.36 직접 설치 | Colab 네이티브 torch와 충돌 | 패치 방식으로 0.24→0.36 호환 유지 |
| 8 | FLUX.2 VTON | Callback latent blending (4회 시도) | sigma/seam/halo 아티팩트 반복 | 이미지 공간 Poisson 합성으로 전환 |
| 9 | FLUX.2 VTON | FITSPEC v1-v3 (절대값/정적) | 체형별 미대응 | 비율 기반 동적 프롬프트 (v4) |
| 10 | SAM 3D Body | pymomentum-gpu 직접 사용 | Linux wheels 미제공, torch 비호환 | TorchScript mhr_model.pt 대체 |

---

## 부록 A: Colab 레시피별 의존성 요약

| 레시피 | Python | PyTorch | 핵심 패키지 | 특이사항 |
|--------|--------|---------|------------|---------|
| flux2-tpose | Colab 기본 | Colab 기본 | diffusers (git HEAD), transformers ≥5.0, gradio ≥5.0, accelerate ≥1.12 | Blackwell torch.compile 최적화 |
| trellis2 | 3.11 (conda) | 2.6.0+cu124 (conda) | xformers, nvdiffrast, CuMesh, FlexGEMM, spconv | condacolab 격리 환경 필수 |
| sam3d-body-avatar | 3.12 (Colab 기본) | 2.9.0+cu126 (Colab 기본) | pytorch-lightning, detectron2 @a1ce2f9, MoGe, trimesh, pygltflib | Blender 4.2 portable, networkx==3.2.1 |
| swifttry | Colab 기본 | 2.9.0+cu126 (Colab 기본) | diffusers 0.24+패치, sam2, onnxruntime-gpu, opencv | diffusers 호환 패치 5개 |
| flux2-vton | Colab 기본 | Colab 기본 | diffusers (git HEAD), peft ≥0.14, transformers ≥4.47 | A100-80GB VRAM 필요 |

## 부록 B: 단계별 참고 범위

| 단계 | 참고 범위 | 문서상 역할 |
|------|----------|-------------|
| T-Pose 정규화 | 입력 이미지 표준화 | 정면/후면 T-Pose 산출 |
| TRELLIS.2 생성 | Image-to-3D + PBR | GLB 결과물 생성 |
| SAM 3D Body | 전신 사진 → 리깅 아바타 | 개인화 바디 메쉬 생성 |
| SwiftTry | 비디오 가상 시착 | 시착 결과 비디오 생성 |
| FLUX.2 VTON | 이미지 가상 시착 | 사이즈별 시착 이미지 생성 |
| 백엔드 연동 | 동기식 요청/응답 | 결과 저장 및 API 응답 |
