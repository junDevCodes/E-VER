# 다음 작업 계획서 — 프로덕션 스캐폴딩 완료 + AR 코어 구현 스프린트 (2026-03-09)

> **[현재 모드]** 온라인 전용 — 센서(HC-SR04, MPU6050) 미도착, Track S 보류 유지
>
> **[스프린트 목표]** 프로덕션 스택 위에서 AR 가상 피팅 코어 로직 구현
> - Kalidokit v2 PoC → 측정 로직 TS 포팅 → AR 2D 오버레이 MVP → 백엔드 API 구현
>
> **[하드웨어 현황]**
> - 보유: 노트북(웹캠), RPi4, USB 웹캠, 9V 배터리, USB to C 케이블
> - 미보유: HC-SR04 초음파 센서, MPU6050 IMU, 점퍼선/브레드보드

---

## 0) 현재 상태 요약 (2026-03-09)

### 완료 항목 (Phase 1 ~ 2D + 스캐폴딩)

**Phase 1: 계약 API + 측정 엔진**
- `accuracy_grade` 3등급 리팩토링 (premium / standard / estimate)
- FastAPI 계약 API 구현 (`contract_api/`)
- `service.py` 버그 수정 2건 (side_alignment None 접근, accuracy_grade_met 단일 소스)
- `foot_y_ratio > 1` clamp 수정 (SCHEMA_MISMATCH 방지)
- E2E API 호출 검증 (status=pass, accuracy_grade: standard, 200 OK)
- 정책 회귀 5항목 통과 (원본 저장 0건, TTL, SCHEMA_MISMATCH, 로그 버전, 회귀 테스트)

**Phase 2A: Depth Anything ONNX 통합**
- Depth Anything V2 Metric Indoor Small ONNX 통합
- 비동기 전환 완료 (WASM ~8.9초, non-blocking)
- 기하 보정 계수 적용 (shoulder×3.0, waist×7.0)
- Depth 세션 프리로드: 카메라 초기화 시 백그라운드 호출

**Phase 2B: 캡처 안정화**
- timestamp 가드 +1ms, `stableFrames` 점진 감소(−3), `BOTTOM_BAND_RATIO` 0.08→0.15
- 캡처 루프 안정성 개선 3건

**Phase 2C: 실루엣 기반 측정**
- PoseLandmarker 세그멘테이션 마스크 활성화
- 실루엣 너비 기반 너비/둘레 측정 교체 (프론트 + 백엔드)
- BMI 보정 계수 재캘리브레이션 (silhouette factor)
- 실루엣 마스크 오버레이 시각화 (OffscreenCanvas, emerald 20%)
- 측정 밴드 수평선, 스켈레톤 간소화

**Phase 2D: 수식 검증 + 상수 캘리브레이션**
- `_lerp_bmi_factor()` 연속 선형 보간
- `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS_SILHOUETTE`: shoulder 0.58, waist 0.65
- `DEFAULT_BMI_CIRCUMFERENCE_FACTOR`: 0.88
- 1-step 전환: **NO-GO 확정** (정면 depth body thickness 물리적 한계)
- GT 6명×5회 벤치마크 완료 → 전항목 FAIL (인심만 PASS)

**프로덕션 스캐폴딩 (2026-03-09 완료)**
- `frontend/`: React 18.3 + Vite 6 + R3F 8.18 + Three.js 0.172 + Tailwind 3.4
- `backend/`: FastAPI + SQLAlchemy + asyncpg + Alembic + uv
- `infra/`: Docker Compose (nginx + api + postgres + redis + prometheus + grafana)
- AR 모듈 스텁 생성: BodyTracker, PoseMapper, BodyMeasurer, QualityGate 등
- R3F 씬 스텁 생성: TryOnScene, CameraFeed, LightingSetup, MaterialVariant
- Kalidokit v2 인라인 포크 디렉토리 준비 (`src/lib/kalidokit/`)
- 백엔드 모델/라우터/서비스 스텁: User, Garment, GarmentSize, Measurement
- 59 pytest 통과 (contract_api)

### 현재 스프린트 대상

| # | 작업 | 우선도 | 상태 |
|---|------|--------|------|
| Step 5 | Kalidokit v2 PoC (Tier B) | HIGH | **✅ 코드 완료** ⚠️ 실행 테스트 미완 |
| Step 6 | 측정 로직 TS 포팅 | HIGH | **✅ 코드 완료** (96 vitest PASS) ⚠️ 실행 테스트 미완 |
| Step 6b | 트래킹+측정 통합 인프라 | HIGH | **✅ 코드 완료** ⚠️ 실행 테스트 미완 |
| Step 7 | AR 2D 오버레이 MVP | HIGH | **부분 완료** (GarmentWarper+GarmentLoader 구현, 의류 에셋+씬 통합 미완) |
| Step 8 | 백엔드 API 구현 | MED | **착수 대기** |
| Step 9 | 기획 문서 보완 | LOW | **착수 대기** |
| Phase 2E | GT 기반 측정 보정 | LOW | **병행 진행** |
| 기술 검토 | autofit-v2-technical-review.md | — | **✅ 완료** |

---

## 1) 스프린트 명칭

`프로덕션 스캐폴딩 완료 + AR 코어 구현 스프린트`

---

## 2) 아키텍처 (updated)

```
frontend/ (React 18.3 + R3F 8.18 + Three.js 0.172)
  src/ar/                — AR 코어 모듈
    BodyTracker.ts         MediaPipe v2 랜드마크 스트리밍
    PoseMapper.ts          랜드마크 → 3D 포즈 변환 (Kalidokit 연동)
    BodyMeasurer.ts        실루엣 + 깊이 기반 신체 측정 (TS 포팅)
    QualityGate.ts         품질/정렬 게이트 (accuracy_grade 3등급)
    BodyMeshManager.ts     SMPL-X 바디 메시 관리
    ClothSimulator.ts      의류 시뮬레이션
    GarmentLoader.ts       의류 에셋 로더
    LightEstimator.ts      조명 추정
    PersonTracker.ts       사용자 인식/추적
    index.ts               배럴 export
  src/scene/             — R3F 3D 씬
    TryOnScene.tsx         메인 피팅 씬 컨테이너
    CameraFeed.tsx         웹캠 백그라운드 텍스처
    LightingSetup.tsx      3포인트 조명
    MaterialVariant.tsx    PBR 재질 전환
  src/lib/kalidokit/     — Kalidokit v2 MediaPipe 어댑터 (인라인 포크)
    index.ts               v2 어댑터 엔트리
  src/components/        — React UI 컴포넌트
  src/hooks/             — React 훅 (useBodyTracker, useMeasurement 등)
  src/stores/            — Zustand 상태 관리
  src/api/               — React Query API 클라이언트
  src/types/             — TypeScript 타입 정의

backend/ (FastAPI + SQLAlchemy + asyncpg + Alembic)
  app/api/v1/            — REST 엔드포인트
    auth.py                JWT 인증 (회원가입, 로그인, 토큰 갱신)
    garments.py            의류 CRUD + 사이즈 차트
    measurements.py        신체 측정 CRUD
    fitting.py             핏 평가 + 추천
  app/models/            — SQLAlchemy ORM
    user.py                User
    garment.py             Garment + GarmentSize
    measurement.py         Measurement
  app/core/              — 인프라 계층
    database.py            asyncpg 풀, 세션 팩토리
    security.py            JWT + bcrypt
    redis.py               Redis 캐시
  app/schemas/           — Pydantic v2 요청/응답 스키마
  app/services/          — 비즈니스 로직
    auth_service.py
    garment_service.py
    measurement_service.py
  alembic/               — DB 마이그레이션

infra/ (Docker Compose)
  docker-compose.yml     — 프로덕션 구성
  docker-compose.dev.yml — 개발 오버라이드
  nginx/                 — 리버스 프록시 + 정적 서빙
  prometheus/            — 메트릭 수집
  grafana/               — 모니터링 대시보드
  서비스: nginx + api + postgres + redis + prometheus + grafana

webcam-baseline/         — 기존 프로토타입 (참조용, 프론트엔드 로직 TS 포팅 소스)
contract_api/            — 기존 측정 로직 (참조용, TS 포팅 소스)
```

---

## 3) 작업 상세

### Step 1~4: 프로토타입 측정 파이프라인 ✅ DONE

프로토타입 단계에서 완료된 항목들:

- **Step 1**: Depth Anything V2 ONNX 브라우저 실기 검증 — PASS
- **Step 2**: 감도 파라미터 튜닝 — 캡처 성공률 안정화
- **Step 3**: GT 벤치마크 6명×5회=30세트 실행 — CONDITIONAL PASS
- **Step 4**: 1-step 전환 Go/No-Go — **NO-GO 확정** (2-step front+side 유지)
- **스캐폴딩**: frontend + backend + infra 디렉토리 구조 생성, 스텁 파일 배치 — **DONE**

---

### Step 5: Kalidokit v2 PoC ✅ 코드 완료 — ⚠️ 실행 테스트 미완

**목적**: MediaPipe v2 Holistic 랜드마크 → VRM 본 회전 변환이 실시간으로 동작하는지 검증

**착수 조건**: 스캐폴딩 완료 (충족)

**현재 상태**: Tier B(직접 쿼터니언) 코드 구현 완료. 브라우저 실행 통한 Go/No-Go 판정은 미완.
- `src/lib/kalidokit/index.ts` — 직접 쿼터니언 포즈 솔버 + 1-Euro 필터
- `src/ar/PoseMapper.ts` — VRM 13개 본 매핑 + solvePose
- `src/ar/BodyMeshManager.ts` — GLTFLoader + VRMLoaderPlugin

#### 배경

- Kalidokit 공식은 MediaPipe v1(레거시 API) 전용
- MediaPipe Tasks Vision v2는 출력 형식이 다름 (NormalizedLandmark, worldLandmarks)
- 어댑터 레이어가 필요하며, 실패 시 대안 경로로 전환

#### 구현 계획

**Tier A: v2 어댑터 (최우선)**
```
src/lib/kalidokit/index.ts
  - MediaPipe v2 NormalizedLandmark[] → v1 Results 형식 변환
  - Kalidokit.Face.solve() / Pose.solve() / Hand.solve() 호출
  - 출력: VRM bone rotation (Euler/Quaternion)
```

**Tier B: 포크 + 직접 수정 (Tier A 실패 시)**
```
src/lib/kalidokit/
  - Kalidokit 소스 인라인 포크
  - v2 landmark 형식 직접 처리하도록 내부 수정
  - face/pose/hand solver 각각 v2 호환
```

**Tier C: 직접 쿼터니언 계산 (Tier A+B 모두 실패 시)**
```
src/ar/PoseMapper.ts
  - MediaPipe worldLandmarks → 관절각 직접 계산
  - 벡터 외적/내적 기반 쿼터니언 생성
  - VRM HumanBone 매핑 테이블 수동 정의
```

#### Go/No-Go 판정 기준

| 항목 | PASS 기준 |
|------|-----------|
| T-pose 팔 회전 | 좌/우 팔 ±10° 이내 정합 |
| T-pose 다리 회전 | 좌/우 다리 ±10° 이내 정합 |
| 실시간 FPS | ≥20fps (랜드마크→회전 변환 단독) |
| 정면 자세 안정성 | 5초간 정지 시 떨림 <5° |

**GO 시**: Step 6~7 진행
**NO-GO 시**: Tier B → Tier C 순차 시도, 전부 실패 시 AR 방향 재검토

---

### Step 6: 측정 로직 TS 포팅 ✅ 코드 완료 — ⚠️ 실행 테스트 미완

**목적**: 프로토타입 Python 측정 로직을 프로덕션 TypeScript로 이식

**착수 조건**: Step 5 Tier A/B/C 중 하나 GO

**현재 상태**: 전체 포팅 완료 + 96 vitest PASS. 브라우저 실시간 E2E 검증 미완.
- `lerpBmiFactor()` — BMI 보간 (keypoint/silhouette 별도 브레이크포인트)
- `ellipsePerimeter()` — Ramanujan II 근사
- `BodyMeasurer.measure()` — 전체 파이프라인 (3-path 스케일 + 실루엣 우선 + 둘레 + 길이)
- `MeasurementResult` — 14개 필드 (heightCm, shoulderWidthCm, ...Cm 접미사 통일)
- Python↔TS 교차 검증: `cross_validate_ts_py.py` → 70건 모두 ±0.01cm 이내

**Step 6b 추가 구현** (트래킹+측정 통합 인프라):
- `useCameraStream` 훅 — getUserMedia + 비디오 공유
- `BodyTracker.ts` — PoseLandmarker v2 + GPU→CPU 폴백 + segmentationMask
- `PersonTracker.ts` — 실루엣 너비 추출 + arm clipping (PoC-3)
- `useBodyTracking` 훅 — PersonTracker 실루엣 통합
- `useMeasurement` 훅 — BodyMeasurer 호출 래퍼
- `tryOnStore` — userHeightCm/userWeightKg 필드 추가
- `MeasurementOverlay.tsx` + `UserInputForm.tsx` — UI 컴포넌트
- `tsc --noEmit` 0건 신규, `vite build` 성공

#### 포팅 대상

| Python 소스 | TypeScript 대상 | 핵심 로직 |
|-------------|----------------|----------|
| `contract_api/service.py` | `src/ar/BodyMeasurer.ts` | 측정 엔진 전체 |
| `contract_api/contracts.py` | `src/ar/QualityGate.ts` | 품질 게이트 + 스키마 |

#### BodyMeasurer.ts 포팅 항목

```typescript
// 1. BMI 연속 보간
_lerpBmiFactor(bmi: number): number
  // BMI 구간별 선형 보간 (underweight~obese)
  // Python: _lerp_bmi_factor()

// 2. Ramanujan II 타원 둘레
ramanujanEllipseCircumference(a: number, b: number): number
  // h = ((a-b)/(a+b))^2
  // C ≈ π(a+b)(1 + 3h/(10+√(4-3h)))

// 3. 깊이 비율 상수
CIRCUMFERENCE_DEPTH_RATIOS_SILHOUETTE = {
  shoulder: 0.58, chest: 0.62, waist: 0.65, hip: 0.60
}
CIRCUMFERENCE_DEPTH_RATIOS_KEYPOINT = {
  shoulder: 0.60, chest: 0.65, waist: 0.71, hip: 0.63
}

// 4. 3-path 캘리브레이션
//    - 실루엣 + depth → premium
//    - 실루엣만 → standard
//    - keypoint 폴백 → estimate

// 5. 해부학적 타당성 범위 검증
ANATOMICAL_RANGES = {
  shoulder_width: [25, 75],
  waist_width: [20, 65],
  arm_length: [30, 80],
  // ...
}
```

#### QualityGate.ts 포팅 항목

```typescript
// accuracy_grade 3등급 판정
type AccuracyGrade = 'premium' | 'standard' | 'estimate'

// 품질 임계값
QUALITY_THRESHOLDS = {
  premium:  { kpMin: 0.8, motionMax: 0.010, stableN: 20 },
  standard: { kpMin: 0.6, motionMax: 0.015, stableN: 15 },
  estimate: { kpMin: 0.4, motionMax: 0.025, stableN: 10 },
}

// 정렬 게이트
interface AlignmentCheck {
  headYRatio: number    // ≤0.40
  footYRatio: number    // ≥0.85
  bodySpanRatio: number // ≥0.50
}
```

#### 검증 기준

| 항목 | 기준 |
|------|------|
| 수치 동등성 | Python ↔ TS 동일 입력 시 차이 ≤ 0.01cm (10 test cases) |
| Vitest 테스트 | BodyMeasurer + QualityGate 단위 테스트 PASS |
| 타입 안전성 | `tsc --noEmit` 에러 0건 |

---

### Step 7: AR 2D 오버레이 MVP — 부분 완료

**목적**: 측정 완료 후 웹캠 위에 의류 이미지를 실시간 정합하여 가상 피팅 구현

**착수 조건**: Step 6 포팅 완료 + 수치 동등성 확인 (충족)

**현재 상태**: GarmentWarper TPS 엔진 + GarmentLoader 구현 완료. 의류 에셋 준비 + 씬 통합 미완.
- `src/ar/GarmentWarper.ts` (~338행) — TPS r²·log(r) 커널, 20×20 메시, 12-16 제어점
- `src/ar/GarmentLoader.ts` — GLTFLoader + DRACOLoader + in-memory 캐시
- `src/ar/index.ts` — barrel export 추가 완료

#### 구현 범위

**1. R3F Canvas + 웹캠 배경** (스캐폴딩 완료)
- `TryOnScene.tsx`: R3F Canvas 컨테이너
- `CameraFeed.tsx`: 웹캠 스트림 → Three.js VideoTexture 배경

**2. MediaPipe v2 랜드마크 스트리밍**
- `BodyTracker.ts`: PoseLandmarker + 세그멘테이션 마스크
- 33 keypoint 실시간 스트리밍 (≥25fps)
- 세그멘테이션 마스크로 사람/배경 분리

**3. 앵커 매핑 (MediaPipe 33 → 의류 앵커)**

| 앵커 | 랜드마크 | 설명 |
|------|---------|------|
| 왼쪽 어깨 | idx 11 | LEFT_SHOULDER |
| 오른쪽 어깨 | idx 12 | RIGHT_SHOULDER |
| 어깨 중점 | (11+12)/2 | 넥라인 기준 |
| 왼쪽 허리 | idx 23 | LEFT_HIP |
| 오른쪽 허리 | idx 24 | RIGHT_HIP |
| 허리 중점 | (23+24)/2 | 허리밴드 기준 |
| 왼쪽 무릎 | idx 25 | LEFT_KNEE (하의 기장) |
| 오른쪽 무릎 | idx 26 | RIGHT_KNEE |

**4. TPS 워핑 (Thin Plate Spline)**
- 소스 앵커: 의류 이미지 내 고정 포인트
- 타겟 앵커: MediaPipe 랜드마크 → 화면 좌표 변환
- 워핑 후 신체 위에 의류 이미지 합성
- GPU 가속: WebGL 셰이더 또는 R3F 커스텀 머티리얼

**5. 스케일 매핑 (BodyMeasurer 연동)**
```
의류 가로 스케일 = shoulder_width_cm / 의류_기준_어깨폭_cm
의류 세로 스케일 = torso_length_cm   / 의류_기준_기장_cm
```

**6. 사이즈 추천 로직** (측정값 → S/M/L)
```
어깨 너비: XS<35, S<38, M<41, L<44, XL≥44 (cm)
가슴 둘레: XS<82, S<88, M<94, L<100, XL≥100 (cm)
허리 둘레: XS<68, S<73, M<78, L<83, XL≥83 (cm)
```

**7. 의류 에셋 파이프라인**
- 의류 정면 사진 → 배경 제거 (rembg 또는 remove.bg API)
- PNG 저장 + 앵커 포인트 JSON 메타 생성
- `frontend/public/garments/` 에 저장

#### 완료 기준

| 항목 | 기준 |
|------|------|
| 기본 오버레이 | 고정 자세에서 의류 이미지가 신체에 자연스럽게 정합 |
| 스케일 자동 조정 | 다른 체형(측정값 변경) 시 의류 크기 자동 변환 |
| 렌더링 성능 | 30fps 이상 유지 |
| 사이즈 추천 | S/M/L 추천 텍스트 UI 표시 |

---

### Step 8: 백엔드 API 구현

**목적**: 프론트엔드와 연동할 프로덕션 REST API 구현

**착수 조건**: 스캐폴딩 완료 (충족, Step 5~7과 병행 가능)

#### Auth 엔드포인트 (`app/api/v1/auth.py`)

| 메서드 | 경로 | 설명 |
|--------|------|------|
| POST | `/api/v1/auth/register` | 회원가입 (bcrypt 해시) |
| POST | `/api/v1/auth/login` | 로그인 → JWT 액세스 + 리프레시 토큰 |
| POST | `/api/v1/auth/refresh` | 토큰 갱신 |
| GET | `/api/v1/auth/me` | 현재 사용자 정보 |

#### Garment 엔드포인트 (`app/api/v1/garments.py`)

| 메서드 | 경로 | 설명 |
|--------|------|------|
| GET | `/api/v1/garments` | 의류 목록 (페이지네이션) |
| GET | `/api/v1/garments/{id}` | 의류 상세 + 사이즈 차트 |
| POST | `/api/v1/garments` | 의류 등록 (관리자) |
| PUT | `/api/v1/garments/{id}` | 의류 수정 (관리자) |
| DELETE | `/api/v1/garments/{id}` | 의류 삭제 (관리자) |

#### Measurement 엔드포인트 (`app/api/v1/measurements.py`)

| 메서드 | 경로 | 설명 |
|--------|------|------|
| POST | `/api/v1/measurements` | 신체 측정 결과 저장 |
| GET | `/api/v1/measurements` | 내 측정 이력 |
| GET | `/api/v1/measurements/{id}` | 측정 상세 |
| DELETE | `/api/v1/measurements/{id}` | 측정 삭제 |

#### Fitting 엔드포인트 (`app/api/v1/fitting.py`)

| 메서드 | 경로 | 설명 |
|--------|------|------|
| POST | `/api/v1/fitting/evaluate` | 핏 평가 (측정 ID + 의류 ID → 사이즈 추천) |
| GET | `/api/v1/fitting/history` | 핏 평가 이력 |

#### 구현 체크리스트

- [ ] Alembic 초기 마이그레이션 (User, Garment, GarmentSize, Measurement)
- [ ] JWT + bcrypt 인증 미들웨어
- [ ] Garment CRUD + 사이즈 차트 로직
- [ ] Measurement CRUD + accuracy_grade 저장
- [ ] Fit evaluation 엔진 (측정값 vs 사이즈 차트 비교)
- [ ] Pydantic v2 요청/응답 스키마 (`app/schemas/`)
- [ ] pytest 단위 + 통합 테스트
- [ ] Docker Compose 연동 검증 (postgres + redis + api)

---

### Step 9: 기획 문서 보완 작업 (병행 — 문서 이슈 8건 대처)

**목적**: 설계 문서(`docs/design/`, `docs/planning/`) 정밀 검토 결과 발견된 이슈 8건을
순서대로 해당 문서에 직접 반영하여 팀 전체 설계 정합성 확보

**착수 조건**: 즉시 착수 가능 (Step 5~8과 병행, 코드 의존성 없음)

#### 긴급 (블로커) — 즉시 처리

**[이슈 1] `docs/design/AR_BODY_TRACKING.md` + `docs/planning/REQUIREMENTS_SPECIFICATION.md`**
- Kalidokit v2 Go/No-Go 절 추가: PoC 판정 기준 + Tier A→B→C 폴백 경로 + 일정 버퍼 3일
- FR-001 전제 조건에 PoC 게이트 주석 추가

**[이슈 8] `docs/design/ASSET_PIPELINE.md`**
- 리깅 4단계 프로세스 명확화 (TRELLIS.2 → Blender 반자동 → Robust Weight Transfer → 검증)
- Fallback 경로 명시 (CLO3D/MD 수동 의류 우선 사용)
- 기술 위험 2번 소요 기준 구체화 (1벌 기준 1주 → 전체 N벌 계획으로 확장)

#### 높음 — 주간 내 처리

**[이슈 3] `docs/planning/REQUIREMENTS_SPECIFICATION.md` + `docs/planning/TECH_STACK_AND_ARCHITECTURE.md`**
- FR-008 P2 근거 수정: "기술 불확실" → "Python 베이스라인 검증 완료, 웹 포팅은 일정 우선순위 P2"
- TECH_STACK 2.2b 스코프 조정 주석 동일하게 수정

**[이슈 6] `docs/planning/REQUIREMENTS_SPECIFICATION.md` + `docs/planning/TECH_STACK_AND_ARCHITECTURE.md`**
- FR-001-12 우선순위 P0 → P1 통일, 미구현 폴백 수용 기준 추가
- Stage 1(IoU Lock) P0 유지, Stage 2/3 P1/P2로 명시

#### 중간 — 이번 스프린트 내 처리

**[이슈 7] `docs/design/AR_BODY_TRACKING.md` + `docs/design/ASSET_PIPELINE.md`**
- 바디 프리셋 12종 선택 알고리즘 절 추가 (어깨+키+힙 기준, 성별 직접 입력)
- `ASSET_PIPELINE.md`에 프리셋 기준 치수 테이블 추가

**[이슈 2] `docs/design/WEBAR_ARCHITECTURE.md`**
- 마이그레이션 테이블(10.1)에 입출력 타입 열 추가
- 자동 검증 방법론 절 추가 (`scripts/gt_benchmark.py` 활용 교차 검증 절차)

**[이슈 4] `docs/design/AR_BODY_TRACKING.md`**
- 실루엣 ↔ 3D 렌더 연동 절 추가 (DepthTexture 활용, keypoint 폴백 경로)
- 기술 위험 3번 상태 갱신

#### 낮음

**[이슈 5] `docs/planning/REQUIREMENTS_SPECIFICATION.md`**
- NFR-001-13/14에 단서 추가: `(1회 추론, 모델 로드 이후 기준)`
- Depth 초기화 NFR 항목 신설: `< 15초 (WASM, 첫 로드 기준)`

#### 완료 기준

| 항목 | 기준 |
|------|------|
| 이슈 1, 8 (긴급) | 해당 문서 수정 완료 + 팀 리뷰 통과 |
| 이슈 3, 6 (높음) | 해당 문서 수정 완료 |
| 이슈 2, 4, 7 (중간) | 해당 문서 수정 완료 |
| 이슈 5 (낮음) | 해당 문서 수정 완료 |

---

### Phase 2E: GT 기반 측정 보정 (병행 — 낮은 우선도)

> GT 벤치마크 6명 30세트 분석 결과, 3가지 구조적 문제를 단계적으로 보정.
> 프로덕션 AR 작업과 병행하며, TS 포팅 시 보정 계수를 함께 반영.

#### E-1. Scale 안정화 + 해부학적 타당성 검증 (P0)

**목적**: 이상치율 23% → <5% 감소

| 항목 | 현재 | 목표 | 방법 |
|------|------|------|------|
| scale 하한 | 없음 | 0.05 cm/px | `scale_cm_per_px < 0.05` 시 measurable=False |
| scale 상한 | 10.0 | 0.25 cm/px | 기존 10.0 → 0.25로 강화 |
| 해부학적 범위 | 없음 | 부위별 범위 | 범위 이탈 부위 null 처리 |

해부학적 타당성 범위:

| 부위 | 최소 | 최대 |
|------|------|------|
| 어깨 너비 | 25cm | 75cm |
| 허리 너비 | 20cm | 65cm |
| 팔 길이 | 30cm | 80cm |
| 다리 길이 | 50cm | 120cm |
| 몸통 길이 | 25cm | 70cm |
| 인심 길이 | 40cm | 100cm |
| 둘레 | 너비×1.5 | 너비×4.0 |

#### E-2. 팔 제외 실루엣 — Keypoint 체간 클리핑 (P1)

**목적**: 허리 너비 +79.7% → ±10%, 어깨 너비 +15.9% → ±5%

**핵심 알고리즘**:
```
extractTorsoSilhouetteWidthAtY(mask, y, landmarks):
  1. 해당 Y 높이의 체간 좌우 keypoint x좌표 획득
     - 어깨 높이: shoulder(11,12).x ± margin(~15px = 4cm)
     - 허리 높이: hip(23,24).x ± margin(~30px = 8cm)
  2. 전체 실루엣 좌우 경계를 keypoint 클리핑 범위 내로 제한
  3. 클리핑된 범위 내 실루엣 좌우 경계 반환

하이브리드 너비 = max(keypoint 너비, clipped 실루엣 너비)
```

#### E-3. GT 기반 길이 보정 계수 (P2)

GT 6명 회귀 기반 보정 계수:

| 부위 | 편향 | 보정 계수 | 적용 수식 |
|------|------|---------|----------|
| 팔 길이 | +17.4% | ×0.85 | `arm_cm *= 0.85` |
| 다리 길이 | -17.3% | ×1.20 | `leg_cm *= 1.20` |
| 몸통 길이 | +27.1% | ×0.78 | `torso_cm *= 0.78` |
| 인심 | +3.9% | ×0.96 | `inseam_cm *= 0.96` |

- `WEBCAM_LENGTH_CORRECTION_FACTORS` 상수 dict로 관리
- TS 포팅 시 `BodyMeasurer.ts`에 동일 상수 반영

#### E-4. GT 재벤치마크 (보정 후)

- E-1~E-3 코드 반영 후 동일 6명 × 5회 재측정
- 목표: 핵심 치수 MAE ≤ 2.0cm, 둘레 MAE ≤ 3.5cm, 이상치율 <5%

---

## 4) Track S — 오프라인 사전 검증 (RPi4 + 센서, 하드웨어 대기 중)

> **[상태]** 센서(HC-SR04, MPU6050) + 점퍼선/브레드보드 미도착으로 전면 보류.
> 센서 도착 즉시 아래 단계를 순차 진행하여 오프라인 측정 스테이션 구축.

### 보유 장비

| 장비 | 상태 |
|------|------|
| RPi4 | 보유 |
| USB 웹캠 | 보유 |
| 9V 배터리 | 보유 (RPi4 직결 불가 — 5V 3A 필요) |
| USB to C 케이블 | 보유 |

### 필요 장비 (미도착)

| 장비 | 용도 |
|------|------|
| HC-SR04 초음파 센서 | 거리 측정 (2~400cm) |
| MPU6050 IMU | 틸트 보정 (센서 기울기 감지) |
| 점퍼선 + 브레드보드 | GPIO 배선 |
| 저항 (1kΩ + 2kΩ) | ECHO 5V→3.3V 전압분배기 |

### 센서 도착 후 실행 계획

| Phase | 작업 | 예상 소요 |
|-------|------|----------|
| S-1 | RPi4 전원 확보 + 부팅 검증 | 30분 |
| S-2 | USB 웹캠 인식 + 프레임 캡처 | 30분 |
| S-3 | sensor_server.py Mock 모드 전체 테스트 | 1시간 |
| S-4 | contract_api 서버 RPi4 실행 + pytest | 1시간 |
| S-5 | 네트워크 통합 (노트북 → RPi4) | 1시간 |
| S-6 | RPi4 성능 프로파일링 | 30분 |
| S-7 | HC-SR04 실제 GPIO 배선 + 거리 측정 | 2시간 |
| S-8 | MPU6050 I2C 연결 + 틸트 보정 실측 | 2시간 |
| S-9 | 센서 스테이션 통합 (Track W + Track S) | 2시간 |

---

## 5) 작업 순서 및 의존성

```
[완료] Step 1~4: 프로토타입 측정 파이프라인 + 스캐폴딩
         │
         ▼
Step 5: Kalidokit v2 PoC ─────────────────────────────────────────────┐
  └─ Tier A(어댑터) → Tier B(포크) → Tier C(직접 쿼터니언)            │
  └─ Go/No-Go: T-pose ±10°, ≥20fps                                  │
                                                                      │
         ┌────────────────── GO ──────────────────┐                   │
         ▼                                         ▼                  │
Step 6: 측정 로직 TS 포팅            Step 8: 백엔드 API 구현          │
  └─ service.py → BodyMeasurer.ts       └─ Auth, Garment, Measurement │
  └─ contracts.py → QualityGate.ts      └─ Fitting endpoint           │
  └─ Python↔TS ±0.01cm 동등성          └─ Alembic migration           │
         │                                         │                  │
         ▼                                         │                  │
Step 7: AR 2D 오버레이 MVP ◀───────────────────────┘                  │
  └─ CameraFeed + BodyTracker 연동                                    │
  └─ TPS 워핑 + 스케일 매핑                                           │
  └─ 사이즈 추천 UI                                                   │
         │                                                            │
         ▼                                                            │
[이후] AR 2.5D → AR 3D (SMPL-X + TRELLIS.2)                          │
                                                                      │
                                                                      │
[병행] Phase 2E: GT 보정 ────────────────────────────────── (낮은 우선도)
  └─ E-1: Scale 안정화                                                │
  └─ E-2: 팔 제외 클리핑                                              │
  └─ E-3: 길이 보정 계수                                              │
  └─ E-4: GT 재벤치마크                                               │
  └─ TS 포팅 시 보정 상수 함께 반영 ─────────────────── Step 6에 합류  │
                                                                      │
[대기] Track S: 센서 도착 시 재개 ─────────────────────────────────────┘
```

---

## 6) 완료 기준 (DoD)

### 이번 스프린트 필수

| 항목 | 기준 |
|------|------|
| Kalidokit v2 PoC | T-pose 팔/다리 ±10° 정합, ≥20fps, 떨림 <5° |
| 측정 로직 TS 포팅 | Python ↔ TS 수치 동등성 ±0.01cm (10 test cases) |
| AR 2D 오버레이 | 의류 1벌 이상 실시간 오버레이 + 30fps + 사이즈 추천 |
| 백엔드 Auth | 회원가입/로그인/토큰갱신 정상, JWT 검증 미들웨어 |
| 백엔드 Garment | CRUD + 사이즈 차트 조회 |
| 백엔드 Measurement | 측정 결과 저장/조회 |
| 백엔드 Fitting | 핏 평가 엔드포인트 정상 응답 |
| Docker 통합 | `docker compose up` 으로 전체 스택 기동 확인 |

### 이번 스프린트 선택 (병행)

| 항목 | 기준 |
|------|------|
| Phase 2E Scale 안정화 | 이상치율 <5% |
| Phase 2E 팔 제외 클리핑 | 허리 너비 오차 ±10% 이내 |
| Phase 2E 길이 보정 | 팔/다리/몸통 오차 ±5% 이내 |
| Phase 2E GT 재벤치마크 | MAE ≤2.0cm (핵심), ≤3.5cm (둘레) |

---

## 7) Go Gate 상태

### Phase 1~2D (모두 통과)

- [x] P0 실기 검증 완료
- [x] `accuracy_grade` 리팩토링 완료 (50 passed → 59 passed)
- [x] Depth Anything ONNX 코드 통합 + 비동기 전환 완료
- [x] `foot_y_ratio` clamp 수정 완료
- [x] 캡처 루프 안정성 개선 완료 (timestamp, stableFrames, foot)
- [x] E2E API 호출 검증 완료
- [x] 정책 회귀 5항목 통과
- [x] 폐기 문서 아카이브 완료
- [x] 세그멘테이션 마스크 + 실루엣 측정 완료
- [x] 수식 검증 + 상수 캘리브레이션 완료
- [x] 1-step 전환 NO-GO 판정 완료
- [x] GT 벤치마크 6명×5회 실행 완료
- [x] 프로덕션 스캐폴딩 완료

### AR 코어 구현 게이트 (이번 스프린트)

- [x] **Kalidokit v2 Tier B 코드 구현 (Step 5)** — ⚠️ 실행 테스트 후 Go/No-Go 판정 필요
- [x] **측정 로직 TS 포팅 + 수치 동등성 (Step 6)** — 96 vitest PASS, 70건 교차 검증 ±0.01cm
- [x] **트래킹+측정 통합 인프라 (Step 6b)** — ⚠️ 브라우저 실행 E2E 검증 필요
- [x] **GarmentWarper TPS 엔진 (Step 7, PoC-2)** — 코드 완료
- [x] **GarmentLoader DRACO + 캐시 (Step 7)** — 코드 완료
- [x] **PersonTracker arm clipping (PoC-3)** — 코드 완료
- [x] **PoseMapper + BodyMeshManager (Step 5)** — VRM 본 매핑 + 로딩 완료
- [x] **기술 구현 가능성 종합 검토** — `docs/research/autofit-v2-technical-review.md`
- [ ] ⚠️ **브라우저 E2E 실행 검증 (Step 10)** — 최우선
- [ ] ⚠️ **Kalidokit Go/No-Go 판정 (Step 10)**
- [ ] **AR 2D 오버레이 MVP 동작 (Step 7/11)** — 의류 에셋 + 씬 통합 미완
- [ ] **백엔드 API CRUD 동작 (Step 8/13)**
- [ ] **Docker Compose 전체 스택 기동 (Step 8/13)**

### 이후 게이트

- [ ] Phase 2E GT 재벤치마크 Standard 등급 달성
- [ ] AR 2.5D depth-aware 렌더링
- [ ] Track S 센서 통합

---

## 8) 버전 호환성 체인

```
React 18.3.x → R3F 8.18 → Three.js 0.172.0 → @types/three 0.172
  + drei 9.122
  + three-vrm 3.5
  + rapier 1.5

MediaPipe Tasks Vision 0.10.32
ONNX Runtime Web 1.24

Vite 6.x + @vitejs/plugin-react-swc 4.x
TypeScript 5.7
Tailwind CSS 3.4
ESLint 9.x
Vitest 2.1 + Playwright 1.49

Zustand 5.0 (상태 관리)
TanStack React Query 5.62 (서버 상태)
idb-keyval 6.2 (IndexedDB 캐시)

Backend:
  FastAPI + SQLAlchemy 2.x + asyncpg
  Alembic (마이그레이션)
  bcrypt + python-jose (JWT)
  uv (패키지 매니저)
  Python 3.12

Infra:
  Docker Compose v2
  nginx (리버스 프록시)
  PostgreSQL 16
  Redis 7
  Prometheus + Grafana (모니터링)
```

---

## 9) 주요 파일 위치 (updated)

### 프로덕션 스택 (신규)

| 파일/디렉토리 | 역할 |
|---------------|------|
| `frontend/src/ar/BodyTracker.ts` | MediaPipe v2 랜드마크 스트리밍 |
| `frontend/src/ar/PoseMapper.ts` | 랜드마크 → VRM 본 회전 (Kalidokit 연동) |
| `frontend/src/ar/BodyMeasurer.ts` | 실루엣 + 깊이 기반 신체 측정 (TS 포팅 대상) |
| `frontend/src/ar/QualityGate.ts` | 품질/정렬 게이트 (TS 포팅 대상) |
| `frontend/src/ar/GarmentLoader.ts` | 의류 에셋 로더 |
| `frontend/src/ar/ClothSimulator.ts` | 의류 시뮬레이션 |
| `frontend/src/ar/BodyMeshManager.ts` | SMPL-X 바디 메시 관리 |
| `frontend/src/ar/LightEstimator.ts` | 조명 추정 |
| `frontend/src/ar/PersonTracker.ts` | 사용자 인식/추적 |
| `frontend/src/scene/TryOnScene.tsx` | R3F 메인 피팅 씬 |
| `frontend/src/scene/CameraFeed.tsx` | 웹캠 배경 텍스처 |
| `frontend/src/scene/LightingSetup.tsx` | 3포인트 조명 |
| `frontend/src/scene/MaterialVariant.tsx` | PBR 재질 전환 |
| `frontend/src/lib/kalidokit/index.ts` | Kalidokit v2 어댑터 |
| `frontend/package.json` | 프론트엔드 의존성 |
| `frontend/vite.config.ts` | Vite 빌드 설정 |
| `backend/app/main.py` | FastAPI 앱 엔트리 |
| `backend/app/api/v1/auth.py` | 인증 엔드포인트 |
| `backend/app/api/v1/garments.py` | 의류 CRUD |
| `backend/app/api/v1/measurements.py` | 측정 CRUD |
| `backend/app/api/v1/fitting.py` | 핏 평가 |
| `backend/app/models/user.py` | User ORM 모델 |
| `backend/app/models/garment.py` | Garment + GarmentSize ORM |
| `backend/app/models/measurement.py` | Measurement ORM |
| `backend/app/core/database.py` | asyncpg 풀 + 세션 |
| `backend/app/core/security.py` | JWT + bcrypt |
| `backend/app/core/redis.py` | Redis 클라이언트 |
| `backend/app/services/auth_service.py` | 인증 비즈니스 로직 |
| `backend/app/services/garment_service.py` | 의류 비즈니스 로직 |
| `backend/app/services/measurement_service.py` | 측정 비즈니스 로직 |
| `backend/alembic/` | DB 마이그레이션 |
| `backend/pyproject.toml` | 백엔드 의존성 (uv) |
| `infra/docker-compose.yml` | 프로덕션 Docker 구성 |
| `infra/docker-compose.dev.yml` | 개발 오버라이드 |
| `infra/nginx/` | 리버스 프록시 설정 |
| `infra/prometheus/` | 메트릭 수집 설정 |
| `infra/grafana/` | 대시보드 설정 |

### 프로토타입 (참조용)

| 파일 | 역할 |
|------|------|
| `webcam-baseline/app.js` | 프로토타입 프론트엔드 전체 (TS 포팅 소스) |
| `contract_api/contracts.py` | Pydantic 스키마 계약 (TS 포팅 소스) |
| `contract_api/service.py` | 신체 측정 로직 (TS 포팅 소스) |
| `contract_api/main.py` | FastAPI 엔드포인트 (프로토타입) |
| `contract_api/tests/` | pytest 59건 (프로토타입) |

### 스크립트 및 문서

| 파일 | 역할 |
|------|------|
| `scripts/gt_benchmark.py` | MAE 산출 스크립트 (`--grade` 지원) |
| `scripts/analyze_silhouette_log.mjs` | 실루엣 로그 분석 |
| `scripts/sensor_server.py` | 센서 HTTP 서버 (Mock + GPIO) |
| `docs/task.md` | 현재 스프린트 작업 계획 (이 문서) |
| `docs/checklist.md` | 스프린트 체크리스트 |
| `docs/history.md` | 작업 이력 전체 |
| `docs/benchmark/gt-reports/` | GT 벤치마크 결과 (6명) |
| `docs/benchmark/gt_benchmark_6subjects.md` | GT 벤치마크 종합 분석 |
| `docs/design/API_SPECIFICATION.md` | API 스펙 설계 |
| `docs/design/AR_BODY_TRACKING.md` | AR 바디 트래킹 설계 |
| `docs/design/WEBAR_ARCHITECTURE.md` | WebAR 아키텍처 설계 |
| `docs/research/ar-overlay-research.md` | AR 오버레이 기술 사전 조사 |

---

## 10) AR 2D MVP 이후 로드맵

### AR 고도화 (온라인, 센서 불필요)

- [ ] AR 2.5D: Depth Anything depth map 기반 깊이감/그림자 추가
- [ ] 실시간 포즈 추종: pose-dependent 워핑 (자세 변화 시 의류 자연스러운 추종)
- [ ] 멀티 의류 지원 (여러 의류 전환)
- [ ] 사이즈 추천 UI 고도화 (브랜드별 사이즈 차트 연동)
- [ ] VRM 아바타 렌더링 (Kalidokit + three-vrm)

### 오프라인 모드 (센서 + 점퍼선 도착 후)

- [ ] HC-SR04 GPIO 직결 배선 (전압분배기 포함)
- [ ] MPU6050 I2C 실제 연결 + 틸트 보정 실측 검증
- [ ] sensor_server.py 실제 GPIO 모드 가동
- [ ] 센서 스테이션 구성 A → B → C
- [ ] Premium 등급 (±1cm) 검증
- [ ] Track S + Track W 통합 테스트

### AR 3D 고도화 (Phase 4~5, 장기)

- [ ] SMPL-X 바디 모델 통합 (β 파라미터 매핑)
- [ ] TRELLIS.2 3D 의류 생성 PoC
- [ ] Neural Cloth Simulation (UNIC)
- [ ] 멀티레이어 의류 지원 (최대 3레이어)

---

## 다음 스프린트: Phase 4 구현 (2026-03-09 수립)

> **스프린트명**: AR 2D MVP 완성 + 백엔드 API + GT 보정 통합 스프린트
> **착수 조건**: 현재 충족 (Step 5~6b 코드 완료). 브라우저 실행 검증이 Day 1 최우선.
> **목표 완료 기준**: AR 의류 오버레이 동작 + 백엔드 API 연동 + GT MAE ≤ 2.0cm

---

### Step 10: 브라우저 실행 E2E 검증 (Day 1~2)

**목적**: Step 5+6+6b 코드를 브라우저에서 실행하여 전 파이프라인 동작을 확인하고 Kalidokit Go/No-Go를 판정한다.

**현재 상태**: 코드 완료, 브라우저 미실행

#### 10-1. 프론트엔드 기동

```bash
cd frontend
pnpm install   # 의존성 누락 시
pnpm dev       # localhost:5173
```

#### 10-2. 단계별 E2E 확인

| 단계 | 확인 항목 | 통과 기준 |
|------|---------|---------|
| 카메라 권한 | getUserMedia 성공 + 웹캠 피드 표시 | 비디오 스트림 재생 |
| MediaPipe 초기화 | BodyTracker.init() 완료 로그 | 모델 로드 <10초 |
| 랜드마크 감지 | 33 keypoint 화면 표시 | ≥25fps |
| 실루엣 추출 | MeasurementOverlay 어깨/허리 너비(px) 표시 | 값 >0 |
| 측정값 표시 | shoulderWidthCm, waistCircumferenceCm 등 12수치 | 해부학적 범위 내 |
| 등급 표시 | premium/standard/estimate 중 하나 | 값 출력 |

#### 10-3. Kalidokit v2 Go/No-Go 판정

**테스트 절차**:
1. VRM 파일 로드 확인 (BodyMeshManager — 테스트용 VRM 샘플 필요)
2. T-pose 자세 취하기 (팔 수평, 발 어깨너비)
3. PoseMapper 출력 → 본 회전값 콘솔 로깅
4. 팔/다리 회전 오차 측정 (기준 0°에서 편차)

**판정 기준**:

| 항목 | GO 기준 | 측정 방법 |
|------|---------|---------|
| 팔 회전 오차 | ±10° 이내 | T-pose 콘솔 euler.y |
| 다리 회전 오차 | ±10° 이내 | T-pose 콘솔 euler.z |
| 추론 fps | ≥20fps | requestAnimationFrame 간격 |
| 정지 떨림 | <5° | 5초 정지 후 최대 변동 |

**결과 처리**:
- **GO**: Step 11 착수
- **NO-GO**: `PoseMapper.ts` Tier C 직접 quaternion 전환 착수, 3일 버퍼 적용

---

### Step 11: AR 2D Overlay MVP 완성 (Day 2~5)

**목적**: GarmentWarper 구현 완료 상태에서 의류 에셋 준비 + TryOnScene 통합을 완성한다.

**현재 상태**: GarmentWarper TPS 구현 완료, 의류 에셋 없음, TryOnScene 연결 미완

#### 11-1. 의류 에셋 준비

- [ ] 의류 정면 사진 확보 (마네킹 또는 행거 촬영)
- [ ] 배경 제거: `rembg` CLI 또는 remove.bg API
  ```bash
  pip install rembg
  rembg i shirt_raw.jpg frontend/public/garments/shirt_001.png
  ```
- [ ] 앵커 포인트 JSON 작성 (`frontend/public/garments/shirt_001.json`)
  - 좌표: 이미지 [0.0~1.0] 정규화 비율
  - 필드: `refShoulderCm`, `refTorsoCm`, `anchors` (6점)
- [ ] 최소 1벌 완료 기준 (MVP): 상의 1벌

#### 11-2. TryOnScene GarmentWarper 통합

- [ ] `TryOnScene.tsx` — R3F Canvas 위 `<canvas id="garment-overlay">` 레이어 추가
- [ ] 랜드마크 좌표 NDC → canvas px 변환 함수 구현
- [ ] `GarmentWarper.warp()` 매 프레임 호출
- [ ] `ctx.drawImage()` + 실루엣 마스크 클리핑

#### 11-3. 스케일 매핑

- [ ] `useMeasurement` 결과 → 의류 JSON `refShoulderCm` 비교 → 가로 스케일
- [ ] `torsoLengthCm` → `refTorsoCm` 비교 → 세로 스케일

#### 11-4. 사이즈 추천 UI (SizeSelector.tsx)

- [ ] XS/S/M/L/XL 판정 테이블 구현 (어깨너비 + 가슴/허리 기준)
- [ ] `useMeasurement` 측정 완료 시 자동 추천 사이즈 갱신
- [ ] 추천 결과 화면 표시 ("추천 사이즈: M")

#### 11-5. 통합 검증

- [ ] 실시간 오버레이 ≥30fps 확인
- [ ] 자세 변화 시 의류 자연스러운 추종 확인
- [ ] Front 캡처 → 측정 → 오버레이 end-to-end 동작 확인

---

### Step 12: Phase 2E GT 보정 구현 (Day 2~5, 병행)

**목적**: `webcam-baseline/` 코드에서 GT 벤치마크 결과 발견된 구조적 문제 3건을 보정한다.

**현재 상태**: 분석 완료, 코드 미구현

#### 12-1. Scale 안정화 (`contract_api/service.py`, P0)

- [ ] `SCALE_MIN_CM_PER_PX = 0.05` 하한 추가 (기존 없음)
- [ ] `SCALE_MAX_CM_PER_PX = 0.25` 상한 강화 (기존 10.0)
- [ ] `validate_anatomical_ranges(measurements)` 함수 추가
  - 범위 이탈 부위: 전체 reject가 아닌 해당 부위만 `None` 처리
  - 검증 대상: shoulder_width/waist_width/arm_length/leg_length/torso_length/inseam
- [ ] pytest 회귀 확인 (59 passed 유지)

#### 12-2. 팔 제외 실루엣 클리핑 (`webcam-baseline/app.js`, P1)

- [ ] `extractTorsoSilhouetteWidthAtY(mask, y, landmarks, part)` 신규 함수
  - shoulder: keypoint(11,12).x 범위 ± 15px 클리핑
  - waist: keypoint(23,24).x 범위 ± 30px 클리핑
- [ ] `extractAllSilhouetteWidths()` 하이브리드 너비 적용
  - `hybridWidth = max(keypointWidth, clippedSilhouetteWidth)`
- [ ] 마스크 오버레이에 클리핑 범위 시각화 추가

#### 12-3. 길이 보정 계수 (`contract_api/service.py`, P2)

- [ ] `WEBCAM_LENGTH_CORRECTION_FACTORS` dict 상수 추가
  ```python
  WEBCAM_LENGTH_CORRECTION_FACTORS = {
      'arm': 0.85, 'leg': 1.20, 'torso': 0.78, 'inseam': 0.96
  }
  ```
- [ ] 길이 계산 후 보정 계수 곱셈 적용
- [ ] `contracts.py` `webcam_meta`에 `length_correction_applied: bool` 추가
- [ ] pytest 회귀 확인

#### 12-4. GT 재벤치마크

- [ ] E-1~E-3 코드 반영 확인
- [ ] 동일 6명 × 5회 재측정 실행 (`scripts/gt_benchmark.py`)
- [ ] 이상치율 <5% 달성 확인
- [ ] MAE ≤ 2.0cm (핵심 치수) 달성 확인
- [ ] MAE ≤ 3.5cm (둘레) 달성 확인

---

### Step 13: 백엔드 API 완성 (Day 3~7)

**목적**: 스캐폴딩 완료된 `backend/` 에 실제 로직을 구현한다.

**현재 상태**: 스텁 구현, 실제 로직 미구현

#### 13-1. Alembic 초기 마이그레이션

- [ ] `alembic revision --autogenerate -m "init"` 실행
- [ ] `alembic upgrade head` 실행 (로컬 Postgres 대상)
- [ ] User/Garment/GarmentSize/Measurement 테이블 생성 확인

#### 13-2. 인증 (auth.py)

- [ ] `POST /api/v1/auth/register` — bcrypt 해시 + User 저장
- [ ] `POST /api/v1/auth/login` — 검증 + JWT 액세스(30분)/리프레시(7일) 발급
- [ ] `POST /api/v1/auth/refresh` — 리프레시 토큰 검증 + 새 액세스 발급
- [ ] `GET  /api/v1/auth/me` — 현재 사용자 정보 (JWT 미들웨어 필요)
- [ ] pytest: 정상/실패/만료 케이스

#### 13-3. 의류 API (garments.py)

- [ ] `GET    /api/v1/garments` — 목록 (페이지네이션, 카테고리 필터)
- [ ] `GET    /api/v1/garments/{id}` — 상세 + GarmentSize 차트
- [ ] `POST   /api/v1/garments` — 등록 (관리자 권한)
- [ ] `PUT    /api/v1/garments/{id}` — 수정
- [ ] `DELETE /api/v1/garments/{id}` — 삭제

#### 13-4. 측정 API (measurements.py)

- [ ] `POST /api/v1/measurements` — 측정 결과 저장 (accuracy_grade 포함)
- [ ] `GET  /api/v1/measurements` — 내 이력 (최신순)
- [ ] `GET  /api/v1/measurements/{id}` — 상세

#### 13-5. 핏 평가 API (fitting.py)

- [ ] `POST /api/v1/fitting/evaluate` — 측정 ID + 의류 ID → 사이즈 추천 + 적합도(%)
  - 사이즈 차트와 측정값 비교 → XS/S/M/L/XL 추천
  - `suitabilityPct`: 어깨/가슴/허리/힙 가중 평균 적합도
- [ ] `GET  /api/v1/fitting/history` — 핏 평가 이력

#### 13-6. Docker Compose 통합

- [ ] `docker compose -f infra/docker-compose.yml up --build` 6-service 기동
- [ ] `GET /health` endpoint 정상 응답 확인
- [ ] postgres + redis 연결 확인

---

### Step 14: Frontend-Backend 통합 (Day 5~8)

**목적**: 프론트엔드 API 클라이언트를 구현하고 백엔드와 end-to-end로 연결한다.

**착수 조건**: Step 13 Auth + Garment 엔드포인트 동작 확인 후 착수

#### 14-1. API 클라이언트 기반

- [ ] `src/api/client.ts` — axios 인스턴스 + baseURL + JWT Bearer 인터셉터
- [ ] 토큰 갱신: 401 응답 시 `/auth/refresh` 자동 재시도 + 실패 시 로그아웃

#### 14-2. 인증 연동

- [ ] `src/api/auth.ts` — register/login/logout 함수
- [ ] `src/hooks/useAuth.ts` — TanStack Query 기반 인증 상태 관리
- [ ] 로그인/회원가입 페이지 연동

#### 14-3. 의류 카탈로그 연동

- [ ] `src/api/garments.ts` — 목록/상세 API 함수
- [ ] `src/hooks/useGarment.ts` — React Query 훅
- [ ] 카탈로그 페이지 `catalogStore` → API 데이터로 교체

#### 14-4. 측정 + 핏 평가 연동

- [ ] `src/api/measurements.ts` + `src/api/fitting.ts` API 함수
- [ ] `useMeasurement` 훅 확장: 측정 완료 시 `POST /measurements` 자동 저장
- [ ] `useFitEvaluation` 훅: `POST /fitting/evaluate` 호출 + 결과 표시

#### 14-5. 통합 검증

- [ ] 로그인 → 카탈로그 → 의류 선택 → 웹캠 시착 → 사이즈 추천 전체 흐름 확인
- [ ] Docker Compose dev mode(`docker-compose.dev.yml`)에서 프론트+백 연동 확인

---

### Phase 4 의존성 다이어그램

```
Step 10: 브라우저 E2E 검증 ────────────────────── Day 1~2
  ├─ GO    → Step 11 병행 착수
  └─ NO-GO → Tier C 3일 대응 후 Step 11 합류

Step 11: AR 2D Overlay MVP ────────────────────── Day 2~5
  └─ 의류 에셋 + GarmentWarper + 스케일 + 사이즈 추천

Step 12: Phase 2E GT 보정 (병행) ──────────────── Day 2~5
  └─ scale(P0) → 팔 클리핑(P1) → 길이 보정(P2) → 재벤치마크

Step 13: 백엔드 API ────────────────────────────── Day 3~7
  └─ Alembic + Auth + CRUD + Fitting + Docker

Step 14: Frontend-Backend 통합 ─────────────────── Day 5~8
  └─ Step 11 + Step 13 완료 후 착수
  └─ API 클라이언트 + 측정 저장 + 핏 평가 흐름
```

### Phase 4 완료 기준 (DoD)

| 항목 | 기준 |
|------|------|
| Kalidokit Go/No-Go | 판정 완료 + 결과 문서화 |
| AR 2D 오버레이 | 의류 1벌 ≥30fps 실시간 오버레이 + 사이즈 추천 UI |
| Phase 2E 보정 | 이상치율 <5%, MAE ≤ 2.0cm (핵심), ≤ 3.5cm (둘레) |
| 백엔드 API | 4개 라우터 전체 동작 + Docker 6-service 기동 |
| Frontend-Backend | 측정 → 저장 → 핏 평가 end-to-end 동작 |
