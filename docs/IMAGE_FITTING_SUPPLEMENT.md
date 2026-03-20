# 2D 이미지 기반 가상 시착 보충 기획서

> **문서 버전**: 1.1
> **작성일**: 2026-03-16
> **상위 문서**: `FINAL_PLANNING_DOCUMENT.md`
> **상세 설계**: `IMAGE_PIPELINE.md` (전체 파이프라인), `AI_VTON_PROTOTYPE.md` (에셋 전처리)
> **프로토타입 노트북**: `outputs/notebooks/clothing-fit-ratio.ipynb` (36셀)
> **레시피**: `recipes/clothing-fit-ratio/`
> **문서 성격**: 최종기획서 3.2절 "미포함 범위"로 분류된 2D 이미지 시착 기능의 보충 기획. Post-MVP 실험 트랙으로 관리하되, 본편 WebAR과 카탈로그/의류 데이터를 공유하며 `image_fit_status = 'available'`인 상품은 3D 시착 화면의 보조 패널/탭으로도 노출할 수 있다.

---

## 목차

1. [개요 및 포지셔닝](#1-개요-및-포지셔닝)
2. [3D WebAR과의 관계](#2-3d-webar과의-관계)
3. [사용자 흐름](#3-사용자-흐름)
4. [파이프라인 아키텍처](#4-파이프라인-아키텍처)
5. [기술 스택](#5-기술-스택)
6. [의류 인식 — Fashionpedia 온톨로지](#6-의류-인식--fashionpedia-온톨로지)
7. [신체 치수 추정](#7-신체-치수-추정)
8. [Ease 기반 핏 분석](#8-ease-기반-핏-분석)
9. [레이어링 시스템](#9-레이어링-시스템)
10. [이미지 생성 — FLUX.2-klein-9B](#10-이미지-생성--flux2-klein-9b)
11. [의류 데이터 흐름](#11-의류-데이터-흐름)
12. [데이터 모델 (ERD 확장)](#12-데이터-모델-erd-확장)
13. [입출력 규격](#13-입출력-규격)
14. [엣지 케이스 (60건)](#14-엣지-케이스-60건)
15. [핵심 설계 결정](#15-핵심-설계-결정)
16. [알려진 제한사항](#16-알려진-제한사항)
17. [마일스톤 및 진행 현황](#17-마일스톤-및-진행-현황)
18. [용어 정의 (추가분)](#18-용어-정의-추가분)
19. [참고문헌](#19-참고문헌)

---

## 1. 개요 및 포지셔닝

### 1.1 목적

본 기능은 사용자가 **전신 사진 1장만 업로드**하면, 카탈로그에서 선택한 의류에 대해 **AI가 체형을 추정하여 핏을 분석**한 뒤, **FLUX.2-klein-9B로 2D 가상 착장 이미지를 생성**하는 기능이다. 3D 에셋 없이도 의류 시착 경험을 제공할 수 있어, 3D 에셋 생성이 어려운 의류에 대한 보완 경로로 활용한다.

### 1.2 포지셔닝

| 구분 | 내용 |
|------|------|
| 트랙 | Post-MVP 실험 트랙 (본편 WebAR Launch와 분리) |
| 우선순위 | P2 (시간 허용 시 구현) |
| 독립 KPI | 본편 WebAR과 별도 KPI, 별도 동의 문구, 별도 보관 정책 |
| 프라이버시 | 전신 사진은 서버에 업로드됨 → 별도 개인정보 동의 필수. 본편 WebAR(카메라 영상 서버 전송 금지)과 정책 상이 |

### 1.3 본편 WebAR에 해당 기능이 필요한 이유

1. **3D 에셋 커버리지 한계**: 모든 의류에 대해 3D GLB 에셋을 사전 제작할 수 없음. 3D 에셋 `asset_status = failed` 또는 `pending`인 의류에 대한 시착 대안
2. **에셋 제작 비용**: TRELLIS.2 + Blender 후처리 파이프라인은 의류당 수 분~수십 분 소요. 2D 이미지 생성은 수 초
3. **의류 타입 한계**: 패턴이 복잡하거나 투명 소재 등 3D 메쉬로 표현이 어려운 의류
4. **사용자 접근성**: 3D AR은 카메라+WebGL 필수이나, 2D 이미지는 사진 1장으로 어디서든 이용 가능

---

## 2. 3D WebAR과의 관계

### 2.1 비교

| 비교 항목 | 3D WebAR 시착 (본편) | 2D 이미지 시착 (본 문서) |
|-----------|---------------------|------------------------|
| **시착 방식** | 실시간 카메라 + 3D 오버레이 | 전신 사진 + AI 이미지 생성 |
| **핵심 모델** | MediaPipe Pose + Three.js + MHR 126본 GLB (SAM3DBody). **[설계 변경]** VRM 13본 → MHR 126본, `@pixiv/three-vrm` 사용 안 함 | FLUX.2-klein-9B + Qwen2.5-VL-3B |
| **에셋 의존** | 3D GLB 에셋 필수 (`asset_status = ready`) | 의류 사진 + 사이즈 차트만 필요 |
| **핏 분석** | 메쉬 치수 vs 신체 치수 (실시간) | Ease 기반 실루엣 분석 (1회성) |
| **렌더링** | 30fps+ 실시간 | 1장 생성에 수 초 (GPU 서버) |
| **처리 위치** | 클라이언트 사이드 (브라우저) | 서버 사이드 (Colab GPU / 전용 GPU) |
| **프라이버시** | 카메라 영상 서버 전송 금지 | 전신 사진 서버 업로드 필요 → 별도 동의 |
| **의류 데이터** | 업체가 직접 업로드 | 쇼핑몰(무신사 등)에서 사전 제공 (동일 DB 공유 가능) |

### 2.2 데이터 공유 구조

```
                    ┌──────────────────┐
                    │     garments     │  ← 공유: 의류 기본 정보
                    │  garment_images  │  ← 공유: 의류 사진
                    │  garment_sizes   │  ← 공유: 사이즈별 실측 치수
                    └────────┬─────────┘
                             │
              ┌──────────────┼──────────────┐
              │              │              │
     ┌────────▼────────┐     │    ┌─────────▼──────────┐
     │ 3D WebAR 전용   │     │    │ 2D 이미지 전용      │
     │                 │     │    │                     │
     │ garment_variants│     │    │ garment_attributes  │
     │ (색상, 3D 모델) │     │    │ (Fashionpedia 속성) │
     │                 │     │    │                     │
     │ fitting_sessions│     │    │ image_fitting_      │
     │ (실시간 AR 세션)│     │    │ sessions (2D 세션)  │
     │                 │     │    │                     │
     │ body_measurements│    │    │ image_fit_analyses  │
     │ fit_evaluations │     │    │ (Ease 핏 분석)      │
     └─────────────────┘     │    └─────────────────────┘
                             │
                    garments.image_fit_status
                    (none / available / disabled)
```

### 2.3 시착 경로 결정 로직

```
사용자가 카탈로그에서 의류 선택
    │
    ├── garments.asset_status = 'ready'
    │   └── 3D WebAR 시착 (기본 경로)
    │       └── 추가: "2D 이미지로도 보기" 보조 패널/탭 제공 (image_fit_status = 'available'일 때)
    │
    ├── garments.asset_status != 'ready' AND image_fit_status = 'available'
    │   └── 2D 이미지 시착 (폴백 경로)
    │
    └── 둘 다 불가
        └── 카탈로그 조회만 (시착 불가 안내)
```

---

## 3. 사용자 흐름

### 3.1 프로덕션 흐름

```
사용자
  │
  1. 카탈로그에서 의류를 선택한다
  │   └── DB에서 의류 사진 + 사이즈 차트 + Fashionpedia 속성 로드
  │
  2. "2D 이미지 시착" 버튼을 누른다
  │
  3. 전신 사진을 업로드한다 (정면 필수, 측면 선택)
  │   └── Gate 1: 사람 감지 + 전신 확인 + 포즈 판정
  │   └── Phase 1-B: 현재 착장 자동 인식 → 레이어 state 초기화
  │
  4. 키(cm) + 성별을 입력한다 (몸무게는 선택)
  │   └── Phase 2: 신체 치수 추정 (길이=관절점, 둘레=실루엣+통계)
  │
  5. 사이즈를 선택한다 (S/M/L...) — 미선택 시 전 사이즈 분석
  │   └── Phase 3: Ease 기반 핏 분석 → 부위별 핏 라벨 + 착용 가능 판정
  │
  6. 착장 모드를 선택한다 (새로 입히기 / 겉옷으로 / 속옷으로)
  │   └── 레이어링 7개 규칙 검증
  │
  7. 핏 분석 결과를 확인한다
  │   └── 부위별 ease(cm), 핏 라벨, 착용 가능 여부
  │
  8. AI가 착장 이미지를 생성한다
  │   └── Phase 4: Fashionpedia 속성 → 프롬프트 → FLUX.2-klein-9B
  │   └── Face Swap: InsightFace로 원본 얼굴 합성 (yaw > 30° 시 skip)
  │
  9. 사이즈별 착장 이미지 + 핏 분석 결과를 비교한다
```

### 3.2 사용자 입력 요약

| 입력 | 필수 | 용도 |
|------|------|------|
| 상품 선택 (카탈로그) | 필수 | DB에서 의류 사진 + 사이즈 차트 + 속성 로드 |
| 전신 사진 (정면) | 필수 | Gate 1 검증 + 착장 인식 + 실루엣 측정 + FLUX 참조 |
| 측면 사진 | 선택 | 둘레 정확도 향상 (MAE ~1-2cm vs 정면만 ~2-3cm) |
| 키 (cm) | 필수 | 전체 비율 anchor (픽셀 → cm 변환) |
| 성별 | 필수 | 체형 비율 참조 (남/여) |
| 몸무게 (kg) | 선택 | 실루엣 측정 보정 참고 |
| 사이즈 선택 (S/M/L...) | 선택 | 특정 사이즈만 분석 (미선택 시 전 사이즈) |
| 착장 모드 | 선택 | 겉옷으로 / 속옷으로 / 새로 입히기 |

> **핵심**: 사용자는 **의류 사진을 직접 업로드하지 않는다**. 의류 데이터는 쇼핑몰에서 사전 제공받아 DB에 적재되어 있으며, 사용자는 카탈로그에서 선택만 한다.

---

## 4. 파이프라인 아키텍처

### 4.1 전체 파이프라인

```
사용자 입력 (전신 사진 + 키/성별 + 상품 선택)
    │
    ▼
[Gate 1] 전신 사진 검증 (MediaPipe Pose)
    │ G1-1 사람 감지 + G1-2 전신 확인 + G1-3 포즈 판정
    │
    ▼
[Phase 1-B] 현재 착장 인식 (Qwen2.5-VL-3B)
    │ 전신 사진 → 착용 의류 자동 감지 → 레이어 state 초기화
    │
    ▼
[Phase 2] 신체 치수 추정 (클라이언트 사이드)
    │ 길이 부위: MediaPipe 관절점 (전신 사진)
    │ 둘레 부위: 실루엣 기반 근사치 측정 + 측면 인식 직접 측정
    │
    ▼
[Phase 3] Ease 기반 핏 분석
    │ DB 적재 사이즈 차트 치수 vs 추정 신체 치수
    │ ease = 옷 치수 - 신체 치수 (cm)
    │ 카테고리별 ease 범위로 착용 가능 판정 + 핏 라벨 출력
    │
    ▼
[Phase 4] 프롬프트 생성 + FLUX.2-klein-9B 이미지 생성
    │ Fashionpedia 속성 → 자연어 프롬프트
    │ 전신 사진 + 쇼핑몰 의류 사진을 참조 이미지로 전달
    │ 착용 가능 사이즈별 이미지 생성
    │
    ▼
[Face Swap] InsightFace (buffalo_l + inswapper_128)
    │ 생성 이미지의 얼굴을 원본 전신 사진의 얼굴로 교체
    │ yaw > 30° → skip (측면 얼굴 시 생략)
    │
    ▼
[GT 신뢰도 라벨] → [DB 저장]
    │
    ▼
출력: 사이즈별 가상 착장 이미지 (1024×768) + 부위별 핏 분석 결과
```

### 4.2 의류 데이터 사전 적재 (상품 등록 시 1회)

```
쇼핑몰 (무신사 등)
  │ 의류 사진 + 제품별 사이즈 차트 제공
  ▼
서버 DB 적재
  ├── garment_images: 의류 사진 저장 (정면/후면/디테일)
  ├── garment_sizes: 사이즈 차트 저장 (S: 가슴98, 어깨44 / M: 가슴104, 어깨46 / ...)
  └── garment_attributes: Qwen2.5-VL-3B 자동 인식 → 카테고리 + 속성 캐싱
```

### 4.3 Phase별 처리 위치

| Phase | 처리 위치 | 이유 |
|-------|----------|------|
| Gate 1 (전신 검증) | 클라이언트 | MediaPipe WASM이 브라우저에서 실행 |
| Phase 1-B (착장 인식) | 서버 (GPU) | Qwen2.5-VL-3B 추론 |
| Phase 2 (신체 추정) | 클라이언트 | MediaPipe 관절점 + 실루엣은 브라우저에서 처리, 프라이버시 보호 |
| Phase 3 (핏 분석) | 서버 or 클라이언트 | DB 사이즈 차트 조회 필요하나, 로직 자체는 경량 |
| Phase 4 (이미지 생성) | 서버 (GPU) | FLUX.2-klein-9B ~29GB VRAM 필요 |

---

## 5. 기술 스택

### 5.1 모델 구성

| 모델 | 역할 | 파라미터 | VRAM | 정밀도 |
|------|------|---------|------|--------|
| **Qwen2.5-VL-3B-Instruct** | 의류 인식 (카테고리/닉네임/속성) + 착장 인식 | 3B | ~6-7GB (float16) | float16 |
| **FLUX.2-klein-base-9B** | 텍스트+이미지 → 착장 이미지 생성 | 9B | ~29GB | bfloat16 |
| **MediaPipe Pose Landmarker** | 전신 관절점 추출 (33 키포인트) + 실루엣 추출 | — | CPU/WASM | — |
| **InsightFace buffalo_l + inswapper_128** | 얼굴 합성 (Face Swap) | — | ~1GB | — |

> **총 VRAM**: ~37GB (Qwen2.5-VL ~7GB + FLUX ~29GB + InsightFace ~1GB). A100 80GB에서 여유 충분.

### 5.2 핵심 의존성

| 패키지 | 버전 | 용도 |
|--------|------|------|
| `diffusers` | git HEAD | `Flux2KleinPipeline` (Colab stock에 미포함) |
| `transformers` | ≥5.0 | `Qwen2_5_VLForConditionalGeneration` |
| `accelerate` | ≥1.12 | 모델 device_map |
| `mediapipe` | latest | Pose Landmarker Tasks API |
| `qwen-vl-utils` | latest | VLM 이미지 전처리 |
| `sentencepiece` | latest | Qwen3 토크나이저 |

### 5.3 라이선스

| 모델 | 라이선스 | 상업 이용 |
|------|---------|----------|
| Qwen2.5-VL-3B-Instruct | Apache 2.0 | O |
| FLUX.2-klein-base-9B | 확인 필요 (BFL 라이선스) | 확인 필요 |
| MediaPipe Pose Landmarker | Apache 2.0 | O |
| InsightFace buffalo_l + inswapper_128 | 비상업 (학술용) | 확인 필요 |

### 5.4 런타임 환경

| 항목 | 요구사항 |
|------|---------|
| GPU | A100 80GB (전 Phase 단일 GPU) |
| Python | 3.12 (Colab 2026.01) |
| 디스크 | 40GB+ (모델 다운로드) |

---

## 6. 의류 인식 — Fashionpedia 온톨로지

### 6.1 표준

본 파이프라인은 임의 분류가 아닌, 패션 전문가가 구축한 **Fashionpedia 온톨로지** (Jia et al., ECCV 2020)를 표준으로 사용한다.

- 27 메인 의류 카테고리 + 19 부위
- 294 속성 (9 super-categories)
- 113 닉네임 (세부 의류명)

### 6.2 핏 분석 대상 카테고리 (13종)

| 대분류 | ID | 카테고리 | 핵심 측정 부위 |
|--------|-----|----------|---------------|
| **Upperbody** | 0 | shirt, blouse | shoulder, chest, sleeve, length, neck |
| | 1 | top, t-shirt, sweatshirt | shoulder, chest, sleeve, length |
| | 2 | sweater | shoulder, chest, sleeve, length |
| | 3 | cardigan | shoulder, chest, sleeve, length |
| | 4 | jacket | shoulder, chest, sleeve, length |
| | 5 | vest | shoulder, chest, length |
| **Lowerbody** | 6 | pants | waist, hip, thigh, rise, outseam, hem |
| | 7 | shorts | waist, hip, thigh, rise, outseam, hem |
| | 8 | skirt | waist, hip, outseam |
| **Wholebody** | 9 | coat | shoulder, chest, sleeve, length |
| | 10 | dress | shoulder, chest, waist, sleeve, length |
| | 11 | jumpsuit | shoulder, chest, waist, hip, sleeve, length |
| | 12 | cape | chest, length |

> ID 13~26 (glasses, hat, glove, watch, belt, shoe, bag, scarf, umbrella 등)은 핏 분석에서 **차단**된다.

### 6.3 핵심 속성

| Super-category | 속성 수 | Ratio/Ease 매핑 용도 |
|----------------|---------|---------------------|
| **Silhouette** (26) | tight fit, regular fit, loose fit, oversized 등 | 핏 라벨로 직접 사용 |
| **Length** (15) | sleeveless, short, elbow-length, wrist-length 등 | 길이 라벨로 직접 사용 |
| **Waistline** (7) | high waist, normal waist, low waist 등 | 허리 위치 라벨 |
| **Neckline** (25) | crew neck, v-neck, turtle neck 등 | 프롬프트 생성용 |
| **Opening** (10) | zip-up, double breasted, no opening 등 | 프롬프트 생성용 |
| **Textile Pattern** (24) | plain, stripe, check, floral 등 | 프롬프트 생성용 |
| **Nickname** (113) | bomber jacket, puffer coat, jeans, hoodie 등 | 세부 의류 타입 특정 |

### 6.4 인식 모델

| 후보 | 장점 | 단점 | 채택 |
|------|------|------|------|
| Fashionpedia 학습 모델 (Mask R-CNN) | 카테고리+부위+속성 동시 추출 | 모델 크기, VRAM | — |
| FashionCLIP zero-shot | 가벼움, 추가 학습 불필요 | 속성 정확도 낮음 | X (초기 시도 후 폐기) |
| **Qwen2.5-VL-3B-Instruct (채택)** | JSON 구조화 출력, 핏 시각 추론, 단일 프롬프트 다중 속성 | ~6-7GB VRAM (float16) | **O** |

> **인식 프로세스** (상품 등록 시 자동 실행):
> 1. 카테고리 분류 (27종 중 top-3)
> 2. 핏 분석 대상 필터 (ID 0~12만 허용)
> 3. 닉네임 세부 분류 (카테고리 내 113종 중 top-3)
> 4. 속성 추출 (neckline, opening, pattern, silhouette, color)

---

## 7. 신체 치수 추정

### 7.1 이중 추정 전략

전신 사진에서 신체 치수를 추정하는 근본적 한계(옷 두께, 2D→3D 변환 모호성)를 고려하여, 부위 특성에 따라 추정 방식을 분리한다.

| 부위 분류 | 추정 방식 | 근거 |
|----------|----------|------|
| **길이 부위** (팔, 상체, 다리) | MediaPipe 관절점 → 키(cm) anchor로 cm 변환 | 옷 입어도 관절점은 추출 가능 |
| **둘레 부위** (가슴, 허리, 엉덩이, 어깨) | 실루엣 기반 근사치 측정 + 측면 인식 직접 측정 | 정면/측면 실루엣 폭으로 둘레 추정 |

### 7.2 실루엣 기반 둘레 추정

```
측정 방식:
1. 실루엣 추출: MediaPipe Segmentation으로 인체 외곽선 검출
2. 정면 폭 측정: 각 부위(가슴, 허리, 엉덩이)에서 실루엣 좌우 경계 간 픽셀 폭
3. 키 anchor 변환: 픽셀 → cm (전신 높이 픽셀 = 키 cm)
4. 둘레 추정:
   - 정면만: 타원 근사 — circumference ≈ π × √(2 × (a² + b²)), b = a × 0.75
   - 정면+측면: 직접 측정 — circumference ≈ π × √(2 × (a² + b²)), b = 측면 실측
```

### 7.3 Ramanujan II 타원 둘레 공식

인체 단면은 원이 아닌 타원에 가까우므로, Ramanujan II 근사식으로 둘레를 계산한다. 본편 WebAR(`AR_BODY_TRACKING.md`)과 동일한 공식을 사용하여 일관성을 확보한다.

```
C ≈ π(a + b)(1 + 3h / (10 + √(4 - 3h)))
h = ((a - b) / (a + b))²

a = 정면 반폭 (front_width_cm / 2)
b = 측면 반폭 (side_depth_cm / 2, 미제공 시 a × 0.75)
```

```python
import math

def estimate_circumference(front_width_cm, side_depth_cm=None):
    """실루엣 기반 둘레 추정 (Ramanujan II)"""
    a = front_width_cm / 2  # 정면 반폭
    if side_depth_cm is not None:
        b = side_depth_cm / 2  # 측면 반폭 (직접 측정)
    else:
        b = a * 0.75  # 측면 미제공 시 근사 비율 적용
    # Ramanujan II 타원 둘레 근사
    h = ((a - b) ** 2) / ((a + b) ** 2)
    circumference = math.pi * (a + b) * (1 + 3 * h / (10 + math.sqrt(4 - 3 * h)))
    return circumference
```

> **depth ratio 0.75 근거**: 인체 단면의 정면 폭 대 측면 깊이 비율은 체형에 따라 0.65~0.85 범위이며, 0.75는 중앙값 근사 (ANSUR II anthropometric data). 측면 사진이 제공되면 이 근사를 bypass하여 직접 측정한다.

### 7.4 측정 경로 (본편 WebAR과 정렬)

본편 WebAR의 `AR_BODY_TRACKING.md`와 동일한 측정 경로 체계를 따른다:

| 경로 | canonical 이름 | 정확도 등급 | 둘레 계산 | 비고 |
|------|---------------|-----------|----------|------|
| **Path 1** | `silhouette_depth` | premium (±1cm) | 실루엣 폭 + Depth 기반 측면 → Ramanujan II | 향후 확장용 reserved path |
| **Path 2** | `silhouette_side` | standard (±2cm) | 실루엣 폭 + 측면 사진 → Ramanujan II | **2D 파이프라인 기본 경로** |
| **Path 3** | `silhouette_front` | estimate (±3cm) | 실루엣 폭 + depth ratio 0.75 근사 → Ramanujan II | 측면 사진 미제공 시 |
| **Path 4** | `user_input` | standard 또는 estimate | 사용자 직접 입력 | 구조화된 치수 입력 시 standard, 부분 입력/보조 입력 시 estimate |

> **본편 WebAR과의 차이**: 본편은 실시간 카메라로 `silhouette_depth`(Depth Anything V2)를 사용하지만, 2D 파이프라인은 정적 사진 기반이므로 `silhouette_side`(측면 사진) 또는 `silhouette_front`(정면만)을 기본 경로로 사용한다.
> **저장 enum 정렬**: DB에는 3D 경로와 동일하게 `premium/standard/estimate`를 저장한다. 현재 2D 공개 경로에서 실제로 자주 반환되는 값은 `standard`와 `estimate`이며, `premium`은 향후 depth 보강 또는 검증된 외부 측정치 연동을 위한 reserved value다.

### 7.5 신뢰도 등급

| accuracy_grade | 조건 | 예상 MAE | 대응 경로 |
|---------------|------|---------|----------|
| `premium` | 향후 depth 보강 또는 검증된 외부 신체 치수 연동 | ~1cm 내외 목표 | silhouette_depth / verified user_input (reserved) |
| `standard` | 정면+측면 사진 또는 구조화된 치수 직접 입력 | ~1-2cm | silhouette_side / structured user_input |
| `estimate` | 정면 사진만 또는 부분 수동 입력 | ~3-5cm | silhouette_front / partial user_input |

> 사용자가 실측 신체 치수를 직접 입력할 수 있는 **수동 입력 모드**(user_input)도 제공. 직접 입력 시 실루엣 기반 추정을 override.

### 7.6 추정 부위 전체 목록

| 대분류 | 부위 | 추정 방식 | 데이터 소스 |
|--------|------|----------|------------|
| Upperbody | 어깨너비 | 실루엣 좌우 경계 폭 → cm | MediaPipe Segmentation |
| | 가슴둘레 | 실루엣 정면 폭 + 측면 깊이 → Ramanujan II | 정면+측면 실루엣 |
| | 팔길이 | 관절점 → cm | MediaPipe Pose |
| | 상체길이 | 관절점 → cm | MediaPipe Pose |
| | 목둘레 | 어깨 폭 대비 비율 근사 | 실루엣 + 인체 비율 |
| Lowerbody | 허리둘레 | 실루엣 정면 폭 + 측면 깊이 → Ramanujan II | 정면+측면 실루엣 |
| | 엉덩이둘레 | 실루엣 정면 폭 + 측면 깊이 → Ramanujan II | 정면+측면 실루엣 |
| | 허벅지둘레 | 실루엣 폭 + depth ratio 근사 → Ramanujan II | 정면 실루엣 |
| | 다리길이(인심) | 관절점 → cm | MediaPipe Pose |
| | 밑위 | 관절점 → cm | MediaPipe Pose |

---

## 8. Ease 기반 핏 분석

### 8.1 핵심 개념

ratio가 아닌 **ease(여유량 = 옷 치수 - 신체 치수, cm)**로 핏을 판정한다.

```
ease = garment_dimension - body_dimension  (cm)
ratio = garment_dimension / body_dimension  (참고용)
```

> **근거**: Big 4 패턴사 (McCall/Butterick/Vogue/Simplicity) ease 표준 + 남성 자켓 ease 연구 (Springer, 2018)

### 8.2 카테고리별 ease → 핏 라벨

| Fashionpedia label | 상의 (shirt, top, dress) | 자켓 (jacket, blazer) | 코트 (coat, parka, puffer) | 하의 (pants, skirt) |
|-------------------|------------------------|---------------------|--------------------------|-------------------|
| **close fitting** (tight fit) | 0~7.5cm | 0~5cm | — | 0~5cm |
| **fitted** (curved fit) | 7.5~10cm | 5~7.5cm | 9.5~11cm | 5~7.5cm |
| **semi-fitted** (regular fit) | 10~12.5cm | 7.5~10cm | 11~15cm | 7.5~10cm |
| **loose fitting** | 12.5~20cm | 10~15cm | 15~25cm | 10~15cm |
| **very loose** (oversized) | 20cm+ | 15cm+ | 25cm+ | 15cm+ |

> 코트가 가장 여유가 큰 이유: 이너 위에 입기 때문.

### 8.3 착용 가능 범위

고정 ratio(0.85~1.30)가 아닌 **카테고리별 ease 범위**로 판정:

| 카테고리 | 착용 가능 ease 범위 | 비고 |
|----------|-------------------|------|
| 상의 (shirt, top, sweater) | -2cm ~ 20cm | very loose(20cm+) 차단 — AI가 극단 오버사이즈를 현실적으로 렌더링 못 함 |
| 자켓 (jacket, blazer) | 0cm ~ 20cm | negative ease 불가 (움직임 제한) |
| 코트 (coat, puffer, parka) | 5cm ~ 25cm | 이너 공간 필수 |
| 하의 (pants, shorts) | -2cm ~ 20cm | 스트레치 시 negative 허용 |
| 스커트 (skirt) | -2cm ~ 20cm | — |
| 원피스 (dress, jumpsuit) | 0cm ~ 20cm | bust+waist 동시 충족 |

### 8.4 길이 판정 (ratio 기반, 착용 판정 제외)

소매, 상의 총장, 하의 총장은 ease가 아닌 ratio로 분류하며, **디자인 의도**이므로 착용 가능 판정에서 제외한다.

**소매 길이:**

| ratio (소매길이/팔길이) | Fashionpedia label | 해부학적 기준 |
|----------------------|-------------------|-------------|
| 없음 | sleeveless | 소매 없음 |
| < 0.40 | short | 어깨캡~상완 중간 |
| 0.40 ~ 0.62 | elbow-length | 팔꿈치 부근 (팔의 ~55%) |
| 0.62 ~ 0.85 | three quarter | 팔꿈치~손목 중간 |
| >= 0.85 | wrist-length | 손목 부근 |

**상의 총장:**

| ratio (옷 총장/HPS~힙) | Fashionpedia label |
|------------------------|-------------------|
| < 0.85 | above-the-hip |
| 0.85 ~ 1.00 | hip |
| 1.00 ~ 1.30 | above-the-knee |
| 1.30 ~ 1.55 | knee |
| > 1.55 | below the knee |

**하의 총장:**

| ratio (outseam/다리길이) | Fashionpedia label |
|------------------------|-------------------|
| < 0.30 | micro |
| 0.30 ~ 0.45 | mini |
| 0.45 ~ 0.52 | above-the-knee |
| 0.52 ~ 0.60 | knee |
| 0.60 ~ 0.75 | below the knee |
| 0.75 ~ 0.92 | midi (ankle) |
| 0.92 ~ 1.00 | maxi |
| > 1.00 | floor |

> **해부학적 근거**: 팔꿈치는 어깨~손목의 ~55% (ANSUR II), 무릎은 허리밴드~바닥의 ~52-55% (ANSUR II)에 위치.

### 8.5 핏 vs 길이 정리

| 부위 | 판정 방식 | 용도 |
|------|----------|------|
| 가슴, 허리, 엉덩이, 허벅지, 어깨 | **ease (cm)** — 카테고리별 기준 | 착용 가능 판정 + 핏 라벨 |
| 소매 길이 | **ratio** | 랜드마크 라벨만 (착용 판정 제외) |
| 상의/하의 총장 | **ratio** | 랜드마크 라벨만 (착용 판정 제외) |

> **반팔 티셔츠의 소매가 짧은 건 "tight"가 아니다.** 길이 부위는 디자인 의도.

### 8.6 출력 형식 예시

```
카테고리: puffer jacket (coat > puffer coat)
착용 가능: YES

부위별 분석 (둘레/폭 — ease 기반, 착용 판정 포함):
  어깨  → ease +4.2cm → semi-fitted (regular fit)
  가슴  → ease +12.5cm → loose fitting

부위별 분석 (길이 — ratio 기반, 랜드마크 라벨만):
  소매  → ratio 0.92 → wrist-length
  총장  → ratio 1.10 → above-the-knee

자동 추출 속성:
  neckline: high neck
  opening: zip-up
  pattern: plain
  silhouette: loose fit (ease 기반 override)
```

---

## 9. 레이어링 시스템

### 9.1 ECWCS Gen III → 민간 4-레이어

> **출처**: 미군 ECWCS (Extended Cold Weather Clothing System) Gen III 7-레이어 시스템을 민간용 4레이어로 단순화.

| Layer | 이름 | ECWCS 대응 | 해당 의류 (Fashionpedia) |
|-------|------|-----------|------------------------|
| L0 | 속옷/이너 | Level I (base) | undershirt, camisole, tank top, tube top, tights |
| L1 | 베이스 | Level II (mid-base) | t-shirt, shirt, blouse, polo, henley, dress, jumpsuit |
| L2 | 미드레이어 | Level III (fleece) | sweater, hoodie, cardigan, sweatshirt, knit vest |
| L3 | 아우터 | Level V-VII (shell) | jacket, coat, blazer, windbreaker, puffer, parka, anorak |

> **하의**: pants/shorts/skirt은 별도 슬롯 (상의 레이어와 독립)

### 9.2 가먼트 슬롯 (M&M VTO, CVPR 2024)

| 슬롯 | 설명 | Fashionpedia ID |
|------|------|----------------|
| **upper-body** | 상의 가먼트 (레이어 스택) | 0~5 |
| **lower-body** | 하의 가먼트 (단일 슬롯) | 6~8 |
| **full-body** | 전신 가먼트 (upper+lower 동시 점유) | 9~12 |

### 9.3 레이어링 검증 규칙 (7개)

```
규칙 1: 레이어 순서 강제
  겉옷으로 추가 → 새 옷의 레이어 > 현재 최외곽 레이어
  위반 시: "나시(L0)는 티셔츠(L1) 위에 겉옷으로 입을 수 없습니다"

규칙 2: 속옷 레이어 제한
  속옷으로 추가 → 새 옷의 레이어 < 현재 최내곽 레이어
  위반 시: "코트(L3)는 티셔츠(L1) 아래에 입을 수 없습니다"

규칙 3: 같은 레이어 중복 금지
  동일 레이어에 이미 옷이 있으면 → "새로 입히기(교체)"만 가능

규칙 4: 최대 레이어 수 제한
  상의: 최대 4레이어 (L0 + L1 + L2 + L3)

규칙 5: 상하의 독립
  상의 레이어와 하의는 독립적으로 관리

규칙 6: Wholebody 충돌
  dress/jumpsuit 착용 시 → 별도 하의 추가 불가
  하의 착용 상태에서 → dress 선택 시 "하의를 제거하고 입히시겠습니까?" 확인

규칙 7: 아우터 위 아우터
  coat 위에 jacket → 차단 (둘 다 L3)
  단, vest(L2~L3 유동) 위에 coat(L3) → 허용
```

### 9.4 레이어에 따른 Ease 조정

아우터를 이너 위에 입을 때, 이너 두께만큼 추가 ease가 필요하다.

| 상황 | 가슴 ease 추가 | 근거 |
|------|--------------|------|
| 기본 (단독 착용) | — | Big 4 패턴 기본 |
| L2(sweater) 위에 L3(jacket) | +2.5cm | Aldrich "Metric Pattern Cutting" outerwear ease |
| L2 위에 L3(puffer/coat) | +5cm | Big 4 코트 ease |

### 9.5 착장 상태 (State)

```json
{
  "upper": {
    "L0": null,
    "L1": {"category": "top", "nickname": "classic t-shirt", "confidence": 0.85},
    "L2": null,
    "L3": null
  },
  "lower": {
    "item": {"category": "pants", "nickname": "jeans", "confidence": 0.90}
  },
  "wholebody": null
}
```

### 9.6 레이어링 엣지 케이스 (주요)

| 상황 | 처리 |
|------|------|
| 나시(L0)를 "겉옷으로" | 차단: "이너웨어는 겉옷으로 입을 수 없습니다" |
| 코트(L3) 위에 패딩(L3) | 차단: "동일 레이어, 교체하시겠습니까?" |
| 원피스 + 바지 | 차단: "원피스와 하의 동시 착용 불가" |
| 맨몸에서 코트 | 허용: 아우터 단독 착용 가능 |
| 스커트 + 레깅스 | 허용: 레깅스(L0) + 스커트(하의) |

---

## 10. 이미지 생성 — FLUX.2-klein-9B

### 10.1 모델 선택

| 모델 | guidance_scale | 텍스트 반영도 | 채택 |
|------|---------------|-------------|------|
| FLUX.2-klein-9B (distilled) | 1.0 고정 | 낮음 — 텍스트 지시 무시됨 | X |
| **FLUX.2-klein-base-9B** (undistilled) | 4.0 (조절 가능) | 높음 — 핏 차이/하의 보존 반영 | **O** |

> Klein과 Dev는 동일한 VAE latent concat + joint attention 메커니즘을 사용한다.
> Klein의 텍스트 인코더는 **Qwen3 8B** (text-only), Dev는 Mistral3 24B (VLM).

### 10.2 프롬프트 구조

Fashionpedia 속성을 자연어로 조합:

```
[체형] + [핏(시각 서술어)] + [닉네임] + [소매] + [신체위치 길이] + [넥라인] + [오프닝] + [패턴] + [컬러]
```

**패턴 메이킹 용어 → FLUX 시각 서술어 변환:**

FLUX는 "close fitting" vs "semi-fitted"를 구분 못 하므로, 시각적으로 명확한 표현으로 변환:

| 패턴 용어 | FLUX 시각 서술어 |
|----------|----------------|
| too tight | extremely tight, fabric stretching and pulling |
| close fitting | snug, body-hugging, fabric close to the skin |
| fitted | slightly fitted, following the body shape with minimal gap |
| semi-fitted | regular fit, moderate room between body and fabric |
| loose fitting | loose and roomy, visible gap between body and fabric |
| very loose | very oversized and baggy, fabric draping far from the body |

**프롬프트 예시:**

```
새로 입히기 — puffer jacket:
"a regular-build man wearing a loose and roomy puffer jacket,
 wrist-length sleeves, hem at upper thigh, high neck, zip-up, plain, black"

겉옷으로 — denim jacket over t-shirt:
"a slim-build man wearing a white crew-neck classic t-shirt
 layered with a regular-fit trucker jacket, hip length, blue denim"
```

### 10.3 참조 이미지

FLUX.2-klein-base-9B는 `image=` 파라미터로 참조 이미지를 전달할 수 있다:
- **전신 사진**: 체형 참조
- **의류 사진 (DB 적재)**: 의류 외관 참조

> **규칙**: 참조 이미지 사용 시 color/pattern 속성을 프롬프트에서 **제외**한다. 텍스트가 이미지를 덮어써 원본 디자인이 손실되는 것을 방지.

### 10.4 생성 파라미터

| 파라미터 | 값 |
|---------|-----|
| num_inference_steps | 28 |
| guidance_scale | 4.0 |
| height | 1024 |
| width | 768 |
| 텍스트 인코더 | Qwen3 8B |

---

## 11. 의류 데이터 흐름

### 11.1 프로덕션 흐름

```
쇼핑몰 (무신사 등)
  │ 의류 사진 + 제품별 사이즈 차트 제공
  ▼
서버 DB 적재 (상품 등록 시 1회)
  ├── garment_images: 의류 사진 저장
  ├── garment_sizes: 사이즈 차트 저장 (S: 가슴98, 어깨44 / M: 가슴104, 어깨46)
  └── garment_attributes: Qwen2.5-VL-3B → 카테고리 + 속성 자동 인식 → DB 캐싱

사용자: 전신 사진 업로드 + 카탈로그에서 상품 선택
  → DB에서 의류 사진 + 사이즈 차트 + 속성 로드
  → Phase 2~4 실행
```

### 11.2 핵심 제약

> **S/M/L은 브랜드마다 치수가 다르다** (SizeFlags, KDD 2021: "62% 소비자가 맞는 옷 찾기 어려움").
> 따라서 "S = 가슴 88cm"처럼 범용 매핑은 불가능.
> 반드시 **해당 제품의 실측 사이즈 차트**를 쇼핑몰에서 받아야 한다.

### 11.3 테스트 단계

```
쇼핑몰 연동 없음 → Mock 사이즈 차트 사용 (recipes/clothing-fit-ratio/data/mock_size_charts.json)
사용자가 옷 사진 직접 업로드 + cm 직접 입력으로 파이프라인 검증
```

> Mock 차트는 ASTM D6240/D5585 기반 일반 범위. 특정 브랜드 아님. 프로덕션에서는 쇼핑몰 실측 데이터로 교체.

---

## 12. 데이터 모델 (ERD 확장)

### 12.1 기존 테이블 공유

2D 이미지 파이프라인은 기존 ERD의 다음 테이블을 **그대로 공유**한다:

| 테이블 | 공유 방식 | 비고 |
|--------|----------|------|
| `garments` | 의류 기본 정보 | `image_fit_status` 컬럼 추가 |
| `garment_images` | 의류 사진 | 동일한 정면/후면 이미지를 3D 검수/생성, FLUX 참조, 프론트 2D 보조 패널에서 공용 사용 |
| `garment_sizes` | 사이즈별 실측 치수 | Ease 계산에 그대로 사용 (3D 핏 평가와 동일 치수) |
| `users` | 사용자 정보 | 동일 |

### 12.2 garments 테이블 확장

기존 `garments` 테이블에 컬럼 1개 추가:

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| image_fit_status | VARCHAR(20) | NOT NULL, DEFAULT 'none', CHECK | 2D 이미지 시착 지원 상태 |

```sql
ALTER TABLE garments
    ADD COLUMN image_fit_status VARCHAR(20) NOT NULL DEFAULT 'none'
    CHECK (image_fit_status IN ('none', 'available', 'disabled'));

-- none: 2D 시착 미지원 (속성 미인식 또는 사이즈 차트 없음)
-- available: 2D 시착 가능 (속성 인식 완료 + 사이즈 차트 존재)
-- disabled: 관리자가 수동 비활성화
```

**시착 경로 결정 조합:**

| asset_status | image_fit_status | 사용 가능 시착 |
|--------------|-----------------|---------------|
| ready | available | 3D WebAR (기본) + 2D 보조 패널/탭 |
| ready | none/disabled | 3D WebAR만 |
| pending/processing/failed | available | 2D 이미지만 |
| pending/processing/failed | none/disabled | 시착 불가 (카탈로그 조회만) |

### 12.3 신규 테이블: garment_attributes — Fashionpedia 속성

의류 등록 시 Qwen2.5-VL-3B가 자동 인식한 Fashionpedia 속성을 캐싱한다. 매 요청마다 VLM을 호출하지 않기 위한 사전 적재 테이블.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 속성 고유 ID |
| garment_id | UUID | FK → garments(id) ON DELETE CASCADE, UNIQUE, NOT NULL | 소속 의류 ID (1:1) |
| fashionpedia_category_id | SMALLINT | NOT NULL, CHECK (0~12) | Fashionpedia 메인 카테고리 ID |
| category_name | VARCHAR(50) | NOT NULL | 카테고리명 (예: "jacket") |
| category_confidence | FLOAT | CHECK (0~1) | 카테고리 인식 confidence |
| nickname | VARCHAR(100) | - | 닉네임 세부 분류 (예: "bomber jacket") |
| nickname_confidence | FLOAT | CHECK (0~1) | 닉네임 인식 confidence |
| silhouette | VARCHAR(50) | - | 실루엣/핏 (예: "regular fit") |
| neckline | VARCHAR(50) | - | 넥라인 (예: "crew neck") |
| opening_type | VARCHAR(50) | - | 오프닝 (예: "zip-up") |
| textile_pattern | VARCHAR(50) | - | 패턴 (예: "plain") |
| waistline | VARCHAR(50) | - | 허리선 (예: "normal waist") — 하의/원피스용 |
| primary_color | VARCHAR(50) | - | 주요 색상 |
| is_stretch | BOOLEAN | NOT NULL, DEFAULT FALSE | 스트레치 소재 여부 (negative ease 허용 판단) |
| body_region | VARCHAR(20) | NOT NULL, CHECK | 의류 영역 (upper/lower/whole) |
| layer_level | SMALLINT | CHECK (0~3) | ECWCS 레이어 (L0~L3) |
| raw_attributes | JSONB | - | VLM 원본 응답 전체 (디버깅/감사용) |
| recognized_at | TIMESTAMPTZ | DEFAULT NOW() | 인식 수행 일시 |
| recognized_model | VARCHAR(100) | DEFAULT 'qwen2.5-vl-3b-instruct' | 인식에 사용된 모델 |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE garment_attributes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    garment_id UUID NOT NULL UNIQUE REFERENCES garments(id) ON DELETE CASCADE,
    fashionpedia_category_id SMALLINT NOT NULL CHECK (
        fashionpedia_category_id BETWEEN 0 AND 12
    ),
    category_name VARCHAR(50) NOT NULL,
    category_confidence FLOAT CHECK (
        category_confidence IS NULL OR (category_confidence >= 0 AND category_confidence <= 1)
    ),
    nickname VARCHAR(100),
    nickname_confidence FLOAT CHECK (
        nickname_confidence IS NULL OR (nickname_confidence >= 0 AND nickname_confidence <= 1)
    ),
    silhouette VARCHAR(50),
    neckline VARCHAR(50),
    opening_type VARCHAR(50),
    textile_pattern VARCHAR(50),
    waistline VARCHAR(50),
    primary_color VARCHAR(50),
    is_stretch BOOLEAN NOT NULL DEFAULT FALSE,
    body_region VARCHAR(20) NOT NULL CHECK (body_region IN ('upper', 'lower', 'whole')),
    layer_level SMALLINT CHECK (layer_level IS NULL OR layer_level BETWEEN 0 AND 3),
    raw_attributes JSONB,
    recognized_at TIMESTAMPTZ DEFAULT NOW(),
    recognized_model VARCHAR(100) DEFAULT 'qwen2.5-vl-3b-instruct',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_garment_attributes_category ON garment_attributes(fashionpedia_category_id);
CREATE INDEX idx_garment_attributes_body_region ON garment_attributes(body_region);
```

### 12.4 신규 테이블: image_fitting_sessions — 2D 이미지 시착 세션

사용자의 2D 이미지 시착 요청 1건을 기록한다. 3D `fitting_sessions`와 분리.
사용자 전신 사진과 생성 결과는 공개 `/assets/*`가 아닌 private storage object key/메타데이터로 저장하고,
API 응답 시에만 단기 서명 URL을 발급한다.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 세션 고유 ID |
| user_id | UUID | FK → users(id) ON DELETE CASCADE | 사용자 ID (비회원 NULL, 회원 탈퇴 시 세션/사진 동시 삭제) |
| garment_id | UUID | FK → garments(id) ON DELETE RESTRICT, NOT NULL | 선택한 의류 ID |
| user_photo_url | VARCHAR(500) | NOT NULL | 사용자 전신 사진 object key (legacy 컬럼명) |
| user_side_photo_url | VARCHAR(500) | - | 사용자 측면 사진 object key (선택, legacy 컬럼명) |
| height_cm | NUMERIC(5,1) | NOT NULL | 입력된 키 (cm) |
| weight_kg | NUMERIC(5,1) | - | 입력된 몸무게 (kg, 선택) |
| gender | VARCHAR(10) | NOT NULL, CHECK | 성별 (male/female) |
| selected_size | VARCHAR(10) | - | 선택한 사이즈 (NULL=전 사이즈 분석) |
| operation | VARCHAR(20) | NOT NULL, DEFAULT 'replace', CHECK | 착장 모드 (replace/layer_outside/layer_under) |
| outfit_state | JSONB | - | 시착 시점의 착장 상태 (레이어 state) |
| generated_image_urls | JSONB | - | 생성 결과 object key/메타데이터 JSON (legacy 컬럼명) |
| prompt_used | TEXT | - | FLUX에 전달된 최종 프롬프트 |
| measurement_method | VARCHAR(20) | NOT NULL, DEFAULT 'silhouette_front', CHECK | 측정 방식 (silhouette_front/silhouette_side/user_input) |
| accuracy_grade | VARCHAR(20) | - | 신뢰도 등급 (premium/standard/estimate — 기존 ERD 규약 준수) |
| body_data_consent | BOOLEAN | NOT NULL, DEFAULT FALSE | 신체 데이터 저장 동의 |
| duration_seconds | INTEGER | CHECK (>= 0) | 전체 처리 소요 시간 (초) |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 세션 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE image_fitting_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    garment_id UUID NOT NULL REFERENCES garments(id) ON DELETE RESTRICT,
    user_photo_url VARCHAR(500) NOT NULL,
    user_side_photo_url VARCHAR(500),
    height_cm NUMERIC(5,1) NOT NULL,
    weight_kg NUMERIC(5,1) CHECK (weight_kg IS NULL OR weight_kg > 0),
    gender VARCHAR(10) NOT NULL CHECK (gender IN ('male', 'female')),
    selected_size VARCHAR(10) CHECK (
        selected_size IS NULL OR selected_size IN ('XS', 'S', 'M', 'L', 'XL', '2XL', 'FREE')
    ),
    operation VARCHAR(20) NOT NULL DEFAULT 'replace' CHECK (
        operation IN ('replace', 'layer_outside', 'layer_under')
    ),
    outfit_state JSONB,
    generated_image_urls JSONB,
    prompt_used TEXT,
    measurement_method VARCHAR(20) NOT NULL DEFAULT 'silhouette_front' CHECK (
        measurement_method IN ('silhouette_front', 'silhouette_side', 'user_input')
    ),
    accuracy_grade VARCHAR(20) CHECK (
        accuracy_grade IS NULL OR accuracy_grade IN ('premium', 'standard', 'estimate')
    ),
    body_data_consent BOOLEAN NOT NULL DEFAULT FALSE,
    duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_image_fitting_sessions_id_garment_id UNIQUE (id, garment_id),
    CONSTRAINT chk_image_fitting_consent CHECK (body_data_consent = FALSE OR user_id IS NOT NULL)
);

CREATE INDEX idx_image_fitting_sessions_user_id ON image_fitting_sessions(user_id);
CREATE INDEX idx_image_fitting_sessions_garment_id ON image_fitting_sessions(garment_id);
CREATE INDEX idx_image_fitting_sessions_created_at ON image_fitting_sessions(created_at DESC);
```

> `(id, garment_id)` 복합 유니크: `image_fit_analyses` Composite FK 참조 대상
> `accuracy_grade`는 3D 경로와 동일한 enum을 공유하지만, 현재 2D 공개 경로는 주로 `standard`/`estimate`를 사용한다.
> `user_photo_url`, `user_side_photo_url`, `generated_image_urls`는 레거시 컬럼명을 유지하지만,
> 실제 저장값은 만료 가능한 signed URL이 아니라 private object key/JSON metadata다.
> 프론트엔드가 사용하는 signed URL은 API가 조회 시마다 재발급한다.

### 12.5 신규 테이블: image_fit_analyses — Ease 기반 핏 분석 결과

2D 시착 세션에서 수행된 부위별 핏 분석 결과를 저장한다.
`garment_id`는 중복 저장 컬럼이지만, 세션과 분석 대상 사이즈가 반드시 같은 garment를 가리키도록 강제하기 위해 필요하다.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 분석 고유 ID |
| session_id | UUID | Composite FK 일부 → image_fitting_sessions(id, garment_id), NOT NULL | 세션 ID |
| garment_id | UUID | Composite FK 일부, NOT NULL | 세션/사이즈가 속한 의류 ID |
| garment_size_id | UUID | Composite FK → garment_sizes(garment_id, id), NOT NULL | 분석 대상 사이즈 |
| is_wearable | BOOLEAN | NOT NULL | 착용 가능 여부 |
| overall_fit_label | VARCHAR(30) | NOT NULL | 종합 핏 라벨 (close fitting ~ very loose) |
| shoulder_ease_cm | NUMERIC(5,1) | - | 어깨 ease (cm) |
| chest_ease_cm | NUMERIC(5,1) | - | 가슴 ease (cm) |
| waist_ease_cm | NUMERIC(5,1) | - | 허리 ease (cm) |
| hip_ease_cm | NUMERIC(5,1) | - | 힙 ease (cm) |
| thigh_ease_cm | NUMERIC(5,1) | - | 허벅지 ease (cm) |
| shoulder_fit_label | VARCHAR(30) | - | 어깨 핏 라벨 |
| chest_fit_label | VARCHAR(30) | - | 가슴 핏 라벨 |
| waist_fit_label | VARCHAR(30) | - | 허리 핏 라벨 |
| hip_fit_label | VARCHAR(30) | - | 힙 핏 라벨 |
| sleeve_length_label | VARCHAR(30) | - | 소매 길이 라벨 (Fashionpedia Length) |
| garment_length_label | VARCHAR(30) | - | 총장 길이 라벨 (Fashionpedia Length) |
| unwearable_reason | TEXT | - | 착용 불가 사유 (부위명 + ease 초과량) |
| body_measurements_used | JSONB | - | 분석에 사용된 신체 치수 스냅샷 |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |

```sql
CREATE TABLE image_fit_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL,
    garment_id UUID NOT NULL,
    garment_size_id UUID NOT NULL,
    is_wearable BOOLEAN NOT NULL,
    overall_fit_label VARCHAR(30) NOT NULL,
    shoulder_ease_cm NUMERIC(5,1),
    chest_ease_cm NUMERIC(5,1),
    waist_ease_cm NUMERIC(5,1),
    hip_ease_cm NUMERIC(5,1),
    thigh_ease_cm NUMERIC(5,1),
    shoulder_fit_label VARCHAR(30),
    chest_fit_label VARCHAR(30),
    waist_fit_label VARCHAR(30),
    hip_fit_label VARCHAR(30),
    sleeve_length_label VARCHAR(30),
    garment_length_label VARCHAR(30),
    unwearable_reason TEXT,
    body_measurements_used JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_image_fit_analysis UNIQUE (session_id, garment_size_id),
    CONSTRAINT fk_image_fit_analyses_session_same_garment
        FOREIGN KEY (session_id, garment_id)
        REFERENCES image_fitting_sessions(id, garment_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_image_fit_analyses_size_same_garment
        FOREIGN KEY (garment_id, garment_size_id)
        REFERENCES garment_sizes(garment_id, id)
        ON DELETE CASCADE
);

CREATE INDEX idx_image_fit_analyses_session_id ON image_fit_analyses(session_id);
CREATE INDEX idx_image_fit_analyses_garment_size_id ON image_fit_analyses(garment_size_id);
CREATE INDEX idx_image_fit_analyses_wearable ON image_fit_analyses(is_wearable);
```

### 12.6 확장된 엔티티 관계 요약

```
brands ──< garments ──< garment_images
               │
               ├──< garment_sizes ──< garment_variants     (3D 전용)
               │         │
               │         ├──< fit_evaluations               (3D 핏 평가)
               │         │
               │         └──< image_fit_analyses             (2D 핏 분석) ★ NEW
               │
               ├──< garment_attributes                       ★ NEW (1:1)
               │
               └──< garment_tags >── tags

users ──< fitting_sessions                                   (3D AR 세션)
  │
  └──< image_fitting_sessions ──< image_fit_analyses         ★ NEW (2D 세션)
           │
           └──> garments
```

### 12.7 마이그레이션 순서

기존 ERD v3.2 마이그레이션 이후에 추가:

```
11. garment_attributes (garments 의존)
12. ALTER garments ADD image_fit_status
13. image_fitting_sessions (users, garments 의존)
14. image_fit_analyses (image_fitting_sessions, garment_sizes 의존)
```

---

## 13. 입출력 규격

### 13.1 사용자 입력

| 입력 | 필수 | 타입 | 제약 |
|------|------|------|------|
| 전신 사진 (정면) | 필수 | JPEG/PNG | 640px+ 해상도, 1명만, 전신 |
| 측면 사진 | 선택 | JPEG/PNG | 정면과 동일인, 측면 자세 |
| 키 | 필수 | NUMERIC(5,1) | 100~250 cm |
| 몸무게 | 선택 | NUMERIC(5,1) | 20~300 kg |
| 성별 | 필수 | ENUM | male/female |
| 상품 ID | 필수 | UUID | garments.id |
| 사이즈 | 선택 | ENUM | XS/S/M/L/XL/2XL/FREE |
| 착장 모드 | 선택 | ENUM | replace/layer_outside/layer_under |

### 13.2 출력

| 출력 | 내용 | 형식 |
|------|------|------|
| 카테고리 + 닉네임 | Fashionpedia 분류 결과 | JSON |
| 속성 | neckline, opening, pattern, silhouette, color | JSON |
| 부위별 핏 분석 | ease(cm), 핏 라벨, 착용 가능 여부 | JSON |
| 부위별 길이 분석 | ratio, 랜드마크 라벨 | JSON |
| 가상 착장 이미지 | 착용 가능 사이즈별 생성 이미지 (private/signed URL) | PNG 1024×768 |
| 프롬프트 | FLUX에 전달된 자연어 프롬프트 | TEXT |

---

## 14. 엣지 케이스 (60건)

연구 기반으로 도출된 60개 엣지 케이스. 상세는 `IMAGE_PIPELINE.md` 참조.

### 14.1 출처

| 약칭 | 논문 | 핵심 기여 |
|------|------|----------|
| FashionFail | ECCV 2024 Workshop | 패션 객체 인식 실패 사례 체계화 |
| Body Measurement Survey | PMC 2025 | 2D→신체 추정 근본 한계 (합성 MAE 0.9cm vs 실제 6~7cm) |
| SizeFlags | KDD 2021 | 사이즈 표준화 부재 ("62% 소비자가 맞는 옷 찾기 어려움") |
| VTON Survey | PMC 2022 | 가상 착장 렌더링 실패 모드 |
| DiOr | ICCV 2021 | 레이어링 오퍼레이션 정의 |
| M&M VTO | CVPR 2024 | 3-슬롯 가먼트 구조 + 레이아웃 속성 |
| GO-MLVTON | arXiv 2026 | inner/outer occlusion 모델링 |

### 14.2 요약

| 구분 | 범위 | 건수 | 핵심 대응 전략 |
|------|------|------|---------------|
| A. 옷 인식 실패 | E1~E7 | 7 | 쇼핑몰 이미지 품질 의존, 실패 시 수동 카테고리 지정 |
| B. 신체 추정 실패 | E8~E18 | 11 | 길이=관절점, 둘레=실루엣/측면, 두꺼운 옷 경고 |
| C. 착장 모드 충돌 | E19~E28 | 10 | 7개 레이어링 규칙으로 차단/허용 |
| D. 현재 착장 인식 | E29~E33 | 5 | 최외곽만 인식 + 사용자 질문 |
| E. Ratio 계산 | E34~E40 | 7 | 사이즈 라벨 무시, 실측만 사용, 범위 체크 |
| F. 전신 사진 검증 | E41~E49 | 9 | MediaPipe 관절점 기반 검증 |
| G. 프롬프트/이미지 생성 | E50~E57 | 8 | 핵심 속성 앞배치, 레이어 최외곽+보이는 이너만 |
| H. 시스템 수준 | E58~E60 | 3 | 모델 분리 실행, 캐시 활용, 한영 처리 |

---

## 15. 핵심 설계 결정

| # | 결정 | 근거 | 시도 후 폐기된 대안 |
|---|------|------|-------------------|
| 1 | FashionCLIP → Qwen2.5-VL-3B | CLIP 임베딩 유사도보다 VLM JSON 생성이 정확, 핏 시각 추론 가능 | FashionCLIP zero-shot |
| 2 | AWQ 4bit → float16 | gptqmodel이 protobuf≥7 요구 → Google Cloud 패키지 전부 깨짐 | AWQ 양자화 |
| 3 | FLUX.2-dev → Klein-base 롤백 | Dev 4bit 양자화가 attention 품질 저하. Klein bf16이 동일 메커니즘으로 더 좋은 결과 | FLUX.2-dev 4bit |
| 4 | Klein(distilled) → base(undistilled) | distilled는 guidance_scale=1.0 고정으로 텍스트 지시 무시됨 | FLUX.2-klein-9B (distilled) |
| 5 | ratio 대신 ease 기반 핏 판정 | Big 4 패턴사 업계 표준, 카테고리별 차별화 가능 | 고정 ratio (0.85~1.30) |
| 6 | 길이 부위를 착용 판정에서 제외 | 반팔은 "tight"가 아니라 디자인 의도 | 전 부위 동일 판정 |
| 7 | FLUX 프롬프트에 cm 미사용 | 모델이 cm을 이해 못 함 → 신체 랜드마크 위치명 사용 | 프롬프트에 치수 포함 |
| 8 | 참조 이미지 사용 시 color/pattern 제외 | 텍스트가 이미지를 덮어써 원본 디자인 손실 | 전 속성 프롬프트 포함 |
| 9 | 3D/2D 세션 테이블 분리 | 처리 방식·저장 데이터·프라이버시 정책이 상이 | 단일 fitting_sessions에 type 컬럼 |
| 10 | garment_sizes 공유 | 실측 치수는 3D 핏 평가와 2D ease 분석 모두 동일하게 사용 | 별도 size chart 테이블 |

---

## 16. 알려진 제한사항

| # | 제한사항 | 영향 | 완화 방안 |
|---|---------|------|----------|
| 1 | 실루엣 기반 둘레 추정 시 옷 두께 영향 | 두꺼운 옷 착용 시 실루엣 폭이 실제 신체보다 커짐 | 타이트한 옷 착용 권장 안내, 측면 사진 추가 요청, 수동 입력 모드 |
| 2 | 사이즈 표준 부재 | S/M/L은 브랜드마다 다름 | 쇼핑몰에서 제품별 실측 사이즈 차트를 받아 사용 |
| 3 | 안쪽 레이어 인식 불가 | 코트 안 티셔츠 미감지 | 사용자 질문으로 보완 |
| 4 | FLUX very loose 렌더링 한계 | 극단 오버사이즈 시각 구분 불가 | ease 20cm+ 차단 |
| 5 | 서버 사이드 GPU 필요 | FLUX.2 ~29GB VRAM, A100 급 | Colab Gradio endpoint 또는 전용 GPU 서버 |
| 6 | 전신 사진 프라이버시 | 서버에 업로드 필요 (본편 WebAR과 정책 상이) | 별도 동의 문구, 처리 후 즉시 삭제 옵션 |
| 7 | 측면 사진 미제공 시 깊이 근사 한계 | 정면 폭 대비 측면 깊이 비율이 체형마다 다름 | 측면 사진 촬영 가이드, 정면만 시 신뢰도 등급 하향 |
| 8 | FLUX.2-klein-base-9B 라이선스 미확정 | 상업 이용 가능 여부 확인 필요 | BFL 라이선스 확인 후 진행 |

---

## 17. 마일스톤 및 진행 현황

### 17.1 마일스톤

| # | Milestone | 내용 | 의존성 |
|---|-----------|------|--------|
| M1 | 의류 인식 모델 검증 | Colab에서 Qwen2.5-VL-3B 동작 확인 | 없음 |
| M2 | 의류 인식 파이프라인 | 사진 → 카테고리 + nickname + 속성 추출 | M1 |
| M3 | 신체 추정 모듈 | 실루엣 측정 + 통계 보간 → 전 부위 치수 | 없음 |
| M4 | Ratio/Ease 엔진 | 계산 + 착용판단 + Fashionpedia 라벨 출력 | M2 + M3 |
| M5 | 레이어링 시스템 | 7개 검증 규칙 + state 관리 | M4 |
| M6 | 프롬프트 생성 | Fashionpedia 속성 → 자연어 프롬프트 | M5 |
| M7 | FLUX 연동 | 프롬프트 → 착장 이미지 | M6 |
| M8 | Colab 통합 노트북 | 전체 파이프라인 노트북 | M1~M7 |
| M9 | ERD 확장 + API | 신규 테이블 마이그레이션 + REST API | M8 |

### 17.2 현재 진행 현황 (2026-03-16 기준)

| Phase | 상태 | 비고 |
|-------|------|------|
| Phase 0: 모델 선정 & 환경 | **완료** | FashionCLIP→VLM, AWQ→fp16, FLUX dev→Klein 모두 결정 |
| Phase 1: 의류 인식 | **완료** | VLM 유틸리티, outfit recognition 구현 |
| Phase 2: 체형 추정 | **완료** | Size Korea 캘리브레이션 완료 (±0.2cm) |
| Phase 3: 핏 분석 | **진행중** | mock size chart 한국 기준 교체 필요 (서양 기준 대비 ~8cm 차이) |
| Phase 4: FLUX 이미지 생성 | **진행중** | Klein-base VAE latent concat 확인, 품질 검증 중 |
| Infra | 미착수 | notebook_manifest 최종 확인, Colab 실행 테스트 |

### 17.3 산출물

| 산출물 | 경로 | 설명 |
|--------|------|------|
| 레시피 | `recipes/clothing-fit-ratio/` | recipe.yaml, notebook_manifest.yaml, docs triad |
| FLUX 레시피 | `recipes/black-forest-labs/FLUX.2-klein-9B/` | FLUX 모델 단독 추론 레시피 |
| Colab 노트북 | `outputs/notebooks/clothing-fit-ratio.ipynb` | 36셀 통합 노트북 |
| Mock 데이터 | `recipes/clothing-fit-ratio/data/mock_size_charts.json` | 테스트용 사이즈 차트 |
| 상세 설계 | `docs/IMAGE_PIPELINE.md` | 전체 파이프라인 설계 (~640줄) |

---

## 18. 용어 정의 (추가분)

| 용어 | 정의 |
|------|------|
| Fashionpedia | 패션 전문가가 구축한 의류 온톨로지. 27 카테고리 + 19 부위 + 294 속성. Jia et al., ECCV 2020 |
| Ease (여유량) | 옷 치수 - 신체 치수 (cm). 양수=여유, 0=핏, 음수=스트레치 |
| Nickname | Fashionpedia의 세부 의류명. 카테고리 ID와 조합하여 정확한 의류 타입 특정 (예: jacket → bomber jacket) |
| ECWCS | Extended Cold Weather Clothing System. 미군 7-레이어 방한 의류 체계. 본 시스템에서 4-레이어로 단순화 |
| Big 4 패턴사 | McCall/Butterick/Vogue/Simplicity. 의류 패턴 업계 표준 ease chart 제공 |
| POM | Points of Measure. 의류 치수 측정 기준점 (ASTM/ISO 표준) |
| HPS | High Point Shoulder. 어깨 솔기와 넥라인이 만나는 최고점 |
| Size Korea | 한국인 인체치수조사 사업. 한국 성인 실측 데이터 제공 |
| FLUX.2-klein-base-9B | Black Forest Labs의 텍스트+이미지→이미지 생성 모델. Qwen3 8B 텍스트 인코더, VAE latent concat + joint attention |
| Qwen2.5-VL-3B | Alibaba의 Vision-Language 모델 3B. JSON 구조화 출력으로 의류 속성 인식에 사용 |

---

## 19. 참고문헌

### 온톨로지 및 인식
- Fashionpedia (ECCV 2020): https://arxiv.org/abs/2004.12276
- FashionFail (2024): https://arxiv.org/abs/2404.08582

### 핏 분석 기준
- Big 4 Pattern Ease Charts: https://sewing.patternreview.com/SewingDiscussions/topic/116486
- Springer, "Preferred ease allowance for men's formal jacket" (2018)
- Armstrong, "Patternmaking for Fashion Design", 6th ed., Pearson
- Aldrich, "Metric Pattern Cutting for Women's Wear", 6th ed., Wiley-Blackwell

### 인체 측정
- ASTM D6240 (남성): https://store.astm.org/d6240_d6240m-12r21e01.html
- ASTM D5585 (여성): https://store.astm.org/d5585-21.html
- ISO 8559-1:2017: https://www.iso.org/standard/61686.html
- ANSUR II: https://www.openlab.psu.edu/ansur2/
- Body Measurement Survey (PMC 2025): https://pmc.ncbi.nlm.nih.gov/articles/PMC12193998/
- Size Korea: https://sizekorea.kr/

### 레이어링
- ECWCS Gen III: https://en.wikipedia.org/wiki/Extended_Cold_Weather_Clothing_System
- DiOr (ICCV 2021): https://arxiv.org/abs/2104.07021
- M&M VTO (CVPR 2024): https://arxiv.org/abs/2406.04542
- GO-MLVTON (arXiv 2026): https://arxiv.org/abs/2601.13524

### 사이즈 문제
- SizeFlags (KDD 2021): https://dl.acm.org/doi/10.1145/3447548.3467160
- Stretch Ease Reduction: https://dresspatternmaking.com/blog/reduction-in-width-for-stretch-blocks

### 이미지 생성
- FLUX.2-klein-9B: https://huggingface.co/black-forest-labs/FLUX.2-klein-base-9B
- VTON Survey (PMC 2022): https://pmc.ncbi.nlm.nih.gov/articles/PMC8908950/

---

> **문서 끝**
