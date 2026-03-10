# 작업 체크리스트 — 프로덕션 스캐폴딩 + AR 코어 (2026-03-09)

> **[현재 상태]** 프로덕션 스캐폴딩(Phase 3) 완료.
> 프론트엔드(React 18.3 + R3F + Three.js), 백엔드(FastAPI + SQLAlchemy async),
> 인프라(Docker Compose 6-service), AR 코어 모듈(9 shells) 전체 구축 완료.
> 다음 단계: Kalidokit v2 PoC → 측정 로직 TS 포팅 → AR 2D 오버레이 MVP.

---

## 이전 스프린트 완료 항목 (2026-03-09 기준)

### Phase 1 — 기반 구축

- [x] P0 실기 검증 (captureStep 미선언 수정, front→side 리셋, foot_y_ratio clamp)
- [x] 캡처 루프 안정성 개선 (timestamp mismatch, stableFrames 점진 감소, BOTTOM_BAND_RATIO 완화)
- [x] E2E API 호출 검증 (FastAPI 기동, Front+Side → 200 OK, accuracy_grade standard)
- [x] 정책 회귀 5항목 통과 (원본 미저장, TTL 24h, SCHEMA_MISMATCH, 로그 스키마, pytest)

### Phase 2 — accuracy_grade 리팩토링 + Depth ONNX

- [x] accuracy_grade 3등급 전환 (premium ±1cm / standard ±2cm / estimate ±5cm)
- [x] strict_1pct 활성 코드 참조 0건, per_sample_each_metric_pass 0건
- [x] Depth Anything V2 Small ONNX 통합 (WASM ~8.9초, non-blocking 비동기)
- [x] WebGL→WASM 명시적 폴백, Depth 세션 프리로드
- [x] service.py 버그 수정 (side_alignment None 가드, accuracy_grade_met 단일 소스)
- [x] 문서 통합 (plans/ 삭제 → docs/ 단일 정규 위치)

### Phase 2B — Depth 브라우저 검증 + 1-step 판정

- [x] Depth ONNX 브라우저 실기 검증 (depth_source 확인, latency 6713ms budget 내)
- [x] 1-step 전환 Go/No-Go: **NO-GO 확정** (정면 depth body thickness 물리적 불가)
- [x] 2-step(front+side) 유지 확정, depth 보조 활용 방향 문서화

### Phase 2C — 체표면 실루엣 기반 측정

- [x] PoseLandmarker segmentation mask 활성화 + 실루엣 너비 추출
- [x] 실루엣 우선 너비 측정 전환 (None 시 keypoint 폴백, 하위 호환)
- [x] bmi_circumference_factor_silhouette() + DEPTH_RATIOS_SILHOUETTE 상수
- [x] 실루엣 화면 시각화 (emerald 오버레이, 수평 측정선, 스켈레톤 간소화)
- [x] pytest 59 passed (50 기존 + 9 신규)

### Phase 2D — 수식 검증 + 상수 캘리브레이션

- [x] Ramanujan 2nd / Pinhole camera model / 인체측정학 교차 검증
- [x] depth ratio 상수 교정 (keypoint shoulder 0.60 waist 0.71, silhouette 0.58/0.65)
- [x] BMI factor 연속 보간 전환 (_lerp_bmi_factor, step function 완전 제거)
- [x] GT 벤치마크 6명×5회=30세트 완료 (인심만 PASS, 나머지 FAIL → Phase 2E 필요)

### 기타 완료 항목

- [x] MPU6050 틸트 감지 + cos(θ) 보정 구현 (Mock/Real, graceful fallback)
- [x] sensor-station-wiring-test-guide.md 업데이트
- [x] 폐기 확인 완료 (SwiftTry, DWPose+SAM2, R1~R4 폴백, strict_1pct 전환, 아카이브 이동)

---

## 현재 스프린트 — 프로덕션 스캐폴딩 + AR 코어

### Phase 3: 프로덕션 스캐폴딩 ✅ DONE

#### 3-1. 프론트엔드 스캐폴딩

- [x] frontend/ 디렉토리 구조 생성
- [x] package.json (React 18.3, Three.js 0.172.0 pinned, R3F 8.18, etc.)
- [x] vite.config.ts (COOP/COEP, proxy, manual chunks)
- [x] tsconfig.json (strict, ES2022, @/* path alias)
- [x] tailwind.config.ts + postcss.config.js
- [x] index.html + main.tsx + App.tsx
- [x] pnpm install (326 packages)
- [x] pnpm build — TypeScript + Vite build PASS

#### 3-2. AR 코어 모듈 (Shell)

- [x] src/ar/BodyTracker.ts — MediaPipe v2 Pose Landmarker wrapper
- [x] src/ar/PersonTracker.ts — segmentation mask
- [x] src/ar/LightEstimator.ts — camera lighting analysis
- [x] src/ar/PoseMapper.ts — landmarks → VRM bone rotation
- [x] src/ar/BodyMeasurer.ts — service.py TS port target (constants defined)
- [x] src/ar/QualityGate.ts — quality gate (basic implementation)
- [x] src/ar/BodyMeshManager.ts — VRM model management
- [x] src/ar/ClothSimulator.ts — cloth physics shell
- [x] src/ar/GarmentLoader.ts — GLB/GLTF loading + cache
- [x] src/ar/index.ts — barrel exports

#### 3-3. 씬 + UI + 상태

- [x] src/scene/TryOnScene.tsx — Canvas root
- [x] src/scene/CameraFeed.tsx — webcam video texture background
- [x] src/scene/LightingSetup.tsx — ambient + directional
- [x] src/scene/MaterialVariant.tsx — fabric material shell
- [x] src/components/ (4 components: GarmentSelector, SizeSelector, FitOverlay, LoadingOverlay)
- [x] src/hooks/ (3 hooks: useBodyTracking, useGarment, useFitEvaluation)
- [x] src/stores/ (2 Zustand stores: tryOnStore, catalogStore)
- [x] src/lib/kalidokit/ — v2 adapter shell

#### 3-4. 백엔드 스캐폴딩

- [x] pyproject.toml (FastAPI 0.135, SQLAlchemy 2.0 async, asyncpg, Alembic, JWT, etc.)
- [x] uv sync (35 packages)
- [x] app/main.py — FastAPI app factory + CORS + 4 routers
- [x] app/config.py — pydantic-settings
- [x] app/core/database.py — async SQLAlchemy engine
- [x] app/core/security.py — JWT + bcrypt
- [x] app/core/redis.py — async Redis client
- [x] app/api/v1/ (auth, garments, measurements, fitting routers)
- [x] app/models/ (User, Garment, GarmentSize, Measurement)
- [x] app/services/ (auth, garment, measurement services)
- [x] alembic/ setup (env.py, script.py.mako)
- [x] Dockerfile (uv-based)
- [x] FastAPI app import verification PASS

#### 3-5. 인프라 스캐폴딩

- [x] docker-compose.yml (6 services: nginx, api, postgres, redis, prometheus, grafana)
- [x] docker-compose.dev.yml (hot-reload override)
- [x] nginx.conf (HTTPS + COOP/COEP + reverse proxy + SPA fallback)
- [x] prometheus.yml
- [x] .gitignore updated

---

### Step 5: Kalidokit v2 PoC ✅ 코드 완료 (실행 테스트 미완)

> **Tier B(직접 쿼터니언) 채택** — Kalidokit v1 API 호환 불가로 Tier A 스킵.
> 코드 구현 완료, 브라우저 실행 통한 Go/No-Go 판정은 미완.

- [x] Kalidokit npm 패키지 분석 (v1 API surface) — v2 비호환 확인
- [x] Tier B: 직접 쿼터니언 포즈 솔버 구현 (`src/lib/kalidokit/index.ts`)
  - [x] 벡터 외적/내적 기반 쿼터니언 생성
  - [x] 1-Euro 필터 적용 (떨림 저감)
- [x] PoseMapper 구현 (`src/ar/PoseMapper.ts`) — VRM 13개 본 매핑
- [x] BodyMeshManager 구현 (`src/ar/BodyMeshManager.ts`) — GLTFLoader + VRMLoaderPlugin
- [ ] **⚠️ 브라우저 실행 테스트 미완** — T-pose ±10°, ≥20fps, 떨림 <5° 검증 필요
- [ ] **⚠️ Go/No-Go 판정 대기** — 실행 테스트 결과에 따라 판정

---

### Step 6: 측정 로직 TS 포팅 ✅ 코드 완료 (96 vitest PASS, 실행 테스트 미완)

> 96건 단위 테스트 + Python↔TS 교차 검증 70건 모두 통과.
> 브라우저 실행 통한 실시간 측정 E2E 검증은 미완.

- [x] lerpBmiFactor() 포팅 + 단위 테스트 (BMI_BREAKPOINTS_KEYPOINT, BMI_BREAKPOINTS_SILHOUETTE)
- [x] ellipsePerimeter() (Ramanujan II) 포팅 + 단위 테스트
- [x] CIRCUMFERENCE_DEPTH_RATIOS 상수 검증 (silhouette/keypoint 양쪽)
- [x] BodyMeasurer.measure() 전체 파이프라인 구현
  - [x] 3-path 스케일: ref_height → world_landmark → pinhole_fallback
  - [x] 실루엣 우선 너비 + keypoint 폴백
  - [x] BMI factor 계산 (실루엣/키포인트 별도 브레이크포인트)
  - [x] Ramanujan 둘레 계산 (shoulder, waist, chest, hip)
  - [x] 길이 측정 (arm, leg, torso, inseam)
  - [x] MeasurementResult 14개 필드 반환
- [x] Python↔TS 수치 동일성 테스트 (70 cases, ±0.01cm) — `CrossValidation.test.ts`
- [x] `cross_validate_ts_py.py` 스크립트 작성 (테스트 벡터 JSON 자동 생성)
- [ ] **⚠️ 브라우저 실행 테스트 미완** — 실시간 웹캠 → 측정 E2E 검증 필요

---

### Step 6b: 트래킹 + 측정 통합 인프라 ✅ 코드 완료 (실행 테스트 미완)

> BodyTracker, PersonTracker, 비디오 공유 훅, Store 확장, UI 컴포넌트 구현 완료.
> `tsc --noEmit` 0건 신규 에러, `vite build` 성공. 브라우저 실행 검증 미완.

#### 비디오 공유 인프라
- [x] `useCameraStream` 훅 신규 (`src/hooks/useCameraStream.ts`)
- [x] `CameraFeed.tsx` 리팩토링 — 외부 videoRef 수신
- [x] `TryOnScene.tsx` + `App.tsx` 비디오 공유 연동

#### BodyTracker 구현
- [x] BodyTracker.init() — PoseLandmarker v2 + GPU→CPU 폴백
- [x] BodyTracker.detect() — 33 랜드마크 + segmentationMask 반환
- [x] BodyTrackerResult에 segmentationMask/maskWidth/maskHeight 추가

#### PersonTracker 구현
- [x] 모델 로딩 제거 → 순수 연산 클래스로 변경
- [x] extractSilhouette() — 마스크에서 어깨/가슴/허리/엉덩이 너비 추출
- [x] arm clipping (PoC-3) — polyline arm zone 배제, A/B 스위치

#### Hooks + Store + UI
- [x] `useBodyTracking` 훅 — PersonTracker 실루엣 추출 연동
- [x] `useMeasurement` 훅 신규 — BodyMeasurer 호출 래퍼
- [x] `tryOnStore` 확장 — userHeightCm, userWeightKg 필드 추가
- [x] `useFitEvaluation` 수정 — MeasurementResult 필드명 반영
- [x] `MeasurementOverlay.tsx` 신규 — 실시간 측정값 오버레이 (12수치+등급)
- [x] `UserInputForm.tsx` 신규 — 키/체중 입력 폼

#### 빌드 + 테스트 검증
- [x] `tsc --noEmit` — 신규 에러 0건
- [x] `vite build` — 성공
- [x] Vitest 96/96 PASS (BodyMeasurer 19 + PersonTracker 7 + CrossValidation 70)
- [ ] **⚠️ 브라우저 실행 테스트 미완** — 카메라 → 트래킹 → 측정 → UI 표시 E2E

---

### Step 7: AR 2D 오버레이 MVP (부분 완료 — 코드 레벨)

> GarmentWarper TPS(PoC-2) + GarmentLoader 구현 완료, 의류 에셋 + 씬 통합 데모 미완.

#### 7-1. MediaPipe 포즈 추적 통합

- [x] BodyTracker.init() — MediaPipe PoseLandmarker v2 초기화 (Step 6b에서 완료)
- [x] BodyTracker.detect() — 실시간 프레임 처리 (Step 6b에서 완료)
- [x] useBodyTracking hook 연동 (Step 6b에서 완료)

#### 7-2. 의류 렌더링 + 앵커 매핑

- [x] GarmentWarper TPS 구현 (`src/ar/GarmentWarper.ts` ~338행)
  - [x] TPS 커널: r²·log(r) + 정규화 1e-6
  - [x] Gaussian elimination + partial pivoting
  - [x] `solveTPS()`: [K P; P' 0] 선형계 풀이
  - [x] `computeWarpedVertices()`: 20×20 메시 (441 정점) → Float32Array
  - [x] `landmarksToBodyAnchors()`: 33 랜드마크 → 13개 의류 앵커
  - [x] `GarmentAnchors` 인터페이스: neckCenter, shoulders, sleeveEnds, waist, hem, elbows, armpits
- [x] GarmentLoader 구현 (`src/ar/GarmentLoader.ts`)
  - [x] GLTFLoader + DRACOLoader (CDN decoder)
  - [x] In-memory 캐시 (clone-on-read 패턴)
  - [x] DoubleSide + transparent + alphaTest: 0.01 자동 적용
- [x] `src/ar/index.ts` barrel export 추가 (GarmentWarper, GarmentAnchors, Point2D)
- [ ] 의류 이미지 에셋 준비 (배경 제거 PNG + 앵커 포인트 JSON)
- [ ] 의류 오버레이 씬 통합 (TryOnScene에 GarmentWarper 연결)

#### 7-3. 스케일 매핑

- [ ] shoulder_width → 의류 가로 스케일 매핑
- [ ] torso_length → 의류 세로 스케일 매핑
- [ ] 다른 체형 시 의류 크기 자동 조정 확인

#### 7-4. 사이즈 추천 UI

- [ ] 측정값 → S/M/L 판정 로직 (SizeSelector component)
- [ ] 추천 사이즈 표시 + 자동 업데이트

#### 7-5. 통합 검증

- [ ] **⚠️ 30fps 렌더링 확인 (브라우저 실행 테스트 필요)**
- [ ] 의류 1벌 이상 정상 오버레이 시각적 확인
- [ ] Front 캡처 → 측정 → AR 오버레이 end-to-end 동작

---

### Step 8: 백엔드 API 구현

#### 8-1. 인증

- [ ] Auth: register / login / refresh with JWT
- [ ] 비밀번호 bcrypt 해시 + access/refresh 토큰 발급

#### 8-2. 의류 API

- [ ] Garments: CRUD 엔드포인트
- [ ] Size chart 연동 (GarmentSize 모델)

#### 8-3. 측정 API

- [ ] Measurements: create / latest / history
- [ ] contract_api 측정 로직 연동

#### 8-4. 피팅 API

- [ ] Fitting: evaluate + recommend
- [ ] 사이즈 추천 로직 (측정값 vs 사이즈 차트)

#### 8-5. 인프라 통합

- [ ] Alembic initial migration 실행
- [ ] Docker Compose 전체 기동 테스트 (6 services)
- [ ] Health check endpoint 확인

---

### Step 9: 기획 문서 보완 작업 (병행 진행)

> 설계 문서 정밀 검토(2026-03-09) 결과 발견된 이슈 8건. 코드 의존성 없으므로 즉시 착수 가능.

#### 9-1. 긴급 (블로커) — `AR_BODY_TRACKING.md` + `REQUIREMENTS_SPECIFICATION.md`

- [ ] `AR_BODY_TRACKING.md`: Kalidokit v2 Go/No-Go 절 추가
  - [ ] PoC 판정 기준 (T-pose ±10°, ≥20fps, 떨림 <5°)
  - [ ] Tier A→B→C 폴백 경로 명시
  - [ ] NO-GO 시 일정 버퍼 3일 반영
- [ ] `REQUIREMENTS_SPECIFICATION.md`: FR-001 전제 조건에 Kalidokit PoC 게이트 주석 추가

#### 9-2. 긴급 (블로커) — `ASSET_PIPELINE.md`

- [ ] `ASSET_PIPELINE.md`: 리깅 프로세스 4단계 명확화
  - [ ] Step 1: TRELLIS.2 메쉬 자동 생성
  - [ ] Step 2: Blender 반자동 바인딩 + 수동 검수 명시
  - [ ] Step 3: Robust Weight Transfer 서버 사이드 자동화
  - [ ] Step 4: 주요 자세 5개 렌더 검증 기준
- [ ] `ASSET_PIPELINE.md`: Fallback 경로 추가 (CLO3D/MD 수동 의류 우선 사용)
- [ ] `ASSET_PIPELINE.md`: 기술 위험 2번 소요 기준 구체화 (N벌 × 1주/벌)

#### 9-3. 높음 — `REQUIREMENTS_SPECIFICATION.md` + `TECH_STACK_AND_ARCHITECTURE.md`

- [ ] `REQUIREMENTS_SPECIFICATION.md` FR-008 P2 근거 수정
  - [ ] "기술 불확실" → "Python 베이스라인 검증 완료(Phase 2C/2D), 웹 포팅 일정 P2"
- [ ] `TECH_STACK_AND_ARCHITECTURE.md` 2.2b 스코프 주석 동일하게 수정
- [ ] `REQUIREMENTS_SPECIFICATION.md` FR-001-12 우선순위 P0 → P1 통일
  - [ ] 미구현 폴백 수용 기준 추가: "소실 후 신규 사용자로 처리"
- [ ] `TECH_STACK_AND_ARCHITECTURE.md` Stage 1 P0, Stage 2/3 P1/P2로 명시

#### 9-4. 중간 — `AR_BODY_TRACKING.md` (추가 2건)

- [ ] 바디 프리셋 12종 선택 알고리즘 절 추가
  - [ ] 입력 치수 3종 (어깨너비 + 키 + 힙)
  - [ ] 성별 직접 입력 (자동 추정 금지 — 프라이버시)
  - [ ] 키 1차 분류 → 최근접 프리셋 선택 → ±10% 본 스케일 미세조정
- [ ] 실루엣 ↔ 3D 렌더 연동 절 추가
  - [ ] DepthTexture / `gl.readPixels` 활용 방안
  - [ ] keypoint 폴백 경로 명시
  - [ ] 기술 위험 3번 상태 갱신

#### 9-5. 중간 — `ASSET_PIPELINE.md` + `WEBAR_ARCHITECTURE.md`

- [ ] `ASSET_PIPELINE.md`: 프리셋 12종 기준 치수 테이블 추가 (6사이즈×2성별)
- [ ] `WEBAR_ARCHITECTURE.md` 10.1 마이그레이션 테이블에 입출력 타입 열 추가
- [ ] `WEBAR_ARCHITECTURE.md`: 자동 검증 방법론 절 추가 (GT 교차 검증 절차)

#### 9-6. 낮음 — `REQUIREMENTS_SPECIFICATION.md` (수치 혼재 수정)

- [ ] NFR-001-13 단서 추가: `(1회 추론, 모델 로드 이후 기준)`
- [ ] NFR-001-14 동일 단서 추가
- [ ] Depth 초기화 NFR 항목 신설: `< 15초 (WASM, 첫 로드 기준)`

---

### Phase 2E: GT 기반 보정 스프린트 (병행 진행)

> **GT 벤치마크 6명 30세트 분석 결과 — 3가지 구조적 문제 보정**
> 1. 실루엣 팔 포함 → 너비/둘레 과대 (+16~80%)
> 2. scale_cm_per_px 불안정 → 23% 이상치
> 3. landmark↔체표면 오프셋 → 길이 체계적 편향 (±17~27%)

#### Phase 2E-1. Scale 안정화 + 해부학적 타당성 검증 (P0)

- [ ] `service.py`: `scale_cm_per_px` 하한 0.05 추가 (기존 상한 10.0만 존재)
- [ ] `service.py`: `scale_cm_per_px` 상한 10.0 → 0.25 강화
- [ ] `service.py`: 해부학적 타당성 범위 검증 함수 추가
  - [ ] 어깨 너비 25~75cm
  - [ ] 허리 너비 20~65cm
  - [ ] 팔 길이 30~80cm
  - [ ] 다리 길이 50~120cm
  - [ ] 몸통 길이 25~70cm
  - [ ] 인심 길이 40~100cm
  - [ ] 둘레: 너비×1.5 ~ 너비×4.0
- [ ] `service.py`: 범위 이탈 부위 null 처리 (전체 reject가 아닌 부분 무효화)
- [ ] `app.js`: side pixel_height 급변 감지 (front 대비 ±30%) → 재캡처 유도
- [ ] 테스트: 범위 이탈 시 null 반환, 범위 내 정상 계산 검증
- [ ] pytest 회귀 확인 (59+ passed)

#### Phase 2E-2. 팔 제외 실루엣 — Keypoint 체간 클리핑 (P1)

- [ ] `app.js`: `extractTorsoSilhouetteWidthAtY(mask, y, landmarks)` 신규 함수
  - [ ] 어깨 높이: shoulder(11,12) x좌표 ± 15px(~4cm) 범위로 클리핑
  - [ ] 허리 높이: hip(23,24) x좌표 ± 30px(~8cm) 범위로 클리핑
  - [ ] 클리핑 범위 내 실루엣 좌우 경계만 사용
- [ ] `app.js`: `extractAllSilhouetteWidths()` 하이브리드 너비 적용
  - [ ] 하이브리드 = max(keypoint 너비, clipped 실루엣 너비)
- [ ] `app.js`: 기존 full silhouette은 로그 비교용으로만 유지
- [ ] 시각적 검증: 마스크 오버레이에 클리핑 범위 표시
- [ ] 테스트: 클리핑 전후 너비 비교 로그 확인

#### Phase 2E-3. GT 기반 길이 보정 계수 (P2)

- [ ] `service.py`: `WEBCAM_LENGTH_CORRECTION_FACTORS` 상수 dict 추가
  - [ ] `arm: 0.85` (팔 +17.4% 과대 보정)
  - [ ] `leg: 1.20` (다리 -17.3% 과소 보정)
  - [ ] `torso: 0.78` (몸통 +27.1% 과대 보정)
  - [ ] `inseam: 0.96` (인심 +3.9% 과대 보정)
- [ ] `service.py`: 길이 계산 후 보정 계수 곱셈 적용
- [ ] `contracts.py`: `webcam_meta`에 `length_correction_applied: bool` 추가
- [ ] 테스트: 보정 전후 길이값 검증
- [ ] pytest 회귀 확인

#### Phase 2E-4. GT 재벤치마크 (보정 후)

- [ ] E-1~E-3 코드 반영 완료 확인
- [ ] 동일 6명 × 5회 재측정
- [ ] 이상치율 확인: <5% 목표
- [ ] 핵심 치수 MAE ≤ 2.0cm 확인
- [ ] 둘레 MAE ≤ 3.5cm 확인
- [ ] Standard 등급 달성 여부 최종 판정

---

## Go Gate (AR 2D MVP 착수 조건)

### 완료 항목

- [x] P0 실기 검증 완료
- [x] accuracy_grade 리팩토링 완료 (50 passed)
- [x] Depth Anything ONNX 통합 + 비동기 전환 완료
- [x] foot_y_ratio clamp 수정 완료
- [x] 캡처 루프 안정성 개선 완료
- [x] E2E API 호출 검증 완료
- [x] 정책 회귀 5항목 통과
- [x] 폐기 문서 아카이브 완료
- [x] GT 벤치마크 리포트 (6명×5회=30세트) — 인심만 PASS, 나머지 FAIL
- [x] 1-step 전환 Go/No-Go — NO-GO 확정
- [x] **프로덕션 스캐폴딩 Phase 3 완료** (frontend + backend + infra + AR shells)
- [x] **AR 코어 모듈 구현 완료** (Step 5+6+6b 코드 완료, 96 vitest PASS)
- [x] **측정 로직 TS 포팅 완료** (Python↔TS 교차 검증 70건 ±0.01cm PASS)

### 미완료 항목

- [ ] **⚠️ 브라우저 실행 테스트** — 카메라→트래킹→측정→UI E2E 실행 검증
- [ ] **⚠️ Kalidokit v2 Go/No-Go 판정** — 실행 테스트 후 T-pose 검증
- [ ] **감도 파라미터 튜닝 완료 (성공률 ≥80%)**
- [ ] **Standard 등급 달성 또는 보정 방향 확정** — Phase 2E 보정 진행 중
- [ ] **Phase 2E 보정 완료 (P0 scale + P1 팔 클리핑 + P2 길이 보정)**
- [ ] **GT 재벤치마크 Standard 등급 달성**

---

## 보류 항목 (센서 + 부품 도착 후 재개)

> 아래 항목은 HC-SR04 센서, MPU6050 IMU, 점퍼선/브레드보드 도착 시 재개한다.
> RPi4 인프라 + Mock 소프트웨어 검증은 Track S 사전 검증으로 선제 완료 가능.

### Track S — RPi4 인프라 사전 검증

- [ ] Phase S-1: RPi4 부팅 + OS 검증 (SSH, Python3.11+, 패키지 설치)
- [ ] Phase S-2: USB 웹캠 인식 + 프레임 캡처 (720p, ≥15fps)
- [ ] Phase S-3: sensor_server.py Mock 모드 전체 테스트 (7개 항목)
- [ ] Phase S-4: contract_api 서버 RPi4 실행 (API 호출 + pytest)
- [ ] Phase S-5: 네트워크 통합 (노트북 → RPi4, 센서/틸트/측정 API)
- [ ] Phase S-6: RPi4 성능 프로파일링 (CPU/온도/부하)

### Track S — 실제 GPIO 연동 (센서 도착 후)

- [ ] HC-SR04 배선 (전압분배기 포함, `docs/benchmark/sensor-station-wiring-test-guide.md` 참조)
- [ ] MPU6050 I2C 배선 (Pin 1/3/5/9) + `i2cdetect -y 1` → 0x68 확인
- [ ] sensor_server.py 실제 GPIO 모드 기동
- [ ] 틸트 캘리브레이션 실측 + cos(θ) 보정 실측 검증
- [ ] 거리 측정 ±20mm 이내 확인 (hcsr04_benchmark.py)
- [ ] 센서 스테이션 구성 A (RPi4 프로토타입)
- [ ] Premium 등급(±1cm) 달성 확인

---

## 백로그

### Kalidokit + VRM 고도화

- [x] ~~Kalidokit v2 adapter 완성~~ → Tier B 직접 쿼터니언 솔버로 대체 (Step 5 완료)
- [x] VRM 모델 로드 + T-pose 본 회전 (BodyMeshManager + PoseMapper 구현 완료)
- [ ] 실시간 포즈 추종 (자세 변화 시 의류 자연스러운 추종) — 브라우저 E2E 검증 필요

### AR 2D 고도화

- [x] TPS(Thin Plate Spline) 워핑 구현 → GarmentWarper (Step 7, PoC-2 완료)
- [ ] 멀티 의류 지원 및 전환 UI
- [ ] 사이즈 추천 고도화 (브랜드별 사이즈 차트)
- [ ] 의류 에셋 준비 (배경 제거 PNG + 앵커 포인트 JSON)

### AR 2.5D (온라인)

- [ ] Depth Anything depth map 기반 깊이감/그림자
- [ ] 바디 실루엣 기반 의류 마스킹 개선 (MediaPipe segmentation)

### Phase 4~5 (장기)

- [ ] SMPL-X 바디 모델 통합
- [ ] TRELLIS.2 3D 의류 생성 PoC
- [ ] Neural Cloth Simulation (UNIC)
- [ ] 멀티레이어 충돌 처리 (GNN)

### 인프라 / 운영

- [ ] Docker Compose 프로덕션 배포 (SSL, 도메인)
- [ ] CI/CD 파이프라인 구축 (GitLab CI)
- [ ] 모니터링 대시보드 (Prometheus + Grafana)
- [ ] 부하 테스트 (k6 또는 locust)

---

## 감도 튜닝 참조 (Step 2 보류 중)

> Phase 2E 보정 완료 후 재실행 예정

조정 대상 (`webcam-baseline/app.js`):

```
POSE_THRESHOLDS (L87-98):
  kpMin:        0.6  → 0.5
  motionMax:    0.015 → 0.02
  stableWindow: 10   → 8

BODY_SCALE_BETA (L2674):
  BODY_SPAN_MIN:  0.50 → 0.40
  ALIGN_STABLE_N: 15   → 10

GRADE_THRESHOLDS.standard:
  minTrackingConfidence: 0.65 → 0.55
  minGuideScore:         70   → 60
```

---

## 주요 파일 참조

| 영역 | 파일 경로 |
|------|-----------|
| 프론트 (프로토타입) | `webcam-baseline/app.js` |
| 프론트 (프로덕션) | `frontend/` (React + R3F + TS) |
| AR 코어 | `frontend/src/ar/` (9 modules) |
| 씬 | `frontend/src/scene/` (4 components) |
| UI 컴포넌트 | `frontend/src/components/` (4) |
| Hooks | `frontend/src/hooks/` (3) |
| Stores | `frontend/src/stores/` (2 Zustand) |
| 백엔드 (프로토타입) | `contract_api/` |
| 백엔드 (프로덕션) | `backend/app/` (FastAPI + SQLAlchemy) |
| 인프라 | `docker-compose.yml`, `nginx.conf`, `prometheus.yml` |
| 계약/스키마 | `contract_api/contracts.py` |
| 측정 로직 | `contract_api/service.py` |
| GT 벤치마크 | `scripts/gt_benchmark.py` |
| GT 결과 | `docs/benchmark/gt-reports/`, `docs/benchmark/gt_benchmark_6subjects.md` |

---

## Phase 4: AR 2D MVP 완성 + 백엔드 API + GT 보정 스프린트 (2026-03-09 수립)

> **착수 조건**: 충족 (Step 5~6b 코드 완료, 96 vitest PASS)
> **Day 1 최우선**: 브라우저 실행 E2E 검증 + Kalidokit Go/No-Go 판정

---

### Step 10: 브라우저 실행 E2E 검증

#### 10-1. 프론트엔드 기동 + 기본 동작

- [ ] `pnpm dev` 기동 → localhost:5173 접근
- [ ] 카메라 권한 허용 + 웹캠 피드 표시 확인
- [ ] BodyTracker.init() 완료 로그 확인 (MediaPipe WASM ~5초)
- [ ] 33 랜드마크 오버레이 표시 (≥25fps)

#### 10-2. 측정 파이프라인 동작

- [ ] PersonTracker 실루엣 추출 → 어깨/허리 너비(px) MeasurementOverlay 표시
- [ ] BodyMeasurer 측정값 12수치 + 등급(premium/standard/estimate) 표시
- [ ] UserInputForm 키/체중 입력 → 측정값 자동 갱신

#### 10-3. Kalidokit v2 Go/No-Go 판정

- [ ] VRM 샘플 파일 로드 확인 (BodyMeshManager)
- [ ] T-pose 취하기 → 팔/다리 회전 오차 콘솔 로깅
- [ ] **팔 회전 오차 ±10° 이내** 확인
- [ ] **다리 회전 오차 ±10° 이내** 확인
- [ ] **추론 ≥20fps** 확인
- [ ] **정지 5초 떨림 <5°** 확인
- [ ] **Go/No-Go 판정 결과 docs/history.md §50 기록**
  - [ ] GO → Step 11 착수
  - [ ] NO-GO → Tier C PoseMapper 전환 착수 (3일 버퍼)

---

### Step 11: AR 2D Overlay MVP 완성

#### 11-1. 의류 에셋 준비

- [ ] 의류 정면 사진 확보 (마네킹/행거 촬영)
- [ ] `rembg` 배경 제거 → `frontend/public/garments/shirt_001.png`
- [ ] 앵커 포인트 JSON 작성 → `frontend/public/garments/shirt_001.json`
  - [ ] leftShoulder / rightShoulder 좌표 [0~1]
  - [ ] leftWaist / rightWaist 좌표 [0~1]
  - [ ] leftHem / rightHem 좌표 [0~1]
  - [ ] `refShoulderCm` / `refTorsoCm` 기준 치수 기입

#### 11-2. TryOnScene GarmentWarper 통합

- [ ] `TryOnScene.tsx` — `<canvas id="garment-overlay">` 오버레이 레이어 추가
- [ ] 랜드마크 NDC → canvas px 좌표 변환 함수 구현
- [ ] GarmentWarper.warp() 매 프레임 호출 연결
- [ ] ctx.drawImage() 합성 + 실루엣 마스크 클리핑

#### 11-3. 스케일 매핑 + 사이즈 추천

- [ ] shoulderWidthCm / refShoulderCm 비율 → 의류 가로 스케일
- [ ] torsoLengthCm / refTorsoCm 비율 → 의류 세로 스케일
- [ ] SizeSelector.tsx XS/S/M/L/XL 판정 테이블 구현
- [ ] 측정 완료 시 추천 사이즈 자동 갱신

#### 11-4. 통합 검증

- [ ] 실시간 오버레이 ≥30fps 확인
- [ ] 팔 벌리기/내리기 시 1프레임 이내 의류 추종 확인
- [ ] Front 캡처 → 측정 → 오버레이 → 사이즈 추천 end-to-end 확인

---

### Step 12: Phase 2E GT 보정 구현

#### 12-1. Scale 안정화 (P0 — `contract_api/service.py`)

- [ ] `SCALE_MIN_CM_PER_PX = 0.05` 하한 추가
- [ ] `SCALE_MAX_CM_PER_PX = 0.25` 상한 강화 (기존 10.0)
- [ ] `validate_anatomical_ranges(measurements)` 함수 추가
  - [ ] shoulder_width: 25~75cm
  - [ ] waist_width: 20~65cm
  - [ ] arm_length: 30~80cm
  - [ ] leg_length: 50~120cm
  - [ ] torso_length: 25~70cm
  - [ ] inseam: 40~100cm
- [ ] 범위 이탈 부위 → 해당 부위만 None 처리 (전체 reject 금지)
- [ ] pytest 회귀 확인 (59 passed 유지)

#### 12-2. 팔 제외 실루엣 클리핑 (P1 — `webcam-baseline/app.js`)

- [ ] `extractTorsoSilhouetteWidthAtY(mask, y, landmarks, part)` 신규 함수
  - [ ] shoulder: keypoint(11,12) ± 15px 클리핑
  - [ ] waist: keypoint(23,24) ± 30px 클리핑
- [ ] 하이브리드 너비: max(keypointWidth, clippedSilhouetteWidth)
- [ ] 마스크 오버레이에 클리핑 범위 시각화 추가

#### 12-3. 길이 보정 계수 (P2 — `contract_api/service.py`)

- [ ] `WEBCAM_LENGTH_CORRECTION_FACTORS` dict 추가 (arm 0.85, leg 1.20, torso 0.78, inseam 0.96)
- [ ] 길이 계산 후 보정 계수 적용
- [ ] `webcam_meta.length_correction_applied: bool` 필드 추가
- [ ] pytest 회귀 확인

#### 12-4. GT 재벤치마크

- [ ] E-1~E-3 코드 반영 완료 확인
- [ ] 6명 × 5회 = 30세트 재측정 실행
- [ ] **이상치율 <5%** 달성 확인
- [ ] **MAE ≤ 2.0cm (핵심 치수)** 달성 확인
- [ ] **MAE ≤ 3.5cm (둘레)** 달성 확인

---

### Step 13: 백엔드 API 완성

#### 13-1. DB 마이그레이션

- [ ] `alembic revision --autogenerate -m "init"` 실행
- [ ] `alembic upgrade head` 실행
- [ ] 4개 테이블 생성 확인 (User, Garment, GarmentSize, Measurement)

#### 13-2. 인증 (auth.py)

- [ ] `POST /api/v1/auth/register` — bcrypt 해시 + User 저장
- [ ] `POST /api/v1/auth/login` — JWT 액세스(30분) + 리프레시(7일) 발급
- [ ] `POST /api/v1/auth/refresh` — 리프레시 검증 + 새 액세스 발급
- [ ] `GET  /api/v1/auth/me` — JWT 미들웨어 + 현재 사용자
- [ ] pytest: 정상/비밀번호 불일치/만료 케이스

#### 13-3. 의류 API (garments.py)

- [ ] GET /garments (목록 + 페이지네이션)
- [ ] GET /garments/{id} (상세 + GarmentSize 사이즈 차트)
- [ ] POST /garments (등록, 관리자 권한)
- [ ] PUT /garments/{id} / DELETE /garments/{id}

#### 13-4. 측정 + 핏 API

- [ ] POST /measurements — accuracy_grade 포함 저장
- [ ] GET /measurements — 내 이력 (최신순)
- [ ] POST /fitting/evaluate — 측정 ID + 의류 ID → 사이즈 추천 + 적합도(%)
- [ ] GET /fitting/history

#### 13-5. Docker Compose 통합

- [ ] `docker compose up --build` 6-service 기동 성공
- [ ] GET /health 200 OK 확인
- [ ] postgres + redis 연결 확인

---

### Step 14: Frontend-Backend 통합

#### 14-1. API 클라이언트

- [ ] `src/api/client.ts` — axios + JWT Bearer 인터셉터 + 토큰 갱신
- [ ] `src/api/auth.ts` / `garments.ts` / `measurements.ts` / `fitting.ts`

#### 14-2. React Query 훅

- [ ] `src/hooks/useAuth.ts` — 인증 상태 관리
- [ ] `src/hooks/useGarment.ts` — 의류 목록/상세 쿼리
- [ ] `useMeasurement` 확장 — 측정 완료 시 POST 자동 저장
- [ ] `useFitEvaluation` 확장 — 핏 평가 API 연동

#### 14-3. 페이지 연동

- [ ] 카탈로그 페이지 — 의류 목록 API 연동 (hardcode → API)
- [ ] 시착 페이지 — 측정 저장 + 핏 평가 흐름 연동

#### 14-4. 통합 검증

- [ ] 로그인 → 카탈로그 → 시착 → 측정 → 저장 → 추천 전체 흐름
- [ ] Docker Compose dev mode 프론트+백 연동 확인

---

### Phase 4 완료 게이트

| 항목 | 완료 기준 | 상태 |
|------|---------|------|
| Kalidokit Tier B 코드 | 직접 쿼터니언 솔버 + PoseMapper + BodyMeshManager | ✅ 완료 |
| GarmentWarper TPS | 20×20 메시 워핑 + 앵커 매핑 | ✅ 완료 |
| GarmentLoader | DRACO + 캐시 | ✅ 완료 |
| 측정 TS 포팅 | 96 vitest + 70 교차 검증 PASS | ✅ 완료 |
| 기술 검토 문서 | autofit-v2-technical-review.md | ✅ 완료 |
| Kalidokit Go/No-Go | 브라우저 실행 T-pose ±10° 판정 | [ ] |
| AR 2D 오버레이 | 의류 1벌 ≥30fps + 사이즈 추천 | [ ] |
| Phase 2E 보정 | 이상치율 <5%, MAE ≤ 2.0cm | [ ] |
| 백엔드 API | 4개 라우터 동작 + Docker 6-service | [ ] |
| Frontend-Backend | 측정→저장→핏평가 end-to-end | [ ] |
