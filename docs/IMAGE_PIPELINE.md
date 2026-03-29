# 이미지 파이프라인 설계 문서 (Post-MVP 실험)

> **DEPRECATED (2026-03-27)**: 이 문서에서 설명하는 내부 FLUX/ease-analysis/face-swap 기반 이미지 생성 파이프라인은 더 이상 활성 개발 대상이 아니다. 외부 VTON(Virtual Try-On) 서비스가 내부 이미지 생성을 대체하였다. 이 문서는 초기 실험 기록으로 보존하며, 현재 에셋 파이프라인은 `ASSET_PIPELINE.md`를, 현재 아키텍처는 `TECH_STACK_AND_ARCHITECTURE.md`를 참조한다.

> **문서 버전**: 1.2 (deprecated)
> **최종 갱신**: 2026-03-11
> **프로토타입 노트북**: `outputs/notebooks/clothing-fit-ratio.ipynb`
> **레시피**: `recipes/clothing-fit-ratio/`
> **검증 환경**: Google Colab (A100 80GB)
> **문서 성격**: ~~전신 사진 업로드 기반 2D 핏 분석/생성 기능을 위한 실험 문서~~ -- 내부 FLUX 파이프라인은 외부 VTON으로 대체됨. 아래 내용은 초기 실험 기록이다.
> **Launch 범위**: 포함되지 않음. Live WebAR Try-On과 분리된 Post-MVP/베타 트랙으로 관리. 외부 VTON이 이 경로를 대체함.

---

## 1. 개요

### 1.1 목적

본 문서는 **의류 핏 분석 + 이미지 생성 파이프라인**(clothing-fit-ratio)의 전체 데이터 흐름, 기술 스택, 모델 구성, 설계 결정사항을 기술한다. 사용자는 **전신 사진만 업로드**하면 되고, 의류 사진과 사이즈 정보는 **무신사 등 쇼핑몰로부터 사전에 제공받아 DB에 적재**해둔다. AI가 체형을 추정하여 핏을 분석한 뒤, FLUX.2-klein-9B로 가상 착장 이미지를 생성한다.

> 이 경로는 WebAR 런칭 제품과 별도 KPI, 별도 동의 문구, 별도 보관 정책을 가져야 하므로 서비스 계약 문서에서는 실험 기능으로 분리한다.

### 1.2 핵심 흐름

```
┌─────────────────────────────────────────────────────────────┐
│  사전 데이터 적재 (쇼핑몰 제공 — 무신사 등)                    │
│                                                             │
│  쇼핑몰이 의류 사진 + 사이즈 차트를 제공                       │
│    │                                                        │
│    ▼                                                        │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  서버 DB 적재                                         │   │
│  │  ├── 의류 사진 저장 (정면/후면 등)                      │   │
│  │  ├── 사이즈 차트 저장 (제품별 실측 치수)                │   │
│  │  │   예: S=가슴98,어깨44 / M=가슴104,어깨46 / ...     │   │
│  │  └── 카테고리 + 속성 자동 인식 (Qwen2.5-VL-3B)        │   │
│  └──────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘

        ※ 위 적재는 상품 등록 시 1회 수행. 사용자 요청마다 반복하지 않음.

사용자 입력 (전신 사진 + 키/성별 + 상품 선택, 선택: 측면 사진)
    │
    ▼
[Gate 1] 전신 사진 검증 (MediaPipe Pose)
    │ 사람 감지 + 전신 확인 + 포즈 판정
    │
    ▼
[Phase 1-B] 현재 착장 인식 (Qwen2.5-VL-3B)
    │ 전신 사진 → 착용 의류 자동 감지 → 레이어 state 초기화
    │
    ▼
[Phase 2] 신체 치수 추정 (프론트엔드 클라이언트)
    │ 길이 부위: MediaPipe 관절점 (사진)
    │ 둘레 부위: 실루엣 기반 근사치 측정 + 측면 인식 직접 측정
    │
    ▼
[Phase 3] Ease 기반 핏 분석
    │ 쇼핑몰 제공 사이즈 차트 치수 vs 추정 신체 치수
    │ ease = 옷 치수 - 신체 치수 (cm)
    │ 카테고리별 ease 범위로 착용 가능 판정 + 핏 라벨 출력
    │
    ▼
[Phase 4] 프롬프트 생성 + FLUX.2-klein-9B 이미지 생성
    │ Fashionpedia 속성 → 자연어 프롬프트
    │ 전신 사진 + 쇼핑몰 의류 사진을 참조 이미지로 전달
    │ 착용 가능 사이즈별 이미지 일괄 생성
    │
    ▼
[Face Swap] InsightFace (buffalo_l + inswapper_128)
    │ 생성 이미지의 얼굴을 원본 전신 사진의 얼굴로 교체
    │ yaw > 30° → skip (측면 얼굴 시 생략)
    │
    ▼
[GT 신뢰도 라벨] 신뢰도 등급 산출
    │
    ▼
[DB 저장] 세션 + 분석 결과 저장
    │
    ▼
출력: 사이즈별 가상 착장 이미지 + 부위별 핏 분석 결과
```

### 1.3 에셋 파이프라인과의 관계

에셋 파이프라인(`ASSET_PIPELINE.md`)은 의류 사진 → 3D 메쉬 → WebAR 런타임 경로이다. 본 이미지 파이프라인은 **2D 이미지 기반 핏 분석 + 가상 착장 이미지 생성** 경로로, 3D 메쉬 없이 FLUX.2로 직접 착장 이미지를 생성한다.

| 비교 | 에셋 파이프라인 | 이미지 파이프라인 (본 문서) |
|------|---------------|------------------------|
| 출력물 | 3D GLB 메쉬 → WebAR 렌더링 | 2D 착장 이미지 |
| 핵심 모델 | TRELLIS.2 (Image-to-3D) | FLUX.2-klein-9B (Text+Image-to-Image) |
| 핏 분석 | 메쉬 치수 vs 입력 치수 | Ease 기반 실루엣 분석 |
| 의류 데이터 | 업체가 직접 업로드 | 쇼핑몰(무신사 등)에서 사전 제공 |
| 사용자 입력 | — | 전신 사진만 (옷 사진 불필요) |
| 사용 단계 | 상품 등록 시 에셋 생성 | 사용자 시착 시 실시간 생성 |
| T-Pose 정규화 | 필수 (FLUX.2 Klein → TRELLIS.2) | 불필요 |

> `garment_images`는 3D `asset_status`와 2D `image_fit_status`가 함께 사용하는 canonical source asset이다.
> 즉 업로드/적재는 한 번만 수행하고, 3D 에셋 가용 여부와 2D 이미지 시착 가용 여부만 별도 상태로 관리한다.

---

## 2. 기술 스택

### 2.1 모델 구성

| 모델 | 역할 | 파라미터 | VRAM | 정밀도 |
|------|------|---------|------|--------|
| **Qwen2.5-VL-3B-Instruct** | 의류 인식 (카테고리/닉네임/속성) + 착장 인식 | 3B | ~6-7GB (float16) | float16 |
| **FLUX.2-klein-base-9B** | 텍스트+이미지 → 착장 이미지 생성 | 9B | ~29GB | bfloat16 |
| **MediaPipe Pose Landmarker (Heavy)** | 전신 관절점 추출 (33 키포인트) | — | CPU | float16 |
| **InsightFace buffalo_l + inswapper_128** | 얼굴 합성 (Face Swap) | — | ~1GB | — |

> **총 VRAM**: ~37GB (Qwen2.5-VL ~7GB + FLUX ~29GB + InsightFace ~1GB). A100 80GB에서 여유 충분.

### 2.2 핵심 의존성

| 패키지 | 버전 | 용도 |
|--------|------|------|
| `diffusers` | git HEAD | `Flux2KleinPipeline` (Colab stock에 미포함) |
| `transformers` | ≥5.0 | `Qwen2_5_VLForConditionalGeneration` |
| `accelerate` | ≥1.12 | 모델 device_map |
| `mediapipe` | latest | Pose Landmarker Tasks API |
| `qwen-vl-utils` | latest | VLM 이미지 전처리 |
| `sentencepiece` | latest | Qwen3 토크나이저 |

### 2.3 런타임 환경

| 항목 | 요구사항 |
|------|---------|
| GPU | A100 80GB (전 Phase 단일 GPU) |
| Python | 3.12 (Colab 2026.01) |
| Runtime | Colab 2026.01 |
| 디스크 | 40GB+ (모델 다운로드) |

---

## 3. Phase별 상세 설계

### 3.1 Gate 1: 전신 사진 검증

사용자가 업로드한 전신 사진의 유효성을 MediaPipe Pose Landmarker로 검증한다.

**검증 항목:**

| 단계 | 검증 | 실패 처리 |
|------|------|----------|
| G1-1 | 사람 감지 (pose landmarks 존재) | "사람이 감지되지 않았습니다" |
| G1-2 | 전신 확인 (머리~발 관절점, visibility > 0.5) | "전신이 보이지 않습니다" |
| G1-3 | 포즈 판정 (standing/sitting/lying) | 비표준 포즈는 경고 후 허용 |
| — | 해상도 체크 | 640px 미만 시 경고 |

**포즈 판정 로직:**

```python
# 수직 순서: 어깨 y < 엉덩이 y < 무릎 y < 발 y
vertical_order = shoulder_y < hip_y < knee_y < ankle_y
leg_length = ankle_y - hip_y
torso_length = hip_y - shoulder_y

if vertical_order and leg_length > torso_length * 0.5:
    pose_type = "standing"
elif abs(shoulder_y - hip_y) < 0.15:
    pose_type = "lying"
else:
    pose_type = "sitting"
```

### 3.2 의류 데이터 적재 (사전 처리 — 쇼핑몰 데이터 수신 시)

의류 사진과 사이즈 차트는 **무신사 등 쇼핑몰로부터 사전에 제공받아** 서버 DB에 적재한다. 사용자가 옷 사진을 직접 업로드할 필요 없다.

**적재 시점**: 쇼핑몰이 상품 데이터를 제공할 때 1회 수행

**적재 항목:**

| 데이터 | 출처 | 저장 위치 |
|--------|------|----------|
| 의류 사진 (정면/후면/디테일) | 쇼핑몰 제공 | 파일 스토리지 + DB 경로 참조 |
| 사이즈 차트 (제품별 실측 치수) | 쇼핑몰 제공 | DB (사이즈별 부위 치수 cm) |
| 카테고리 + 닉네임 + 속성 | Qwen2.5-VL-3B 자동 인식 | DB |

> 같은 의류 사진 세트는 3D 에셋 검수/생성 입력, 2D FLUX 참조 이미지, 프론트 보조 패널 미리보기로 공용 사용한다.

> **핵심**: S/M/L은 브랜드마다 치수가 다르다 (SizeFlags, KDD 2021). 반드시 해당 제품의 **실측 사이즈 차트**를 쇼핑몰에서 받아야 한다. 범용 매핑 불가능.

**의류 인식 (Qwen2.5-VL-3B, 적재 시 자동 실행):**

쇼핑몰에서 받은 의류 사진에 대해 VLM JSON 생성 방식으로 카테고리/속성을 자동 인식하여 DB에 저장한다.

| 단계 | 내용 | 모델 |
|------|------|------|
| 1 | 카테고리 분류 (Fashionpedia 27종 중 top-3) | Qwen2.5-VL-3B |
| 2 | 핏 분석 대상 필터 (ID 0~12만 허용, 액세서리 차단) | 룰 기반 |
| 3 | 닉네임 세부 분류 (113종 중 카테고리 내 top-3) | Qwen2.5-VL-3B |
| 4 | 속성 추출 (neckline, opening, pattern, silhouette, color) | Qwen2.5-VL-3B |

**카테고리별 측정 부위 (사이즈 차트에서 수신해야 하는 항목):**

| 카테고리 | 둘레/폭 부위 | 길이 부위 |
|---------|-------------|----------|
| 상의 (ID 0~4) | shoulder, chest (+ neck for shirt) | sleeve, length |
| 조끼 (ID 5) | shoulder, chest | length |
| 바지/반바지 (ID 6~7) | waist, hip, thigh, hem | rise, outseam |
| 스커트 (ID 8) | waist, hip | outseam |
| 코트 (ID 9) | shoulder, chest | sleeve, length |
| 원피스 (ID 10) | shoulder, chest, waist | sleeve, length |
| 점프수트 (ID 11) | shoulder, chest, waist, hip | sleeve, length |
| 케이프 (ID 12) | chest | length |

### 3.3 Phase 1-B: 현재 착장 인식

전신 사진에서 현재 입고 있는 의류를 인식하여 착장 state를 초기화한다. 레이어링 시스템의 전제 조건이다.

**ECWCS Gen III → 민간 4-레이어:**

| Layer | 이름 | 해당 의류 |
|-------|------|----------|
| L0 | 속옷/이너 | undershirt, camisole, tank top, tights |
| L1 | 베이스 | t-shirt, shirt, blouse, polo, dress |
| L2 | 미드레이어 | sweater, hoodie, cardigan, knit vest |
| L3 | 아우터 | jacket, coat, blazer, windbreaker, parka |

**가먼트 슬롯 (M&M VTO, CVPR 2024):**

| 슬롯 | 설명 | Fashionpedia ID |
|------|------|----------------|
| upper-body | 상의 (레이어 스택) | 0~5 |
| lower-body | 하의 (단일 슬롯) | 6~8 |
| full-body | 전신 (상+하 동시 점유) | 9~12 |

**인식 한계:**
- 최외곽만 인식 가능 (GO-MLVTON occlusion)
- 안쪽 레이어는 사용자에게 질문 ("안에 뭘 입으셨나요?")
- 치수는 추정 불가 — 레이어 존재 여부만 관리

### 3.4 Phase 2: 신체 치수 추정 (프론트엔드)

**이중 추정 전략:**

| 부위 분류 | 추정 방식 | 근거 |
|----------|----------|------|
| 길이 부위 (팔, 상체, 다리) | MediaPipe 관절점 → 키(cm) anchor로 변환 | 옷 입어도 관절점은 추출 가능 |
| 둘레 부위 (가슴, 허리, 엉덩이) | 실루엣 기반 근사치 측정 + 측면 인식 직접 측정 | 정면/측면 실루엣 폭으로 둘레 추정, 통계 회귀보다 정확 |

> **프론트엔드 처리**: MediaPipe Pose Landmarker가 이미 브라우저에서 실행 중이므로, 신체 치수 추정도 클라이언트 사이드에서 수행한다. 서버 왕복 없이 실시간 결과를 제공할 수 있다.

**실루엣 기반 둘레 추정:**

사용자의 전신 사진에서 인체 실루엣을 추출한 뒤, 각 부위의 정면 폭(front width)을 픽셀 단위로 측정하고 키(cm) anchor를 이용해 실제 치수로 변환한다. 가능한 경우 측면 사진을 추가로 받아 측면 폭(side depth)을 함께 측정하여 둘레를 직접 계산한다.

```
측정 방식:
1. 실루엣 추출: MediaPipe Segmentation 또는 배경 제거로 인체 외곽선 검출
2. 정면 폭 측정: 각 부위(가슴, 허리, 엉덩이)에서 실루엣 좌우 경계 간 픽셀 폭 측정
3. 키 anchor 변환: 픽셀 → cm (전신 높이 픽셀 = 키 cm)
4. 둘레 추정:
   - 정면만: 타원 근사 — circumference ≈ π × √(2 × (front_half² + estimated_depth²))
   - 정면+측면: 직접 측정 — circumference ≈ π × √(2 × (front_half² + side_half²))
```

**측면 인식을 통한 직접 측정:**

측면 사진이 제공되면 정면+측면 두 축의 실제 폭을 알 수 있으므로 타원 둘레 공식으로 보다 정확한 둘레를 직접 계산한다. 측면 사진이 없을 경우 정면 폭과 체형 비율(front:side ≈ 1:0.7~0.8)로 근사한다.

```python
import math

def estimate_circumference(front_width_cm, side_depth_cm=None):
    """실루엣 기반 둘레 추정"""
    a = front_width_cm / 2  # 정면 반폭
    if side_depth_cm is not None:
        b = side_depth_cm / 2  # 측면 반폭 (직접 측정)
    else:
        b = a * 0.75  # 측면 미제공 시 근사 비율 적용
    # 라마누잔 타원 둘레 근사
    h = ((a - b) ** 2) / ((a + b) ** 2)
    circumference = math.pi * (a + b) * (1 + 3 * h / (10 + math.sqrt(4 - 3 * h)))
    return circumference
```

> **정면만 사용 시**: 측면 깊이를 정면 폭의 약 75%로 근사하므로 개인 체형 차이에 따른 오차 존재. MAE ~2-3cm 수준.
> **정면+측면 사용 시**: 두 축을 직접 측정하므로 MAE ~1-2cm 수준까지 정확도 향상.

**신뢰도 등급 (저장 enum 기준):**

| accuracy_grade | 조건 | 예상 MAE |
|---------------|------|---------|
| `premium` | 향후 depth 보강 또는 검증된 외부 신체 치수 연동 | ~1cm 내외 목표 |
| `standard` | 정면+측면 사진 또는 구조화된 치수 직접 입력 | ~1-2cm |
| `estimate` | 정면 사진만 또는 부분 수동 입력 | ~3-5cm |

> 현재 2D 공개 경로에서 실제로 자주 반환되는 값은 `standard`와 `estimate`이며, `premium`은 shared enum 유지를 위한 reserved value다.

### 3.5 Phase 3: Ease 기반 핏 분석

ratio가 아닌 **ease(여유량 = 옷 치수 - 신체 치수, cm)**로 핏을 판정한다.

**카테고리별 ease → 핏 라벨 (Big 4 패턴 ease chart):**

| Fashionpedia label | 상의 | 자켓 | 코트 | 하의 |
|-------------------|------|------|------|------|
| close fitting (tight fit) | 0~7.5cm | 0~5cm | — | 0~5cm |
| fitted (curved fit) | 7.5~10cm | 5~7.5cm | 9.5~11cm | 5~7.5cm |
| semi-fitted (regular fit) | 10~12.5cm | 7.5~10cm | 11~15cm | 7.5~10cm |
| loose fitting | 12.5~20cm | 10~15cm | 15~25cm | 10~15cm |
| very loose (oversized) | 20cm+ | 15cm+ | 25cm+ | 15cm+ |

**착용 가능 범위 (카테고리별 ease):**

| 카테고리 | 착용 가능 ease | 비고 |
|---------|--------------|------|
| 상의 | -2cm ~ 20cm | very loose(20cm+) 차단 — AI 렌더링 한계 |
| 자켓 | 0cm ~ 20cm | negative ease 불가 |
| 코트 | 5cm ~ 25cm | 이너 공간 필수 |
| 하의 | -2cm ~ 20cm | 스트레치 시 negative 허용 |
| 스커트 | -2cm ~ 20cm | — |
| 원피스 | 0cm ~ 20cm | bust+waist 동시 충족 |

**길이 판정 (ratio 기반, 착용 판정 제외):**

소매, 상의 총장, 하의 총장은 ease가 아닌 ratio로 분류하며, 디자인 의도이므로 착용 가능 판정에서 제외한다.

| 부위 | 기준 | 라벨 예시 |
|------|------|----------|
| 소매 | ratio = 소매길이 / 팔길이 | sleeveless, short, elbow-length, three quarter, wrist-length |
| 상의 총장 | ratio = 옷 총장 / HPS~힙 | above-the-hip, hip, upper thigh, mid-thigh, knee |
| 하의 총장 | ratio = outseam / 다리길이 | micro, mini, above-the-knee, knee, midi, maxi, floor |

> **해부학적 근거**: 팔꿈치는 어깨~손목의 ~55% (ANSUR II), 무릎은 HPS~힙의 ~1.40배 (Drillis & Contini 1966)에 위치한다.

### 3.6 Phase 4: 프롬프트 생성 + FLUX.2-klein-9B 이미지 생성

#### 프롬프트 구조

Fashionpedia 속성을 자연어로 조합한다:

```
[체형] + [핏(시각 서술어)] + [닉네임] + [소매] + [신체위치 길이] + [넥라인] + [오프닝] + [패턴] + [컬러]
```

**예시:**

```
"a regular-build man wearing a snug, body-hugging classic t-shirt,
 short sleeves, hem at the hip, crew neck, no opening"
```

#### 패턴 메이킹 용어 → FLUX 시각 서술어 변환

FLUX는 "close fitting" vs "semi-fitted"를 구분 못 하므로, 시각적으로 명확한 표현으로 변환한다:

| 패턴 용어 | FLUX 시각 서술어 |
|----------|----------------|
| too tight | extremely tight, fabric stretching and pulling |
| close fitting | snug, body-hugging, fabric close to the skin |
| fitted | slightly fitted, following the body shape with minimal gap |
| semi-fitted | regular fit, moderate room between body and fabric |
| loose fitting | loose and roomy, visible gap between body and fabric |
| very loose | very oversized and baggy, fabric draping far from the body |

#### 길이 서술

cm 값은 프롬프트에 넣지 않는다 (모델이 cm을 이해 못 함). ratio로 신체 랜드마크 위치를 판별한 뒤 위치 이름만 전달한다:

```
ratio < 0.85  → "hem above the hip"
0.85 ~ 1.00   → "hem at the hip"
1.00 ~ 1.13   → "hem at upper thigh"
1.13 ~ 1.27   → "hem at mid-thigh"
1.27 ~ 1.40   → "hem at lower thigh"
1.40 ~ 1.55   → "hem at the knee"
> 1.55        → "hem below the knee"
```

#### 레이어링 프롬프트

DiOr (ICCV 2021) 가먼트 오퍼레이션에 따라 착장 모드별 프롬프트를 구성한다:

| 착장 모드 | 프롬프트 패턴 |
|----------|-------------|
| 새로 입히기 (replace) | `"a [체형] [성별] wearing a [핏] [닉네임] ..."` |
| 겉옷으로 (layer_outside) | outer open → `"a [inner] layered with a [outer] ..."` |
| | outer closed → `"over a [inner], a [outer] ..."` |

> **E55 처리**: 상의만 올리고 하의 없으면 기본값 `"with dark pants"` 자동 추가.

#### 참조 이미지 (Reference Images)

FLUX.2-klein-base-9B는 `image=` 파라미터로 참조 이미지를 전달할 수 있다. 사용자의 전신 사진(체형 참조) + DB에 적재된 쇼핑몰 의류 사진(의류 외관 참조)을 전달하여 해당 사람이 해당 옷을 입은 이미지를 생성한다.

> **주의**: 참조 이미지 사용 시 외관 속성(pattern, color)을 프롬프트에서 제외한다. 텍스트가 이미지를 덮어쓰는 것을 방지하여 옷 원본 디자인을 유지한다.

#### FLUX.2 모델 선택

| 모델 | guidance_scale | 텍스트 반영도 | 채택 |
|------|---------------|-------------|------|
| FLUX.2-klein-9B (distilled) | 1.0 고정 | 낮음 — 텍스트 지시 무시됨 | X |
| **FLUX.2-klein-base-9B** (undistilled) | 4.0 (조절 가능) | 높음 — 핏 차이/하의 보존 반영 | **O** |

**생성 파라미터:**

| 파라미터 | 값 |
|---------|-----|
| num_inference_steps | 28 |
| guidance_scale | 4.0 |
| height | 1024 |
| width | 768 |
| 텍스트 인코더 | Qwen3 8B (CLIP+T5 아님) |

### 3.7 Face Swap (InsightFace)

Phase 4에서 생성된 착장 이미지의 얼굴을 원본 전신 사진의 얼굴로 교체한다.

| 항목 | 설명 |
|------|------|
| 모델 | InsightFace buffalo_l (얼굴 감지/임베딩) + inswapper_128 (얼굴 교체) |
| VRAM | ~1GB |
| Skip 조건 | yaw > 30° (측면 얼굴) → Face Swap 생략, 생성 이미지 그대로 사용 |

> **한계**: FLUX 생성 이미지의 얼굴이 원본과 다를 수 있으므로, Face Swap으로 사용자 본인 얼굴을 합성하여 자연스러운 결과를 제공한다. 측면 각도가 큰 경우(yaw > 30°) 합성 품질이 저하되므로 생략한다.

---

## 4. 레이어링 시스템

### 4.1 레이어링 검증 규칙

```
규칙 1: 레이어 순서 강제
  겉옷 추가 → 새 옷 레이어 > 현재 최외곽 레이어

규칙 2: 속옷 레이어 제한
  속옷 추가 → 새 옷 레이어 < 현재 최내곽 레이어

규칙 3: 같은 레이어 중복 금지 → 교체만 가능

규칙 4: 최대 4레이어 (L0 + L1 + L2 + L3)

규칙 5: 상하의 독립

규칙 6: Wholebody(dress/jumpsuit) 착용 시 별도 하의 추가 불가

규칙 7: L3 + L3 중복 불가 (coat 위에 jacket 차단)
```

### 4.2 레이어에 따른 Ease 조정

아우터를 이너 위에 입을 때 이너 두께만큼 추가 ease가 필요하다:

| 상황 | 가슴 ease 추가 | 근거 |
|------|--------------|------|
| 기본 (단독 착용) | — | Big 4 패턴 기본 |
| L2(sweater) 위에 L3(jacket) | +2.5cm | Aldrich 아우터 ease |
| L2 위에 L3(puffer/coat) | +5cm | Big 4 코트 ease |

### 4.3 착장 상태 (State)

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

---

## 5. 온톨로지: Fashionpedia (ECCV 2020)

본 파이프라인은 패션 전문가가 구축한 Fashionpedia 온톨로지를 표준으로 사용한다.

### 5.1 카테고리 (핏 분석 대상 13종)

| 대분류 | ID | 카테고리 |
|--------|-----|----------|
| Upperbody | 0~5 | shirt/blouse, top/t-shirt, sweater, cardigan, jacket, vest |
| Lowerbody | 6~8 | pants, shorts, skirt |
| Wholebody | 9~12 | coat, dress, jumpsuit, cape |

> ID 13~26 (액세서리/신발/가방)은 핏 분석에서 차단된다.

### 5.2 닉네임 (113종)

카테고리 내 세부 의류 타입. 예: jacket → blazer, puffer jacket, bomber jacket, trucker jacket 등.

### 5.3 속성 (294개, 9 super-categories)

| Super-category | 용도 | 예시 |
|----------------|------|------|
| Silhouette (26) | 핏 라벨 매핑 | tight fit, regular fit, loose fit, oversized |
| Length (15) | 길이 라벨 매핑 | sleeveless, short, elbow-length, wrist-length |
| Neckline (25) | 프롬프트 생성 | crew neck, v-neck, turtle neck |
| Opening (10) | 프롬프트 생성 | zip-up, double breasted, no opening |
| Textile Pattern (24) | 프롬프트 생성 | plain, stripe, check, floral |
| Waistline (7) | 허리 위치 라벨 | high waist, normal waist, low waist |

---

## 6. 엣지 케이스 (60개, 연구 기반)

### 6.1 출처

| 약칭 | 논문 | 핵심 기여 |
|------|------|----------|
| FashionFail | ECCV 2024 Workshop | 패션 객체 인식 실패 사례 체계화 |
| Body Measurement Survey | PMC 2025 | 2D→신체 추정 근본 한계 (합성 MAE 0.9cm vs 실제 6~7cm) |
| SizeFlags | KDD 2021 | 사이즈 표준화 부재 ("62% 소비자가 맞는 옷 찾기 어려움") |
| VTON Survey | PMC 2022 | 가상 착장 렌더링 실패 모드 |
| DiOr | ICCV 2021 | 레이어링 오퍼레이션 정의 |
| M&M VTO | CVPR 2024 | 3-슬롯 가먼트 구조 + 레이아웃 속성 |
| GO-MLVTON | arXiv 2026 | inner/outer occlusion 모델링 |

### 6.2 주요 엣지 케이스 요약

| 구분 | 수량 | 핵심 처리 전략 |
|------|------|---------------|
| A. 옷 인식 실패 | 7건 | 쇼핑몰 제공 이미지 품질 의존, 자동 인식 실패 시 수동 카테고리 지정 |
| B. 신체 추정 실패 | 11건 | 길이=관절점, 둘레=실루엣/측면 측정, 두꺼운 옷 경고 |
| C. 착장 모드 충돌 | 10건 | 7개 레이어링 규칙으로 차단/허용 |
| D. 현재 착장 인식 | 5건 | 최외곽만 인식 + 사용자 질문 |
| E. Ratio 계산 | 7건 | 사이즈 라벨 무시, 실측만 사용 |
| F. 전신 사진 검증 | 9건 | MediaPipe 관절점 기반 검증 |
| G. 프롬프트/이미지 생성 | 8건 | 핵심 속성 앞배치, 레이어 최외곽+보이는 이너만 |
| H. 시스템 수준 | 3건 | 모델 분리 실행, 캐시 활용 |

---

## 7. 핵심 설계 결정

| # | 결정 | 근거 | 시도 후 폐기된 대안 |
|---|------|------|-------------------|
| 1 | FashionCLIP → Qwen2.5-VL-3B | CLIP 임베딩 유사도보다 VLM JSON 생성이 정확, 핏 시각 추론 가능 | FashionCLIP zero-shot |
| 2 | AWQ 4bit → float16 | gptqmodel이 protobuf≥7 요구 → Google Cloud 패키지 깨짐 | AWQ 양자화 (2-3GB) |
| 3 | FLUX.2-dev → Klein-base 롤백 | Dev 4bit 양자화가 attention 품질 저하. Klein bf16이 동일 메커니즘으로 더 좋은 결과 | FLUX.2-dev 4bit |
| 4 | FLUX.2-klein(distilled) → base(undistilled) | distilled는 guidance_scale=1.0 고정으로 텍스트 지시 무시됨 | FLUX.2-klein-9B (distilled) |
| 5 | ratio 대신 ease 기반 핏 판정 | Big 4 패턴사 업계 표준, 카테고리별 차별화 가능 | 고정 ratio (0.85~1.30) |
| 6 | 길이 부위를 착용 판정에서 제외 | 반팔은 "tight"가 아니라 디자인 의도 | 전 부위 동일 판정 |
| 7 | FLUX 프롬프트에 cm 미사용 | 모델이 cm을 이해 못 함 → 신체 랜드마크 위치명 사용 | 프롬프트에 치수 포함 |
| 8 | 참조 이미지 사용 시 color/pattern 프롬프트 제외 | 텍스트가 이미지를 덮어써 원본 디자인 손실 | 전 속성 프롬프트 포함 |

---

## 8. 알려진 제한사항

| # | 제한사항 | 영향 | 완화 방안 |
|---|---------|------|----------|
| 1 | 실루엣 기반 둘레 추정 시 옷 두께 영향 | 두꺼운 옷 착용 시 실루엣 폭이 실제 신체보다 커짐 | 타이트한 옷 착용 권장 안내, 측면 사진 추가 요청, 수동 입력 모드 제공 |
| 2 | 사이즈 표준 부재 | S/M/L은 브랜드마다 다름 | 쇼핑몰에서 제품별 실측 사이즈 차트를 받아 사용 |
| 3 | 안쪽 레이어 인식 불가 | 코트 안 티셔츠 미감지 | 사용자 질문으로 보완 |
| 4 | FLUX very loose 렌더링 한계 | 극단 오버사이즈 시각 구분 불가 | ease 20cm+ 차단 |
| 5 | 테스트 Mock 차트가 서양 기준 | 한국 브랜드 대비 ~8cm 차이 | 프로덕션에서는 쇼핑몰 실측 데이터 사용으로 해소 |
| 6 | 측면 사진 미제공 시 깊이 근사 한계 | 정면 폭 대비 측면 깊이 비율이 체형마다 다름 | 측면 사진 촬영 가이드 제공, 정면만 시 신뢰도 등급 하향 표시 |

---

## 9. 의류 데이터 흐름

### 9.1 프로덕션 흐름

```
쇼핑몰 (무신사 등)
  │ 의류 사진 + 제품별 사이즈 차트 제공
  ▼
서버 DB 적재 (상품 등록 시 1회)
  ├── 의류 사진 저장
  ├── 사이즈 차트 저장 (S: 가슴98, 어깨44 / M: 가슴104, 어깨46 / ...)
  └── Qwen2.5-VL-3B → 카테고리 + 속성 자동 인식 → DB 저장

사용자: 전신 사진 업로드 + 상품 선택
  → DB에서 의류 사진 + 사이즈 차트 + 속성 로드
  → Phase 2~4 실행
```

### 9.2 현재 테스트 단계

```
쇼핑몰 연동 없음 → Mock 사이즈 차트 (S~2XL, 남/여) 사용
사용자가 옷 사진 직접 업로드 + cm 직접 입력으로 파이프라인 검증
```

> **핵심**: S/M/L은 브랜드마다 치수가 다르다 (SizeFlags, KDD 2021). 범용 매핑 불가능. 반드시 해당 제품의 실측 사이즈 차트를 쇼핑몰에서 받아야 한다.

---

## 10. 입출력 규격

### 10.1 사용자 입력

| 입력 | 필수 | 용도 |
|------|------|------|
| 전신 사진 (정면) | 필수 | Gate 1 검증 + Phase 1-B 착장 인식 + Phase 2 실루엣 측정 + FLUX 참조 |
| 측면 사진 | 선택 | Phase 2 측면 폭 직접 측정 → 둘레 정확도 향상 |
| 키 (cm) | 필수 | 전체 비율 anchor (픽셀 → cm 변환) |
| 몸무게 (kg) | 선택 | 참고 정보 (실루엣 측정 보정용) |
| 성별 | 필수 | 체형 비율 참조 (남/여) |
| 상품 선택 | 필수 | DB에서 의류 사진 + 사이즈 차트 + 속성 로드 |
| 사이즈 선택 (S/M/L...) | 선택 | 특정 사이즈만 분석 (미선택 시 전 사이즈 분석) |
| 착장 모드 | 선택 | 겉옷으로 / 속옷으로 / 새로 입히기 |

> **사용자는 옷 사진을 직접 업로드하지 않는다.** 의류 사진과 치수 데이터는 쇼핑몰에서 사전에 제공받아 DB에 적재되어 있다.

### 10.1b 쇼핑몰 제공 데이터 (사전 적재)

| 데이터 | 필수 | 용도 |
|--------|------|------|
| 의류 사진 (정면, 권장: 후면/디테일) | 필수 | FLUX 참조 이미지 + 의류 인식 |
| 사이즈 차트 (제품별 실측 치수 cm) | 필수 | Phase 3 ease 계산 |
| 카테고리 | 선택 | 미제공 시 Qwen2.5-VL-3B 자동 인식 |

### 10.2 출력

| 출력 | 내용 |
|------|------|
| 카테고리 + 닉네임 | Fashionpedia 분류 결과 (top-3) |
| 속성 | neckline, opening, pattern, silhouette, color |
| 부위별 핏 분석 | ease(cm), 핏 라벨, 착용 가능 여부 |
| 부위별 길이 분석 | ratio, 랜드마크 라벨 |
| 가상 착장 이미지 | 착용 가능 사이즈별 FLUX 생성 이미지 (1024×768, private/signed URL) |
| 프롬프트 | FLUX에 전달된 자연어 프롬프트 |

---

## 11. 노트북 셀 구조

| 셀 # | 내용 | 비고 |
|------|------|------|
| 0 | 헤더 (전체 파이프라인 개요) | markdown |
| 1~3 | 환경 확인 + 의존성 설치 + HuggingFace 로그인 | A100 29GB+ 검증, gated model |
| 4~7 | 공통 데이터 (Fashionpedia, ECWCS, Ease 테이블, Mock 차트) | 4개 코드 셀 |
| 8~9 | 모델 로딩 (Qwen2.5-VL-3B + MediaPipe + VLM 유틸리티) | ~8GB VRAM |
| 10~11 | Gate 1: 전신 사진 검증 + 체형 비율 추출 | MediaPipe Pose |
| 12~13 | Gate 2 + Phase 1-A: 옷 사진 인식 | VLM 6회 쿼리 |
| 14~15 | Phase 1-B: 현재 착장 인식 | 레이어 state 초기화 |
| 16~19 | Phase 2: 신체 치수 추정 | 실루엣/측면 기반 측정 (프론트엔드) |
| 20~25 | Phase 3: Ease 핏 분석 | Big 4 패턴 기준 |
| 26~29 | Phase 4: 프롬프트 생성 + FLUX 로드 + 이미지 생성 + Face Swap (InsightFace) | ~29GB VRAM + ~1GB (InsightFace) |
| 30~32 | 전체 파이프라인 통합 | 사진 업로드 → 사이즈별 이미지 생성 |
| 33~34 | 레이어링 로직 테스트 | 7개 규칙 검증 (이미지 생성 없이) |
| 35 | Gradio UI | 통합 인터페이스 |

---

## 부록 A: 학술 참고문헌

| 분야 | 출처 |
|------|------|
| 온톨로지 | Fashionpedia (ECCV 2020), Jia et al. |
| 핏 기준 | Big 4 패턴사 ease chart (McCall/Butterick/Vogue/Simplicity) |
| 인체 비율 | Drillis & Contini (1966), ANSUR II, NASA-STD-3001 |
| 측정 표준 | ASTM D5585 (여성), D6240 (남성), ISO 8559 |
| 레이어링 | ECWCS Gen III, DiOr (ICCV 2021), M&M VTO (CVPR 2024), GO-MLVTON (2026) |
| 사이즈 문제 | SizeFlags (KDD 2021), FashionFail (2024) |
| 실루엣 측정 | Body Measurement Survey (PMC 2025) |
| 패턴 설계 | Armstrong "Patternmaking for Fashion Design", Aldrich "Metric Pattern Cutting" |
| 스트레치 | dresspatternmaking.com, sewingforaliving.com |

## 부록 B: 모델 라이선스

| 모델 | 라이선스 | 상업 이용 |
|------|---------|----------|
| Qwen2.5-VL-3B-Instruct | Apache 2.0 | O |
| FLUX.2-klein-base-9B | 확인 필요 | 확인 필요 |
| MediaPipe Pose Landmarker | Apache 2.0 | O |
| InsightFace buffalo_l + inswapper_128 | 비상업 (학술용) | 확인 필요 |
| Qwen3 8B (FLUX.2 내장 인코더) | 확인 필요 | 확인 필요 |
