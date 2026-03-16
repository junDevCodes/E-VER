# WebAR v2 아키텍처 설계 문서

> AutoFit v2 — 브라우저 기반 가상 피팅 시스템 아키텍처
> **문서 버전**: 1.1 | **최종 갱신**: 2026-03-11
> **문서 역할**: 엔지니어링 설계 문서. Launch 범위/계약 판단은 `FINAL_PLANNING_DOCUMENT.md`, `REQUIREMENTS_SPECIFICATION.md`, `API_SPECIFICATION.md`, `ERD.md`를 우선한다.

## 1. 개요

AutoFit v2는 기존 PySide6 네이티브 파이프라인을 **WebAR 기반 브라우저 가상 피팅 시스템**으로 전환한다. 사용자는 별도 앱 설치 없이 모바일/데스크톱 브라우저에서 의류를 가상 착용할 수 있다.

### 핵심 목표
- **접근성**: 별도 설치 없이 브라우저에서 즉시 피팅
- **성능**: 모바일 기기에서 30fps 이상 실시간 렌더링
- **에셋 경량화**: Draco + KTX2 압축으로 2MB 이내 에셋

### 기술 스택 변경 요약

| 영역 | v1 (네이티브) | v2 (WebAR) |
|------|---------------|------------|
| 렌더링 | OpenGL + CUDA interop | Three.js (WebGL 2.0) |
| UI | PySide6 + QML | Next.js 15 + TypeScript |
| 포즈 추정 | RTMPose (TensorRT) | MediaPipe Pose (WASM) |
| 물리/의류 변형 | NVIDIA Warp (GPU XPBD) | SkinnedMesh 본 바인딩(P0) + Normal Map(P1) / VAT(P2, 선택) |
| 에셋 포맷 | OBJ/FBX | glTF 2.0 / GLB (Draco + KTX2) |
| 배포 | systemd (호스트 직접) | Nginx 정적 서빙 + CDN |

---

## 2. 시스템 아키텍처

```
┌─────────────────────────────────────────────────────────────────┐
│                        클라이언트 (브라우저)                       │
│                                                                 │
│  ── 렌더링 경로 (30-60Hz) ─────────────────────────────────── │
│  ┌──────────┐  ┌──────────────────┐  ┌──────────────┐         │
│  │ MediaPipe │  │ Depth Anything V2 │  │  Next.js UI  │         │
│  │ Pose Lite │  │ (ONNX, P2 계획)  │  │  컴포넌트     │         │
│  │ (WASM)    │  └──────┬───────────┘  └──────┬───────┘         │
│  └─────┬────┘         │                   │                   │
│        │               │                │                      │
│  ── 측정 경로 (1Hz) ──│─────────────────│                      │
│        │               │                │                      │
│        ▼               │                │                      │
│  ┌─────────────────┐   │                │                      │
│  │ PersonTracker    │   │  (실루엣 추출)│                      │
│  │ QualityGate      │   │  (품질 검증)  │                      │
│  └────────┬────────┘   │                │                      │
│           ▼            ▼                │                      │
│  ┌──────────────────────────┐           │                      │
│  │  Body Measurer           │           │                      │
│  │  (3-Path 신체 치수 계산)  │           │                      │
│  └────────────┬─────────────┘           │                      │
│               ▼                          │                      │
│  ┌──────────────────────────┐            │                      │
│  │  Fit Evaluation Engine   │            │                      │
│  │  (핏 타입/적합도/정확도)    │            │                      │
│  └──────────────────────────┘            │                      │
│               │                          │                      │
│  ┌────────────┴──────────────────────────┘                      │
│  │  Three.js 렌더러 (WebGL 2.0) + 핏 평가 오버레이                 │
│  └──────────────────────────────────────────────┘               │
│                                                                 │
│  ┌──────────────────────────────────────────────┐              │
│  │  SDK Layer (@autofit/*, 계획)                 │              │
│  │  코어 / 바디트래커 / 핏평가 / 렌더러 / UI     │              │
│  └──────────────────────────────────────────────┘              │
│               │                         │                      │
│         카메라 피드                  사용자 인터랙션             │
└─────────────────┬─────────────────────────┬─────────────────────┘
                  │                         │
                  │      HTTPS / REST       │
                  ▼                         ▼
┌─────────────────────────────────────────────────────────────────┐
│                        서버 (Docker Compose)                     │
│                                                                 │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐       │
│  │  Nginx   │  │ FastAPI  │  │PostgreSQL│  │  Redis   │       │
│  │ (정적/   │→│ (REST    │→│  (16)    │  │  (7)     │       │
│  │  리버스  │  │  API)    │  │          │  │  (캐시)  │       │
│  │  프록시) │  │          │  │          │  │          │       │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘       │
│                                                                 │
│  ┌──────────┐  정적 에셋 서빙                                    │
│  │ CDN /    │  (GLB, 텍스처, 썸네일, ONNX 모델)                  │
│  │ Storage  │                                                   │
│  └──────────┘                                                   │
└─────────────────────────────────────────────────────────────────┘
```

---

## 3. 프론트엔드 아키텍처

### 3-1. 기술 스택

| 라이브러리 | 버전 | 용도 |
|-----------|------|------|
| Next.js | 15.x | UI 프레임워크 (App Router) |
| TypeScript | 5.x | 타입 안전성 |
| Vite | 6.x | 빌드 도구 |
| Three.js | 0.172+ | 3D 렌더링 (WebGL 2.0) |
| @react-three/fiber | 8.x | React Three.js 바인딩 |
| @react-three/drei | 9.x | Three.js 유틸리티 |
| MediaPipe Pose Landmarker | @mediapipe/tasks-vision (Lite) | 실시간 포즈 추정 (WASM) |
| Zustand | 5.x | 상태 관리 |
| TanStack Query | 5.x | 서버 상태 관리 |
| Tailwind CSS | 3.x | 스타일링 |

### 3-2. 디렉토리 구조

``` 
frontend/
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── pages/
│   │   ├── CatalogPage.tsx
│   │   ├── TryOnPage.tsx
│   │   └── AdminPage.tsx
│   ├── ar/                     # AR 코어 모듈
│   │   ├── BodyTracker.ts
│   │   ├── PersonTracker.ts
│   │   ├── LightEstimator.ts
│   │   ├── PoseMapper.ts
│   │   ├── BodyMeshManager.ts
│   │   ├── ClothSimulator.ts
│   │   └── GarmentLoader.ts
│   ├── scene/                  # Three.js 씬
│   │   ├── TryOnScene.tsx
│   │   ├── CameraFeed.tsx
│   │   ├── LightingSetup.tsx
│   │   └── MaterialVariant.tsx
│   ├── components/
│   │   ├── GarmentSelector.tsx
│   │   ├── SizeSelector.tsx
│   │   ├── ColorPicker.tsx
│   │   ├── ImageFitAssistPanel.tsx
│   │   ├── ShopNowButton.tsx
│   │   └── LoadingOverlay.tsx
│   ├── hooks/
│   │   ├── useBodyTracking.ts
│   │   ├── useGarment.ts
│   │   ├── useImageFitSession.ts
│   │   └── useClothSim.ts
│   ├── services/
│   │   ├── api/
│   │   ├── queries/
│   │   └── mutations/
│   ├── stores/
│   │   ├── tryOnStore.ts
│   │   ├── catalogStore.ts
│   │   └── evaluationStore.ts
│   ├── utils/
│   └── assets/
├── public/
│   └── models/                 # 정적 3D 모델 (개발용)
├── package.json
├── vite.config.ts
├── tsconfig.json
└── tailwind.config.ts
```

### 3-3. AR 렌더링 파이프라인

> **포즈→본 매핑 결정**: 기존 Kalidokit 검토안은 MediaPipe v2 API 비호환으로 폐기하고, PoseMapper(Tier B 직접 쿼터니언 솔버)를 표준 경로로 사용한다.

```
카메라 프레임
    │
    ├──────────────────────┐
    ▼                      ▼
MediaPipe Pose (WASM)   Depth Anything V2 (ONNX)
    │                      │
    ├── 33개 랜드마크 좌표   ├── depth map (미터 단위)
    │   (기본 1명, numPoses  │
    │    설정에 따라 확장     │
    │    가능—선형 비용 증가) │
    ├── segmentation mask   │
    │   (실루엣)             │
    │                      │
    └──────────┬───────────┘
               │
               ▼
    PersonTracker (기준 사용자 선택)
               │
               ├── primary person landmarks
               ├── silhouette widths (실루엣 너비)
               ├── persons_detected, person_locked
               │
               ▼
    1-Euro Filter 적응형 스무딩
               │
    ┌──────────┤
    │          │
    ▼          ▼
LightEstimator  Body Measurer (신체 치수 계산)
(1Hz)           │
    │           ├── 11개 신체 치수 (cm)
    │           │
    │           ▼
    │   Fit Evaluation Engine
    │           │
    │           ├── 핏 타입 / 적합도% / accuracy_grade (premium·standard·estimate)
    │           │
    ▼           ▼
DirectionalLight  포즈 변환 (랜드마크 → 바디 본 회전)
AmbientLight       │
(Tier 2: LightProbe)  │
    │              ▼
    └────────▶ Three.js 씬 업데이트
                   │
                   ├── 바디 메쉬: 본 회전 적용
                   ├── 의류 메쉬: 스키닝 + 핏 타입별 메쉬 선택
                   ├── 카메라 피드: 배경 텍스처
                   ├── 조명: LightEstimator 출력 반영
                   └── 핏 평가 오버레이: 사이드바 UI + 2D 보조 패널(조건부)
                   │
                   ▼
    WebGL 2.0 렌더링 (30fps+)
                    │
                    ▼
    Canvas 출력
```

> **서비스 흐름 보정**:
> - 신체 측정 단계: `MediaPipe Pose -> PersonTracker -> QualityGate -> BodyMeasurement`
> - body 선택 단계: `PresetSelector -> BodyMorphController`
> - 렌더링 단계: `GarmentAdjustment -> PoseMapper -> Three.js`
> - 즉 `PoseMapper`는 측정기라기보다 포즈를 body/garment 본 회전에 반영하는 렌더링 직전 단계다.

> **실제 영상 합성 메커니즘**:
> - 카메라 영상은 배경 레이어로 유지한다.
> - morphed body는 의류 배치의 기준 바디로 사용한다.
> - 의류는 VRM 스켈레톤에 바인딩된 SkinnedMesh로 렌더링한다.
> - 최종 화면은 `실사 배경 + body 기준 위 garment 3D 오버레이 + 핏 UI`의 합성 결과다.
> - 따라서 현재 설계의 사실성은 `배경 위 3D 의류 정합도`에 의해 결정되며, 디지털 트윈 수준 body 복제를 전제로 하지 않는다.

> **품질 기대치**:
> - Level 2: 고사양 데스크톱의 상의 중심 캐주얼 룩에서 거의 실사급에 근접한 라이브 피팅
> - Level 3: body/garment 동시 고도화로 사실성 추가 향상
> - 모바일은 설득력 있는 실시간 피팅을 목표로 하며, 데스크톱과 동일한 품질을 강제하지 않는다
> - MVP/P1에서 런타임 cloth physics와 완전한 occlusion은 보장 범위 밖

> **공식 운영 범위**:
> - near-photoreal claim: 고사양 데스크톱, 단일 사용자, 정면~3-쿼터, `1.5~2.5m`, 실내 정면광/약한 측면광, 캐주얼 상의/상하의 범위
> - mobile claim: 설득력 있는 실시간 피팅 + 품질 저감 폴백
> - coat/dress/skirt/layered outer/강한 소재 특성/완전 측면/심한 occlusion은 초기 high-realism 보장 범위 밖

> **Level 3 우선순위**:
> 1. `occlusion / compositing`
> 2. `lighting / contact shadow`
> 3. `body refinement`
> 4. `garment deformation refinement`
>
> 이유: near-photoreal 인상은 먼저 "합성 티 제거"에서 결정되고, garment deformation의 추가 고도화는 그 다음 이득이 크다.

### 3-4. 포즈 추정 (MediaPipe Pose)

MediaPipe Pose는 브라우저에서 WASM으로 실행되며, 33개 신체 랜드마크를 실시간 추정한다.

**주요 랜드마크 매핑:**

| MediaPipe 인덱스 | 관절명 | Three.js 본 |
|-----------------|--------|-------------|
| 11, 12 | 어깨 좌/우 | shoulder_L, shoulder_R |
| 13, 14 | 팔꿈치 좌/우 | elbow_L, elbow_R |
| 23, 24 | 엉덩이 좌/우 | hip_L, hip_R |
| 25, 26 | 무릎 좌/우 | knee_L, knee_R |

**성능 최적화:**

- Pose Landmarker는 `@mediapipe/tasks-vision` 기반으로 로드한다.
- 입력 해상도는 기기 성능에 따라 640x480 등으로 다운스케일한다.
- 떨림은 모델 옵션이 아니라 **1-Euro Filter 적응형 스무딩** 으로 제어한다 (속도 기반 적응형 컷오프, CHI 2012).

---

### 3-5. 협업 경계 및 소유권

현재 팀 구성상 AR 피팅 구현은 `임베디드 비전`, `백엔드`, `데이터` 3축으로 나누어 진행한다. 역할 이름보다 **입출력 경계**를 먼저 고정해야 병렬 개발이 가능하다.

#### 3-5a. 파이프라인 소유권

```text
카메라 입력
  -> Pose / Person Lock / QualityGate
  -> BodyMeasurement / BodyShapeProfile
  -> PresetSelector
  -> BodyMorphController
  -> GarmentAdjustment
  -> Three.js 합성 렌더링
```

| 단계 | 1차 소유 | 입력 | 출력 |
|------|---------|------|------|
| Pose / Person Lock / QualityGate | 임베디드 비전 | 카메라 프레임 | 정제된 landmark, silhouette, 품질 상태 |
| BodyMeasurement / BodyShapeProfile | 임베디드 비전 | landmark, silhouette, optional depth | `BodyMeasurement`, `BodyShapeProfile` |
| PresetSelector | 데이터 | 측정치, shape profile, preset DB | `preset_id`, `preset_score`, `size_band` |
| BodyMorphController | 데이터 | preset + 측정치 + shape profile | `BodyMorphResult` |
| GarmentAdjustment | 백엔드+데이터 | garment metadata + morph result + fit_type | `GarmentAdjustmentInput` / adjustment params |
| 세션/API/메타데이터 서빙 | 백엔드 | fitting result, preset data, garment data | API 응답, 저장 데이터 |

#### 3-5b. 고정 계약

병렬 개발을 위해 아래 계약은 우선 고정한다.

- `BodyMeasurement`: 11개 치수 + `accuracy_grade` + `confidence_score`
- `BodyShapeProfile`: `shoulder_slope`, `torso_profile`, `pelvis_profile`, `posture_class`
- `PresetSelectorOutput`: `preset_id`, `preset_score`, `size_band`
- `BodyMorphResult`: torso/chest/waist/hip/shoulder/posture 보정값
- `GarmentAdjustmentInput`: `garment_id`, `size`, `fit_type`, `preset_id`, `BodyMorphResult`

> **실무 원칙**: 임베디드 비전은 `BodyMeasurement`와 `BodyShapeProfile` 계약이 안정적이면 계속 개선 가능하고, 백엔드/데이터는 mock 입력만으로도 preset/morph/garment adjustment 파이프라인을 병렬 개발할 수 있다.
> **장기 원칙**: `preset_id`는 Level 2와 초기 Level 3에서 초기 body 선택을 위한 과도기 키로 사용한다. 이후 실측 기반 body morph가 충분히 정교해지면, preset taxonomy 의존도는 낮추고 `BodyMorphResult`와 연속 파라미터 계층이 중심이 된다.
> **Level 2 taxonomy 원칙**: preset taxonomy는 `base_gender(2: female/male)`를 기본 분기축으로 두고, 여기에 최소 3축(`size_band`, `upper_body_silhouette`, `torso_or_pelvis_profile`)을 곱한 구조로 운영한다. posture와 extreme 체형은 taxonomy 확장보다 residual morph로 우선 처리한다.
> **초기 제작 원칙**: preset asset은 `female/male` 각각의 대표 조합부터 우선 제작하고, 전체 조합은 데이터 축적과 morph 안정화 이후 단계적으로 확장한다.
> **초기 권장 수량**: `female 6 + male 6 = 총 12개`를 기준 시작점으로 사용한다.
> **검증 우선순위**: 서비스 범위는 범용형으로 유지하되, 내부 테스트는 남성 캐주얼 의류를 우선하고 여성은 캐주얼 룩 중심으로 검증한다.

---

## 4. 백엔드 아키텍처

### 4-1. 기술 스택

| 라이브러리 | 버전 | 용도 |
|-----------|------|------|
| FastAPI | 0.109+ | REST API 프레임워크 |
| SQLAlchemy | 2.0 | ORM (비동기) |
| Alembic | 1.13+ | DB 마이그레이션 |
| PostgreSQL | 16 | 메인 데이터베이스 |
| Redis | 7 | 캐시 + 세션 |
| PyJWT | 2.8+ | JWT 인증 (python-jose에서 전환) |
| passlib | 1.7+ | 비밀번호 해싱 |

### 4-2. 레이어 구조

```
API 라우터 (app/api/v1/)
    │
    ▼
서비스 레이어 (app/services/)
    │
    ▼
ORM 모델 (app/models/)
    │
    ▼
PostgreSQL 16
```

### 4-3. 디렉토리 구조

```
backend/
├── app/
│   ├── main.py                 # FastAPI 앱 팩토리
│   ├── config.py               # pydantic-settings 설정
│   ├── database.py             # SQLAlchemy async engine/session
│   ├── models/
│   │   ├── user.py             # User ORM
│   │   ├── brand.py            # Brand ORM
│   │   ├── garment.py          # Garment ORM
│   │   ├── garment_image.py    # GarmentImage ORM
│   │   ├── garment_variant.py  # GarmentVariant ORM
│   │   ├── body_preset.py      # BodyPreset ORM
│   │   ├── body_measurement.py # BodyMeasurement ORM
│   │   ├── fitting_session.py  # FittingSession ORM
│   │   ├── fit_evaluation.py   # FitEvaluation ORM
│   │   └── sdk_config.py       # SDKConfig ORM
│   ├── schemas/
│   │   ├── auth.py             # 인증 요청/응답
│   │   ├── garment.py          # 의류 요청/응답
│   │   ├── body_preset.py      # 바디 프리셋 응답
│   │   └── fitting_session.py  # 피팅 세션 요청/응답
│   ├── api/v1/
│   │   ├── auth.py             # 인증 라우터
│   │   ├── garments.py         # 의류 라우터
│   │   ├── body_presets.py     # 바디 프리셋 라우터
│   │   ├── fitting_sessions.py # 피팅 세션 라우터
│   │   ├── assets.py           # 에셋 업로드 라우터
│   │   └── stats.py            # 통계 라우터
│   ├── services/
│   │   ├── auth_service.py     # 인증 비즈니스 로직
│   │   ├── garment_service.py  # 의류 CRUD
│   │   └── stats_service.py    # 통계 집계
│   └── core/
│       ├── security.py         # JWT + 비밀번호
│       ├── deps.py             # 의존성 주입
│       └── exceptions.py       # 커스텀 예외
├── alembic/                    # 마이그레이션
├── tests/
│   ├── features/               # BDD .feature 파일
│   ├── unit/
│   └── integration/
└── pyproject.toml
```

---

## 5. 인프라 아키텍처

### 5-1. Docker Compose 구성

```yaml
# docker-compose.yml 서비스 구성
services:
  nginx:        # 리버스 프록시 + 정적 서빙 (80, 443)
  backend:      # FastAPI (8000)
  postgres:     # PostgreSQL 16 (5432)
  redis:        # Redis 7 (6379)
  prometheus:   # 메트릭 수집 (9090)
  grafana:      # 대시보드 (3000)
```

### 5-2. Nginx 라우팅

```
/                → 프론트엔드 SPA (정적 파일)
/api/v1/*        → FastAPI 백엔드 (리버스 프록시)
/assets/*        → 에셋 정적 서빙 (GLB, 이미지)
/admin/*         → 관리 대시보드 SPA
```

### 5-3. 환경별 배포

| 환경 | 프론트엔드 | 백엔드 | DB |
|------|-----------|--------|-----|
| 개발 | Vite dev server (5173) | uvicorn --reload (8000) | Docker PostgreSQL |
| 스테이징 | Nginx 정적 서빙 | Docker FastAPI | Docker PostgreSQL |
| 프로덕션 | Nginx + CDN | Docker FastAPI (gunicorn) | Docker PostgreSQL (볼륨 마운트) |

---

## 6. 데이터 플로우

### 6-1. 의류 카탈로그 조회

```
사용자 → Next.js UI → API 요청 (GET /api/v1/garments)
                         → FastAPI → SQLAlchemy → PostgreSQL
                         ← JSON 응답 (의류 목록 + 썸네일 URL + asset/image_fit 상태 + try_on_support)
Next.js UI ← 의류 목록 렌더링
```

### 6-2. AR 피팅 세션

```
1. 사용자가 의류 선택 → GET /api/v1/garments/{id}로 `asset_status`, `image_fit_status`, `try_on_support` 조회
2. `try_on_support.primary_mode = ar_3d`이면 POST /api/v1/fitting-sessions (3D 세션 생성)
3. GLB 모델 다운로드 ← CDN/Nginx (Draco + KTX2 압축)
4. 카메라 스트림 시작 → MediaPipe Pose (WASM)
5. 포즈 랜드마크 → Three.js 본 매핑
6. 의류 메쉬 스키닝 + 렌더링 (30fps)
7. `try_on_support.show_image_fit_panel = true`이면 shared `garment_images`를 사용해 2D 보조 패널/탭 마운트
8. 세션 종료 → PUT /api/v1/fitting-sessions/{id} (소요 시간 기록)
```

### 6-3. 에셋 업로드 (관리자)

```
관리자 → 관리 대시보드 → POST /api/v1/assets/upload (멀티파트)
                           → FastAPI → 파일 저장 → 정적 에셋 디렉토리
                           ← asset_url 반환
관리자 → POST /api/v1/garments (model_url = asset_url)
```

### 6-4. 에셋 생성 호출 (Post-Launch/internal)

Launch에서는 이 경로를 노출하지 않고, 카탈로그 의류는 사전 등록된 GLB를 사용한다.
- Post-Launch/internal `generate-3d`는 GPU gateway + async job/status 인프라를 전제로 한다
- 공개 `asset_status`는 `pending`/`processing`/`ready`/`failed` 4단계만 사용한다
- T-Pose, TRELLIS.2, rigging, optimize는 내부 trace 단계로만 관리한다

### 6-5. 신체 측정 + 핏 평가

```
1. 카메라 프레임 → MediaPipe Pose + Depth Anything V2 (병렬 추론)
2. 키포인트 33개 + segmentation mask + depth map → Body Measurer
   │  3-Path 측정:
   │    Path 1 (Premium ±1cm): 실루엣 너비 + depth → Ramanujan II 타원 둘레
   │    Path 2 (Standard ±2cm): 실루엣 너비 + BMI 연속 보간 depth ratio
   │    Path 3 (Estimate ±5cm): 키포인트 간 거리 + 고정 depth ratio
   │  11개 신체 치수 산출 (어깨너비/가슴둘레/허리둘레/힙둘레/키/좌·우 팔길이/좌·우 인심/몸통길이/목-엉덩이)
3. 신체 치수 + 의류 실측 치수 → Fit Evaluation Engine
   │  항목별 여유량 계산 → 핏 타입 분류 (slim/regular/oversize)
   │  적합도(%) + accuracy_grade (premium·standard·estimate) 산출
4. 평가 결과 → evaluationStore (Zustand) → UI 오버레이 갱신
5. 로그인 + 동의 세션일 때만 서버 저장 → POST /api/v1/body-measurements + POST /api/v1/fit-evaluations
```

### 6-6. 2D 이미지 시착 (Post-MVP 보조 경로)

```
1. 사용자가 3D 시착 화면의 "2D 이미지로도 보기" 패널을 연다
   또는 asset_status != ready 인 의류에서 image_2d를 primary로 진입한다
2. Next.js → POST /api/v1/image-fitting-sessions (multipart/form-data)
   │ user photo(+optional side photo) + garment_id + body metadata + optional outfit_state
3. FastAPI → private storage 저장 + GPU runtime 호출
4. GPU runtime:
   │ Gate 1 검증 → 신체 치수 추정 → Ease 분석 → FLUX 생성
5. FastAPI ← object key/분석 결과 저장 + fresh signed URL 발급
6. Next.js ← 세션 결과 렌더링
   │ 사이즈별 generated image + 부위별 ease 분석 표시
   │ guest mode면 viewer_token 보관, signed URL 만료 시 detail 재조회
```

---

## 7. 성능 최적화 전략

### 7-1. 에셋 로딩

| 전략 | 설명 |
|------|------|
| Draco 압축 | 메쉬 크기 80~90% 감소 |
| KTX2 텍스처 | GPU 네이티브 디코딩, 메모리 절약 |
| 지연 로딩 | 카탈로그는 썸네일만, 피팅 시 GLB 로드 |
| 캐시 | Service Worker + Cache API로 반복 로드 방지 |
| CDN | 정적 에셋 CDN 서빙 (지연 시간 감소) |

### 7-2. 렌더링

| 전략 | 설명 |
|------|------|
| LOD | 거리 기반 폴리곤 단계 조절 |
| VAT | 물리 시뮬 사전 베이킹 (런타임 연산 제거) |
| 인스턴싱 | 동일 재질 메쉬 배칭 |
| 해상도 조절 | 기기 성능에 따라 렌더 해상도 동적 조절 |

### 7-3. 네트워크

| 전략 | 설명 |
|------|------|
| 프리페치 | 다음 카탈로그 페이지 미리 로드 |
| Brotli 압축 | Nginx에서 정적 파일 Brotli 압축 |
| HTTP/2 | 멀티플렉싱으로 병렬 에셋 로드 |
| 이미지 최적화 | 썸네일 WebP 변환, 반응형 크기 |

---

## 8. 보안

| 영역 | 방안 |
|------|------|
| 인증 | JWT (HS256, 15분 만료) + Refresh Token(7일, HttpOnly 쿠키 권장) |
| 비밀번호 | bcrypt 해싱 (cost factor 12) |
| CORS | 허용 오리진 화이트리스트 |
| Rate Limiting | API 요청 제한 (60req/min per IP) |
| 파일 업로드 | 확장자/MIME 검증, 최대 50MB |
| HTTPS | TLS 1.3 (Let's Encrypt) |
| XSS | Content-Security-Policy 헤더 |
| SQL Injection | SQLAlchemy 파라미터 바인딩 |

### 개발 환경 HTTPS 설정

카메라 접근(`getUserMedia`)은 HTTPS가 필수이다. 로컬 개발 시:

1. **mkcert로 로컬 SSL 인증서 생성**:
   ```bash
   mkcert -install
   mkcert localhost 127.0.0.1
   ```

2. **Vite 설정** (`vite.config.ts`):
   ```typescript
   import fs from 'fs';
   export default defineConfig({
     server: {
       https: {
         key: fs.readFileSync('./localhost-key.pem'),
         cert: fs.readFileSync('./localhost.pem'),
       },
     },
   });
   ```

### 에러 핸들링 전략

**API 에러 응답 형식**:
```json
{
  "detail": "요청한 의류를 찾을 수 없습니다.",
  "code": "NOT_FOUND",
  "trace_id": "01J3Z9H8Q6K7V8W9X0Y1Z2A3B4"
}
```

**프론트엔드 에러 바운더리**: Next.js ErrorBoundary로 3D 씬 크래시 격리
**네트워크 장애**: TanStack Query의 retry + offline 감지로 자동 재시도
**카메라 권한 거부**: `image_fit_status='available'`면 2D 보조/대체 CTA, 아니면 정적 이미지 기반 카탈로그 미리보기

---

## 9. 부록 — Post-MVP SDK Architecture

> SDK 모듈화와 오프라인 지원은 Launch MVP 범위에 포함되지 않는다.
> 본 장은 외부 쇼핑몰 임베드 제품화를 검토할 때 참고하는 후속 설계 메모다.

### 9-1. 모듈 구조

```
@autofit/
├── core/              # 초기화, 설정, 라이프사이클
│   ├── AutoFitSDK.ts      # 메인 SDK 클래스
│   ├── config.ts          # SDK 설정 타입
│   └── events.ts          # 이벤트 시스템
├── body-tracker/      # MediaPipe + Depth Anything V2 통합
│   ├── BodyTracker.ts     # 통합 트래킹 매니저
│   ├── DepthSensor.ts     # Depth 모델 래퍼 (P2 계획, 현재 미구현)
│   └── PoseEstimator.ts   # MediaPipe 래퍼
├── fit-evaluator/     # 신체 측정 + 핏 평가
│   ├── BodyMeasurer.ts    # depth+키포인트 → 신체 치수
│   ├── FitEvaluator.ts    # 신체 vs 의류 치수 비교
│   └── types.ts           # 핏 타입, 측정 결과 타입
├── renderer/          # Three.js 렌더링
│   ├── SceneManager.ts    # 3D 씬 관리
│   ├── GarmentLoader.ts   # 의류 GLB 로더
│   └── FitOverlay.ts      # 핏 평가 오버레이 렌더러
└── ui/                # 선택적 UI 컴포넌트
    ├── TryOnWidget.tsx    # 시착 위젯
    └── FitPanel.tsx       # 핏 평가 패널
```

### 9-2. SDK 초기화 예시

```typescript
import { AutoFitSDK } from '@autofit/core';

const sdk = new AutoFitSDK({
  apiKey: 'af_live_abc123...',
  container: document.getElementById('try-on'),
  enableDepth: true,         // Depth Anything V2 활성화
  enableFitEvaluation: true, // 실시간 핏 평가 활성화
  offline: {
    enabled: true,           // 오프라인 모드 지원
    cacheModels: true,       // ONNX 모델 캐시
    cacheAssets: true,       // GLB 에셋 캐시
  },
});

await sdk.initialize();
await sdk.loadGarment('garment-id-123');
sdk.startTryOn();

// 핏 평가 결과 이벤트
sdk.on('fitEvaluation', (result) => {
  console.log(result.fitType);       // 'regular'
  console.log(result.suitabilityPct); // 87.5
  console.log(result.accuracyGrade);   // 'premium' | 'standard' | 'estimate'
});

> SDK 내부 타입은 camelCase를 사용하고, API 저장 시 snake_case로 매핑한다.
> - `suitabilityPct` → `suitability_pct`
> - `accuracyGrade` → `accuracy_grade`
```

### 9-3. 오프라인 지원 (Post-MVP)

| 캐시 대상 | 저장소 | 크기 | 갱신 주기 |
|-----------|--------|------|----------|
| ONNX 모델 (Depth Anything V2) | IndexedDB | ~25MB (FP16 Small) | 모델 버전 변경 시 |
| MediaPipe WASM + 모델 | Service Worker Cache | ~10MB | 라이브러리 업데이트 시 |
| GLB 의류 에셋 | IndexedDB | 에셋당 1~5MB | 에셋 업데이트 시 |
| 의류 카탈로그 JSON | IndexedDB | ~1MB | 1시간 TTL |

---

## 10. Baseline 마이그레이션 가이드

### 10.1 재활용 자산 목록

기존 webcam-baseline (Vanilla JS + Python) 구현에서 아래 자산을 Next.js+TypeScript 아키텍처로 포팅한다.

| 자산 | 원본 위치 | 포팅 대상 | 입력 타입 | 출력 타입 | 검증 기준 |
|------|----------|----------|---------|---------|----------|
| BMI 보정 팩터 (`_lerp_bmi_factor`) | `contract_api/service.py` | `src/ar/BodyMeasurer.ts` | `bmi: number` | `factor: number` | Python↔TS 수치 ±0.01cm |
| 타원 둘레 근사 (Ramanujan II) | `contract_api/service.py` | `src/ar/BodyMeasurer.ts` | `a: number, b: number` (반축, cm) | `circumference: number` (cm) | Python↔TS 수치 ±0.01cm |
| Depth ratio 상수 | `contract_api/service.py` | `src/ar/BodyMeasurer.ts` | — (상수) | `Record<BodyPart, number>` | 상수 동일성 |
| 3-Path 스케일 캘리브레이션 | `contract_api/service.py` | `src/ar/BodyMeasurer.ts` | `BodyMeasureInput` (silhouettePx?, depthM?, keypointPx, bmi) | `BodyMeasureResult` (cm, grade) | Python↔TS 수치 ±0.01cm |
| 품질 게이트 임계값 | `contract_api/contracts.py` | `src/ar/QualityGate.ts` | `BodyMeasureResult` | `QualityGateResult` (pass/fail, grade) | 임계값 동일성 |
| IoU ROI 추적 | `webcam-baseline/app.js:1032-1050` | `src/ar/PersonTracker.ts` | `BoundingBox[]` (현재 프레임) | `lockedBox: BoundingBox` | IoU 결과 동일성 — **❌ 미포팅** (PersonLock 기능 미구현, 실루엣 추출만 완료) |
| Luma/Blur 측정 | `webcam-baseline/app.js:901-965` | `src/ar/LightEstimator.ts` | `ImageData` (ROI) | `{ luma: number, blur: number, isBacklit: boolean }` | 값 동일성 — **❌ 미포팅** (현재 `throw Error` 셸, 전체 미구현) |

### 10.2 아키텍처 전환 경로

```
Vanilla JS (webcam-baseline/app.js)     Next.js + TypeScript (frontend/src/)
──────────────────────────────          ──────────────────────────────────
단일 파일, 글로벌 상태               →  모듈별 분리, Zustand 상태관리
직접 DOM 조작                       →  Next.js 컴포넌트 + R3F 씬 그래프
Python 측정 로직 (service.py)       →  TypeScript 포팅 (BodyMeasurer.ts)
YOLO ROI 추적 (app.js)             →  PersonTracker.ts (IoU 로직 재활용)
Luma/Blur 측정 (app.js)            →  LightEstimator.ts (방향 추정 확장)
```

### 10.3 측정 로직 포팅 검증 기준

- Python 서비스와 TypeScript 구현 간 동일 입력에 대해 **±0.01cm 이내** 수치 동일성 보장
- 단위 테스트: 6명 GT 데이터셋 기준 MAE 비교
- 상수 값(depth ratio, BMI factor 등) 동일성 자동 검증 스크립트 제공

### 10.4 교차 검증 방법론

Python baseline과 TypeScript 포팅 간 동일성을 보장하기 위해 아래 3-레이어 검증을 적용한다.

#### 레이어 1: 상수 동일성 검증

```typescript
// scripts/verify_constants.ts
import { DEPTH_RATIOS_SILHOUETTE, DEFAULT_BMI_FACTOR } from '../src/ar/BodyMeasurer';
import pythonConstants from './python_constants.json'; // Python service.py에서 추출

assert(DEPTH_RATIOS_SILHOUETTE.shoulder === pythonConstants.shoulder, 'shoulder ratio mismatch');
assert(DEPTH_RATIOS_SILHOUETTE.waist   === pythonConstants.waist,    'waist ratio mismatch');
assert(DEFAULT_BMI_FACTOR              === pythonConstants.bmi_factor,'BMI factor mismatch');
```

#### 레이어 2: 수치 동일성 검증 (입력 고정)

동일 입력 벡터에 대해 Python `service.py`와 TypeScript `BodyMeasurer.ts` 출력이 ±0.01cm 이내인지 확인한다.

| 검증 대상 | 입력 픽스처 | 허용 오차 |
|---------|-----------|---------|
| `_lerp_bmi_factor` | BMI 18.0 / 22.0 / 27.0 / 32.0 | ±1e-6 |
| 타원 둘레 Ramanujan II | a=20, b=13 / a=25, b=16 | ±0.01cm |
| 3-Path 캘리브레이션 (Path 1) | silhouettePx=320, depthM=0.18 | ±0.01cm |
| 3-Path 캘리브레이션 (Path 2) | silhouettePx=280, bmi=22.5 | ±0.01cm |
| 3-Path 캘리브레이션 (Path 3) | keypointPx=260 | ±0.01cm |

#### 레이어 3: GT 데이터셋 회귀 검증

6명 GT 데이터셋(`docs/benchmark/gt-reports/`)을 기준으로 TypeScript 포팅 전후 MAE가 동일 범위 내인지 확인한다.

```bash
# 검증 스크립트 (포팅 완료 후 실행)
python scripts/gt_benchmark.py --mode ts-ported --grade premium
# 기대: MAE ≤ Python baseline MAE + 0.1cm
```
