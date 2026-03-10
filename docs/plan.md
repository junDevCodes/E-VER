# 가상 의류 피팅 단계별 작업 계획 (프로덕션 스캐폴딩 반영)

## 0. 목적/범위

- 목적: 웹캠 기반 신체 측정 파이프라인을 안정화하고, 프로덕션 프론트엔드(React + Three.js) + 백엔드(FastAPI + PostgreSQL) 위에서 실시간 AR 가상 피팅까지 단계적으로 구현한다.
- 범위: webcam-baseline 프로토타입 측정 로직을 프로덕션 TS 코드로 포팅하고, AR 가상화(2D -> 2.5D -> 3D) + TRELLIS.2 3D 의류 생성 + SMPL-X 바디 피팅 + Neural Cloth Simulation을 포함한다.
- 제외: 멀티레이어 4벌 이상 동시 시뮬레이션, 상용 의류 CAD 도구(CLO3D/Browzwear) 연동

---

## 0-1. 진행 상태 (2026-03-09 최신)

### 완료 항목

- Phase 1 (Day 1~3): 웹캠 캡처 + MediaPipe Pose + 품질 게이트
- Phase 2 (Day 4~8): FastAPI 계약 검증 계층 + BodyScale 측정 계층 (센서 + 웹캠 이중 구현)
- P0/P1/P2 코드 리뷰 결함 10건 수정 (`captureStep` 미선언 근본 원인 포함)
- `strict_1pct` -> `accuracy_grade` 리팩토링 (premium/standard/estimate 3등급)
- Depth Anything V2 ONNX 코드 통합 (시뮬레이션 -> 실제 추론 파이프라인)
- 캡처 루프 안정성 개선 (timestamp 가드, stableFrames 점진 감소, foot 임계값 완화)
- 폐기 문서 아카이브 (`SWIFTTRY_API_SPEC.md`, `planning.md`, `virtual-tryon-planning.md`)
- pytest 59 passed, `node --check` 통과
- 브라우저 실기 — Front/Side 캡처 정상, 게이트 안정, timestamp 에러 해소
- E2E API 호출 검증 (accuracy_grade 정상, 200 OK, depth_meta 필드 확인)
- Depth Anything 브라우저 실기 (WASM 폴백, 비동기 전환, 기하 보정 계수 적용)
- 정책 회귀 5항목 통과 (원본 저장 0건, TTL, SCHEMA_MISMATCH, 로그 버전, 회귀 테스트)
- GT 벤치마크 6세트 실행 (CONDITIONAL PASS — 길이 OK, 너비/둘레 구조적 개선 필요)
- 1-step 전환 판정 **NO-GO** 확정 (정면 depth body thickness 물리적 불가)
- Phase 2C 체표면 실루엣 기반 측정 (세그멘테이션 마스크 + 실루엣 너비 교체 + 화면 시각화)
- Phase 2D 수식 검증 + 상수 캘리브레이션 (depth ratio, BMI factor 연속 보간, 59 passed)
- **Phase 3 프로덕션 스캐폴딩 완료 (2026-03-09)**:
  - `frontend/`: React 18.3 + Vite 6 + Three.js 0.172 + R3F + MediaPipe + ONNX Runtime + TypeScript
  - `backend/`: FastAPI + SQLAlchemy 2.0 async + asyncpg + Alembic + uv
  - `infra/`: Docker Compose (nginx 1.27, api, postgres 16, redis 7, prometheus, grafana)
  - AR 코어 셸 모듈 9개 (`src/ar/`): BodyTracker, PersonTracker, LightEstimator, PoseMapper, BodyMeasurer, QualityGate, BodyMeshManager, ClothSimulator, GarmentLoader
  - Kalidokit v2 adapter 셸 (`src/lib/kalidokit/`) — MediaPipe v2 -> v1 변환 구조
  - `pnpm build` 통과, FastAPI import 통과

### 전환 이력

- diffusion 모델(SwiftTry/FitDiT) -> AR 가상화 방식으로 변경 결정
- 정확도 목표를 상대 오차(+-1%) -> 절대 오차(등급별) 기반으로 변경

### Phase 3 Step 5~6b — AR 코어 구현 완료 (2026-03-09)

- **Step 5 Kalidokit v2 PoC — Tier B(직접 쿼터니언) 코드 구현 완료**
  - `src/lib/kalidokit/index.ts`: 직접 쿼터니언 포즈 솔버 (~469행), 1-Euro 필터
  - `src/ar/PoseMapper.ts`: VRM 13개 본 매핑 + solvePose + filterPose
  - `src/ar/BodyMeshManager.ts`: GLTFLoader + VRMLoaderPlugin VRM 로딩
  - ⚠️ 브라우저 실행 Go/No-Go 판정은 미완
- **Step 6 측정 로직 TS 포팅 완료**
  - `src/ar/BodyMeasurer.ts`: 전체 측정 파이프라인 포팅 (3-path, Ramanujan, BMI 보간)
  - 96 vitest PASS, Python↔TS 교차 검증 70건 ±0.01cm
- **Step 6b 트래킹+측정 통합 인프라 완료**
  - BodyTracker, PersonTracker(arm clipping PoC-3), useCameraStream, useMeasurement, UI 컴포넌트
  - `tsc --noEmit` 0건, `vite build` 성공 (10.69s)
- **Step 7 AR 2D 부분 완료**
  - `src/ar/GarmentWarper.ts`: TPS 워핑 엔진 (~338행, PoC-2)
  - `src/ar/GarmentLoader.ts`: GLTFLoader + DRACOLoader + 캐시
  - 의류 에셋 준비 + 씬 통합은 미완
- **기술 검토 문서**: `docs/research/autofit-v2-technical-review.md` 작성 완료
  - 7개 기술 연동 포인트 + 6개 고난이도 기능 상세 분석 + MVP 리스크 완화 로드맵

### 진행중

- Phase 2E: GT 기반 보정 (수정 상수 기반 6세트 재벤치마크, scale 안정화, 팔 클리핑, 길이 보정)
- Phase 4 Step 10: 브라우저 실행 E2E 검증 + Kalidokit Go/No-Go 판정

### 다음

- Phase 4 Step 11~14: AR 2D 오버레이 MVP 완성 + 백엔드 API + Frontend-Backend 통합
- Phase 5: AR 2.5D + SMPL-X
- Phase 6: 3D 의류 드레이핑 + 멀티레이어

---

## 0-2. 핵심 전환 결정 요약

### A. diffusion -> AR 전환

- 기존: SwiftTry diffusion 모델 기반 배치 추론(4 MP4 + test_pairs.txt)
- 변경: AR 가상화 방식으로 실시간 의류 오버레이(단계적: 2D -> 2.5D -> 3D)
- 폐기 대상: SwiftTry 연동 경계(Phase 3-4 전체), DWPose+SAM2, R1~R4 폴백, rembg 캐시
- 유지 대상: 웹캠 캡처/게이트(Phase 1), BodyScale 측정(Phase 2), 계약 검증 계층

### B. 정확도 목표 절대 오차 전환

| 등급 | 대상 | 핵심 치수(어깨/기장) | 파생 치수(둘레) | 비고 |
|------|------|---------------------|----------------|------|
| **Premium** | 센서형(매장) | +-1.0cm | +-2.0cm | HC-SR04 거리 보정 + 웹캠 |
| **Standard** | 웹캠형(온라인, 키 입력) | +-2.0cm | +-3.5cm | Depth Anything 보조 |
| **Estimate** | 웹캠(키 미입력) | +-5.0cm | +-8.0cm | 참고용, Path B/C |

- 기존 `strict_1pct` 모드는 폐기하고, `accuracy_grade: premium/standard/estimate`로 대체

### C. Depth Anything 도입 전략

- 목적: 정면 1회 촬영으로 둘레 추정 정확도 향상(고정 depth_ratio -> 실측 depth)
- 결론: **1-step 전환 NO-GO** (정면 depth body thickness 물리적 불가, latency 6.4s > 1.5s)
- 현재 역할: 카메라 거리 보조 메타데이터로만 활용, 2-step(front+side) 유지
- 모델: Depth Anything V2 Metric Indoor Small
- 배포: 브라우저 ONNX WASM ~8.9초 (비동기 전환)

### D. 센서 스테이션 하드웨어 (RPi4 단독 구성)

| 부품 | 수량 | 역할 |
|------|------|------|
| HC-SR04 초음파 센서 | 1 | 사용자-카메라 거리 확인(빔 ~15도, +-1-2cm), 카메라 높이(~120cm)에 설치 |
| Raspberry Pi 4 | 1 | 센서 GPIO 직결 + 엣지 서버(웹캠+MediaPipe+FastAPI+AR) |
| USB 웹캠 | 1 | 720p/1080p 캡처 |

- HC-SR04 1개로 단순화: 빔 원추 15도(150cm에서 ~39cm) -> 부위별 깊이 구분 불가
- **현황**: 센서(HC-SR04, RPi4) 미도착 -> Track S 전면 보류, 도착 시 재개
- 아키텍처 진행: **A(RPi4 개발/프로토타입) -> B(RPi4 매장 단독) -> C(RPi4+GPU 서버)**

### E. 3D 의류 가상화 기술 스택 결정

기술 검토서(`docs/research/ar-3d-garment-technical-review.md`) 기반 결정 사항:

- **3D 생성**: TRELLIS.2 (4B params, MIT license) — O-Voxel open surface 의류 도메인 적합
- **바디 모델**: SMPL-X — beta(체형) + theta(포즈) 파라미터, BodyScale 측정값 -> beta 매핑
- **Cloth Simulation**: UNIC(단일 의류, 실시간) -> GNN 기반(멀티레이어, 고성능 GPU)
- **렌더링**: Three.js + R3F(웹) / Unity + AR Foundation(앱, 장기)
- **착용 스타일**: 파라메트릭 템플릿(넣입/빼입/단추/레이어드) — GarmentCode DSL 참조
- **멀티레이어**: 최대 3레이어(상하의+아우터), 사전 베이크 + 런타임 보간 전략

### F. 프로덕션 스캐폴딩 기술 스택 결정 (2026-03-09)

- **프론트엔드**: React 18.3 + Vite 6 + TypeScript, Three.js 0.172(pinned) + R3F 8 + drei 9
- **AR/3D 런타임**: @pixiv/three-vrm 3, @react-three/rapier 1.5, MediaPipe Tasks Vision, ONNX Runtime Web
- **상태 관리**: Zustand 5 + TanStack Query 5
- **스타일링**: Tailwind CSS 3.4
- **백엔드**: FastAPI + Pydantic 2 + SQLAlchemy 2.0 async + asyncpg + Alembic, uv 빌드
- **인프라**: Docker Compose (nginx 1.27, PostgreSQL 16, Redis 7, Prometheus, Grafana)
- **결정 사유**: 웹 우선 전략, Three.js pinned으로 R3F/drei/VRM 호환성 보장, async 풀스택

---

## 1. 고정 정책 (변경 없이 적용)

### 1-1. 입력 품질 게이트

- `N=10` 연속 프레임 안정화
- 필수 관절 평균 신뢰도 `>= 0.60`
- 정규화 이동 평균 `< 0.015`
- 평균 luma `60~200`
- Laplacian variance `>= 80`

게이트 실패 코드: `LOW_LIGHT`, `MOTION_BLUR`, `UNSTABLE_POSE`

### 1-2. 계약/보안 정책

- 계약 버전: `contract_version = "v1"`
- 스키마 불일치 시 즉시 실패: `SCHEMA_MISMATCH`
- 원본 웹캠 프레임은 영구 저장 금지
- 사용자 유래 중간 산출물은 TTL `24h` 자동 삭제

### 1-3. 브라우저 지원 범위 (MVP)

- 공식 지원: Chrome Desktop, Edge Desktop
- Safari/Firefox: 비공식 제한 모드(안내 배너)
- WebGPU 미지원 시 ONNX WASM 폴백

### 1-4. BodyScale 측정 정책

- 운영 트랙: **Track W(웹캠 + Depth Anything)** 우선, **Track S(HC-SR04 + 웹캠)** 매장용 병행(센서 도착 시)
- Track W: `scale_cm_per_px = ref_height_cm / pixel_height_px` 기반 + Depth Anything depth 보조
- Track S: HC-SR04 거리 측정으로 고정 거리(150cm) 확인 + 웹캠 측정 보정
- 프레이밍 게이트: `head<=40%`, `foot>=85%`, `body_span>=50%`, `N=15` 안정 (점진 감소 방식)
- 정확도 등급: `premium`(매장 +-1cm) / `standard`(온라인 +-2cm) / `estimate`(키 미입력 +-5cm)
- 실패 코드: `BODY_OUT_OF_FRAME`, `BODY_SCALE_LOW_CONFIDENCE`, `NOT_MEASURABLE`
- 센서 전용 실패 코드: `DISTANCE_SENSOR_UNAVAILABLE`, `DISTANCE_OUT_OF_RANGE`

### 1-5. AR 가상 피팅 인터페이스

#### 단계별 접근

| 단계 | 구현 | 기술 | 대상 환경 |
|------|------|------|-----------|
| **Phase A (MVP)** | 2D 오버레이 | 의류 정면 이미지 + TPS/어핀 워핑 + 관절 앵커 | 웹(Three.js + R3F) |
| **Phase B (고도화)** | 2.5D | 깊이감/그림자/parallax + 바디 실루엣 마스킹 | 웹(Three.js + WebGL) |
| **Phase C (프리미엄)** | 3D 메쉬 | SMPL-X 바디 + TRELLIS.2 의류 메쉬 + Neural Cloth Sim | 웹(Three.js+WebGPU) / 앱(Unity) |

#### 오프라인 에셋 파이프라인

```
[오프라인 에셋 파이프라인]
  의류 이미지 -> TRELLIS.2(fine-tuned) -> Raw 3D Mesh(.glb+PBR)
    -> 파라메트릭 템플릿화(사이즈/착용 스타일)
    -> Differentiable Cloth Sim(사전 시뮬레이션 -> Blend Shape 베이크)
    -> SMPL-X 바디 피팅 + 리깅/스키닝 -> 최종 에셋 저장

[실시간 렌더링 파이프라인]
  카메라(30fps) -> MediaPipe BlazePose -> 2D/3D Keypoints
    -> SMPL-X Fitting(실시간 체형+포즈)
    -> Neural Cloth Sim(UNIC/GNN) + 멀티레이어 충돌처리
    -> GPU 렌더링(Three.js+R3F) + 카메라 프레임 합성 -> 최종 출력
```

#### BodyScale 측정값 -> AR 매핑

- `shoulder_width_cm` -> 의류 가로 비율
- `torso_length_cm` -> 의류 세로 비율
- `chest_circumference_cm` -> SMPL-X beta 파라미터 -> 의류 드레이핑 형상
- `waist_circumference_cm` -> SMPL-X beta 파라미터 -> 하의/넣입 시뮬레이션

---

## 2. 실행 환경 전략

### 2-1. 노트북 로컬 (기본 트랙)

- 용도: 웹캠 입력, MediaPipe Pose, 품질 게이트, Depth Anything Small PoC, AR 2D 오버레이 개발
- 장점: 실제 사용자 환경과 가장 유사, 디버깅 속도 빠름
- 구성 A(개발 단계): 개발 PC + USB 웹캠 (센서 없이 webcam-beta 트랙)
- 프로덕션 개발: `pnpm dev` (frontend) + `uv run uvicorn` (backend) + `docker compose up` (infra)

### 2-2. RPi4 엣지 (매장 트랙 — 센서 도착 후 재개)

- 용도: 센서 스테이션 운영, Depth Anything Base 추론, 오프라인 매장 키오스크
- 구성 B: RPi4 + HC-SR04 GPIO 직결 + USB 웹캠 + HDMI 모니터
- 구성 C(장기): RPi4 게이트웨이 + 로컬 GPU 서버 연동

### 2-3. GPU 서버 (3D 에셋 + 실험 트랙)

- 용도: TRELLIS.2 3D 의류 생성(24GB+ GPU 필수), Depth Anything Large 벤치마크, Cloth Sim 학습
- 운영: Colab/RunPod에서 TRELLIS.2 fine-tune 및 에셋 생성 -> 결과 .glb 다운로드

---

## 3. 단계별 작업 계획

### Phase 1. 로컬 캡처/게이트 고정 (Day 1~3) -- 완료

웹캠 권한 요청/거부/재시도 UX, 720p 캡처 파이프라인, FPS/드롭률 계측.
MediaPipe Pose 키포인트 추출, 게이트 조건, 실패 코드별 가이드 UI.

---

### Phase 2. 측정/계약 계층 (Day 4~8) -- 완료

- Day 4~5: FastAPI 계약 계층 (`CaptureQualityResultV1`, `FallbackDecisionV1`, `PreprocessBundleV1`, `SCHEMA_MISMATCH` fail-fast)
- Day 6~8: BodyScale 측정 계층 (센서 + 웹캠 이중 구현, 어깨/허리 너비 + 둘레 + 길이, 정면+측면 2-step)

---

### Phase 2B~2D. 기반 안정화 + 실루엣 측정 + 캘리브레이션 -- 완료

#### Phase 2B: 기반 안정화 + 벤치마크

- P0 브라우저 실기 검증 + 캡처 루프 안정화
- GT 벤치마크 6세트 실행 (CONDITIONAL PASS — 길이 OK, 너비/둘레 구조적 개선 필요)
- Depth Anything Small 브라우저 PoC (WASM ~8.9초, 비동기 전환)
- 1-step 전환 판정 **NO-GO** (정면 depth body thickness 물리적 불가)

#### Phase 2C: 체표면 실루엣 기반 측정

- keypoint 기반 너비 측정의 구조적 과소추정 해결 (어깨 -17%, 허리 -54%)
- 세그멘테이션 마스크 실루엣 너비로 교체하여 체표면 경계 직접 측정
- `extractSilhouetteWidthAtY()` / `extractAllSilhouetteWidths()` 구현
- 실루엣 화면 시각화: OffscreenCanvas 마스크 오버레이 + 측정 밴드 수평선

#### Phase 2D: 수식 검증 + 상수 캘리브레이션

- RoyMech British anthropometric 50th percentile 기반 교차 검증
- depth ratio 교정: kp shoulder 0.60, waist 0.71 / sil shoulder 0.58, waist 0.65
- BMI factor 연속 선형 보간 `_lerp_bmi_factor()` 전환, DEFAULT 0.80 -> 0.88
- Ramanujan 2nd approximation, Pinhole camera model 수식 정확 확인
- 59 pytest passed

---

### Phase 2E. GT 기반 보정 -- 진행중

#### 배경

Phase 2D에서 수정된 상수가 실제 GT 대비 개선되었는지 실기 재벤치마크 필요.

#### 작업 항목

- [ ] GT 재벤치마크: 수정 상수 기반 6세트 실측 (너비 오차 <=5%, 둘레 오차 <=10% 목표)
- [ ] scale 안정화: 동일 사용자 반복 측정 변동계수(CV) 5% 이내
- [ ] 팔 클리핑 보정: 실루엣 너비에서 팔 영역 제거 로직 검토
- [ ] 길이 보정: 인심/몸통 길이 랜드마크 매핑 미세 조정
- [ ] 감도 파라미터 튜닝: 성공률 >=80% 목표

#### 완료 기준

- 6세트 재벤치마크에서 너비 MAE <=3cm, 둘레 MAE <=5cm
- 반복 측정 CV 5% 이내

---

### Phase 3. 프로덕션 스캐폴딩 + AR 코어 -- 스캐폴딩 완료, 포팅 진행중

#### Step 1: 프론트엔드 스캐폴딩 -- 완료

- React 18.3 + Vite 6 + TypeScript 5 프로젝트 설정
- Three.js 0.172(pinned) + R3F 8 + drei 9 + rapier 1.5 + three-vrm 3
- MediaPipe Tasks Vision + ONNX Runtime Web 의존성
- Zustand 5 + TanStack Query 5 상태 관리
- Tailwind CSS 3.4 + PostCSS + Autoprefixer
- ESLint 9 + Vitest + Playwright 테스트 인프라
- **검증**: `pnpm build` (tsc -b && vite build) 통과

#### Step 2: 백엔드 스캐폴딩 -- 완료

- FastAPI + uvicorn + Pydantic 2 + pydantic-settings
- SQLAlchemy 2.0 async + asyncpg + Alembic 마이그레이션
- PyJWT + passlib[bcrypt] 인증 모듈
- Redis 5 (hiredis) 캐시/세션
- httpx + python-multipart
- 앱 구조: `app/api/v1/` (auth, garments, measurements, fitting), `app/models/`, `app/services/`, `app/core/`
- 개발 의존성: pytest + pytest-asyncio + pytest-bdd + ruff
- **검증**: FastAPI import 통과

#### Step 3: 인프라 스캐폴딩 -- 완료

- `infra/docker-compose.yml`: nginx 1.27, api, postgres 16, redis 7, prometheus, grafana
- `infra/docker-compose.dev.yml`: 개발용 오버라이드
- 서비스 헬스체크: postgres `pg_isready`, redis `redis-cli ping`
- nginx -> api reverse proxy, frontend static serving

#### Step 4: AR 코어 셸 모듈 -- 완료

`frontend/src/ar/` 디렉토리에 9개 모듈 + types/interfaces 정의:

| 모듈 | 역할 | 상태 |
|------|------|------|
| `BodyTracker` | MediaPipe BlazePose 래퍼 (33 kp) | 셸 (타입 정의) |
| `PersonTracker` | 세그멘테이션 마스크 + 실루엣 추출 | 셸 (타입 정의) |
| `LightEstimator` | 장면 조명 추정 | 셸 (타입 정의) |
| `PoseMapper` | 키포인트 -> VRM bone rotation 변환 | 셸 (타입 정의) |
| `BodyMeasurer` | 신체 치수 측정 (service.py 포팅 대상) | 셸 (타입 정의) |
| `QualityGate` | 캡처 품질 게이트 | 셸 (타입 정의) |
| `BodyMeshManager` | SMPL-X / VRM 바디 메쉬 관리 | 셸 (타입 정의) |
| `ClothSimulator` | UNIC/GNN 의류 물리 시뮬레이션 | 셸 (타입 정의) |
| `GarmentLoader` | .glb 의류 에셋 로드/캐싱 | 셸 (타입 정의) |

Kalidokit v2 adapter (`src/lib/kalidokit/`): MediaPipe Tasks Vision v2 -> v1 변환 구조 작성.

#### Step 5: Kalidokit v2 PoC -- ✅ 코드 완료 (실행 테스트 미완)

**결정: Tier B(직접 쿼터니언) 채택** — Kalidokit v1 API v2 비호환으로 Tier A 스킵.

구현 완료:

- `src/lib/kalidokit/index.ts` (~469행): 직접 쿼터니언 포즈 솔버
  - `solvePose()`: MediaPipe 33 랜드마크 → 13개 본 쿼터니언 계산
  - `quatFromTo()`, `quatFromAxisAngle()`, `localRotation()`: 벡터 외적/내적 기반
  - `OneEuroFilter`: 속도 적응형 떨림 저감 (SLERP 기반)
  - `createPoseFilters()`, `filterPose()`: 본별 필터 관리
  - 좌표 변환: MediaPipe(Y-down) → Three.js(Y-up) + Z 뒤집기
- `src/ar/PoseMapper.ts`: VRM 1.0 13개 본 매핑 (hips~rightLowerLeg)
  - `applyPose()`: solvePose → filterPose → VRM bone quaternion 적용
- `src/ar/BodyMeshManager.ts`: GLTFLoader + VRMLoaderPlugin VRM 모델 로딩
  - `loadModel()`: Promise 기반, 180° Y회전
  - `updateBones()`: Map → VRMHumanBoneName 캐스팅

미완료:

- ⚠️ 브라우저 실행 테스트 (T-pose ±10°, ≥20fps, 떨림 <5°)
- ⚠️ Go/No-Go 판정 대기

#### Step 6: 측정 로직 TS 포팅 -- ✅ 완료 (96 vitest PASS)

구현 완료:

- `src/ar/BodyMeasurer.ts`: service.py 전체 포팅
  - `lerpBmiFactor()`: BMI 6점 보간 (keypoint/silhouette 별도)
  - `ellipsePerimeter()`: Ramanujan II 근사
  - `measure()`: 3-path 스케일 + 실루엣 우선 + 둘레 + 길이
  - `MeasurementResult`: 14개 필드 + `accuracyGrade`
- `src/ar/QualityGate.ts`: 기본 게이트 구현
- Python↔TS 교차 검증: 70건 ±0.01cm 이내 PASS

#### Step 6b: 트래킹+측정 통합 인프라 -- ✅ 완료

구현 완료:

- `src/hooks/useCameraStream.ts`: getUserMedia + 비디오 공유
- `src/ar/BodyTracker.ts`: PoseLandmarker v2 + GPU→CPU 폴백 + segmentationMask
- `src/ar/PersonTracker.ts`: 실루엣 너비 추출 + **arm clipping (PoC-3)**
  - polyline arm zone 배제, A/B 스위치 (`setArmClipping()`)
- `src/hooks/useBodyTracking.ts`, `useMeasurement.ts`: 통합 훅
- `src/components/MeasurementOverlay.tsx`, `UserInputForm.tsx`: UI
- `tsc --noEmit` 0건, `vite build` 성공 (10.69s)

#### Step 7: AR 2D 오버레이 코어 -- 부분 완료

구현 완료:

- `src/ar/GarmentWarper.ts` (~338행): TPS 워핑 엔진 (PoC-2)
  - `solveTPS()`: [K P; P' 0] 선형계 풀이, 정규화 1e-6
  - `computeWarpedVertices()`: 20×20 메시 그리드 → Float32Array
  - `landmarksToBodyAnchors()`: 33 랜드마크 → 13개 의류 앵커
- `src/ar/GarmentLoader.ts`: GLTFLoader + DRACOLoader + in-memory 캐시
  - DoubleSide + transparent + alphaTest: 0.01

미완료:

- 의류 이미지 에셋 준비 (배경 제거 PNG + 앵커 JSON)
- TryOnScene 씬 통합 + 스케일 매핑 + 사이즈 추천 UI

---

### Phase 4. AR 2D 오버레이 MVP (~2-3주)

#### Day N+1~3: AR 2D 렌더링 엔진

작업:

- R3F `<Canvas>` + `<CameraFeed>` 컴포넌트 구현 (웹캠 -> Three.js texture)
- MediaPipe 33 키포인트 -> 의류 앵커포인트 매핑 테이블 설계
- TPS(Thin Plate Spline) 또는 어핀 워핑으로 의류 이미지 변형
- BodyMeasurer 측정값 -> 의류 스케일링 자동 매핑

완료 기준:

- 정면 고정 자세에서 의류 이미지가 신체에 자연스럽게 오버레이
- 측정값 변경 시 의류 스케일 자동 조정
- 렌더링 30fps 이상

#### Day N+4~6: 의류 에셋 파이프라인 + 사이즈 추천

작업:

- 의류 에셋 준비 방식 확정 (상품 사진 자동 처리 vs 마네킹 규격 촬영)
- 측정값 -> 사이즈 추천 로직(S/M/L 매핑 테이블)
- TRELLIS.2 3D 의류 생성 PoC 착수 (GPU 서버)
- AR 렌더링과 사이즈 추천 UI 통합

완료 기준:

- 의류 1벌 이상 AR 2D 오버레이 + 사이즈 추천 end-to-end 동작
- TRELLIS.2 PoC: 의류 이미지 3건 이상 -> 3D 메쉬 생성 성공

---

### Phase 5. AR 2.5D + SMPL-X 통합 (~3-4주)

#### AR 2.5D 깊이감 + 그림자

작업:

- Three.js 기반 깊이감/그림자 효과 (Parallax: Depth Anything depth map, AO 그림자)
- 바디 실루엣 기반 의류 마스킹 개선 (PersonTracker 세그멘테이션)
- LightEstimator 장면 조명 추정 -> 의류 조명 동기화
- 자세 변화 시 부드러운 의류 추종 (pose-dependent 워핑)

완료 기준:

- 2D 대비 시각적 깊이감/현실감 체감 가능
- 자세 변화(팔 벌리기, 회전) 시 의류 자연스러운 추종

#### SMPL-X 바디 모델 통합

작업:

- SMPL-X 모델 로드 및 파라미터 체계 구현 (beta 체형 + theta 포즈)
- BodyMeasurer 측정값 -> SMPL-X beta 파라미터 매핑 regression
- BodyTracker 키포인트 -> PoseMapper -> SMPL-X theta 실시간 피팅
- BodyMeshManager에서 SMPL-X 메쉬 렌더링

완료 기준:

- BodyScale 측정값으로 개인화된 SMPL-X 바디 메쉬 생성
- 실시간 포즈 추적 시 바디 자연스러운 움직임
- 바디 메쉬 위에 의류 오버레이 위치 정합

#### TRELLIS.2 Fine-tuning + 의류 3D 에셋 파이프라인

작업:

- TRELLIS.2 의류 데이터셋 fine-tuning (GPU 서버, O-Voxel 변환)
- 생성된 .glb 메쉬 후처리 자동화 (PBR 최적화, non-manifold 제거, 면수 최적화)
- GarmentLoader로 .glb 로드/캐싱 검증
- 파라메트릭 사이즈 시스템: SMPL-X beta 매핑 기반 의류 리사이즈

완료 기준:

- Fine-tuned TRELLIS.2로 의류 5종 이상 3D 생성 품질 확인
- .glb -> GarmentLoader -> R3F 렌더링 정상 동작

---

### Phase 6. 3D 의류 드레이핑 + 멀티레이어 (~4-6주)

#### Neural Cloth Simulation 통합

작업:

- ClothSimulator: UNIC(Neural Deformation Field) 단일 의류 실시간 드레이핑
- SMPL-X 바디 위에 의류 메쉬 드레이핑 (정점 = SMPL 정점 + displacement offset)
- WebGPU 가속 또는 서버 사이드 추론 + WebSocket 스트리밍

완료 기준:

- 단일 의류 실시간 드레이핑 30fps (WebGPU) 또는 15fps (WASM 폴백)

#### 착용 스타일 템플릿

| 착용 방식 | 구현 방법 | 우선순위 |
|-----------|-----------|----------|
| 빼입 (untucked) | 기본 드레이프 결과 그대로 | P0 (MVP) |
| 넣입 (tuck-in) | waist 기준 clipping plane + 메시 변형 | P1 |
| 단추 잠그기 | 닫힌 상태 기본 토폴로지 + Morph Target | P1 |
| 단추 열기 | 좌/우 패널 분리 -> Blend Shape 열림 제어 | P2 |
| 레이어드 | 멀티레이어 cloth collision (최대 3레이어) | P3 |

#### 멀티레이어 충돌 처리

작업:

- GNN 기반 멀티레이어 cloth simulation (상하의 2레이어 + 아우터 3레이어)
- 사전 베이크: 대표 포즈 N개 오프라인 시뮬레이션 -> Blend Shape -> 런타임 보간
- 메시 간 관통(penetration) 방지 + 간격 유지

완료 기준:

- 상하의 2레이어 실시간 충돌 없이 동작
- 3레이어(+아우터) 사전 베이크 기반 동작 확인

#### 센서 스테이션 (Track S, 센서 도착 후)

- 구성 A: RPi4 GPIO HC-SR04 폴링 + 웹캠 조합 벤치마크
- 구성 B: RPi4 매장 단독 (FastAPI + MediaPipe + Depth Anything Base)
- 구성 C: RPi4 게이트웨이 + GPU 서버 연동 (TRELLIS.2 + Cloth Sim 서버 사이드)

---

## 4. 환경별 병행 계획

### Track W. 웹 프로덕션 (온라인, 메인 트랙)

- **프론트엔드**: `frontend/` React + R3F 기반 AR 오버레이 개발
- **백엔드**: `backend/` FastAPI + PostgreSQL 기반 API 개발
- **인프라**: `infra/` Docker Compose 기반 개발/배포
- Depth Anything Small ONNX 브라우저 추론
- BodyMeasurer/QualityGate TS 포팅 + 단위 테스트
- AR 2D/2.5D 오버레이 개발 (R3F + CameraFeed)
- SMPL-X 웹 렌더링 검증

### Track S. 센서 스테이션 (매장, 보류)

- 구성 A -> B -> C 단계적 확장 (센서 도착 후 재개)
- HC-SR04 + 웹캠 조합 측정 정확도 벤치마크
- 매장 키오스크 UI/UX

### Track G. GPU 서버 (3D 에셋 생성)

- TRELLIS.2 fine-tuning 및 의류 3D 생성
- Neural Cloth Simulation 학습/벤치마크
- 멀티레이어 사전 베이크 시뮬레이션

---

## 5. 테스트/수용 기준

### 측정 파이프라인

- 게이트 판정 테스트: 정상/저조도/블러/흔들림 케이스 검증
- BodyScale 정렬 테스트: 머리/발 가이드 pass/reject 검증
- GT 벤치마크 테스트: 6명x3회 줄자 실측 대비 MAE 산출
- Depth Anything 테스트: 고정 ratio vs depth 실측 둘레 비교
- 계약 테스트: 스키마 오류 시 `SCHEMA_MISMATCH` 즉시 반환
- 개인정보 테스트: 원본 프레임 영구 저장 0건

### 프로덕션 코드

- Python <-> TS 교차 검증: 동일 입력 동일 출력 (+-0.01cm)
- BodyMeasurer.ts 단위 테스트: vitest 전체 통과
- QualityGate.ts 판정 테스트: Python contracts.py와 100% 일치
- R3F 렌더링 테스트: CameraFeed + 의류 오버레이 시각적 검증
- E2E 테스트: Playwright 기반 캡처 -> 측정 -> 피팅 플로우

### AR 렌더링

- AR 2D 오버레이 테스트: 의류 앵커-관절 정합, 스케일 자동 조정
- AR 2.5D 테스트: 깊이감/그림자 시각적 품질, 자세 추종 부드러움
- SMPL-X 피팅 테스트: BodyScale -> beta 매핑 정확도, 실시간 포즈 추적 지연
- Kalidokit 정합 테스트: T-pose 기준 +-10도 이내

### 3D 의류 파이프라인

- TRELLIS.2 생성 테스트: 의류 이미지 -> .glb 출력 품질 평가
- GarmentLoader 캐싱 테스트: idb-keyval 기반 캐시 히트율 >= 95%
- Cloth Sim 테스트: 단일 의류 드레이핑 물리적 자연스러움
- 멀티레이어 테스트: 2-3레이어 관통 발생 빈도

### 인프라

- Docker Compose 통합 테스트: `docker compose up` -> 전체 서비스 헬스체크 통과
- DB 마이그레이션 테스트: Alembic upgrade/downgrade 무결성
- Redis 세션 테스트: 캐시 TTL 동작 확인

### 수치 목표

| 항목 | 목표 | 비고 |
|------|------|------|
| false trigger | < 5% | 품질 게이트 |
| missed trigger | < 8% | 품질 게이트 |
| Standard 핵심 치수 MAE | <= 2.0cm | 웹캠+키입력 |
| Standard 둘레 MAE | <= 3.5cm | 웹캠+키입력 |
| Premium 핵심 치수 MAE | <= 1.0cm | 매장 센서 |
| Premium 둘레 MAE | <= 2.0cm | 매장 센서 |
| Depth Anything 브라우저 추론 | <= 500ms | Small 모델 (현재 ~8.9s, 개선 필요) |
| HC-SR04 반복편차 | <= 20mm | 고정 거리 |
| AR 2D 오버레이 렌더링 | >= 30fps | R3F |
| SMPL-X 포즈 피팅 지연 | <= 50ms | 실시간 추적 |
| TRELLIS.2 의류 생성 | <= 60s (1024^3) | H100 기준 |
| 단일 의류 Cloth Sim | >= 30fps | UNIC/WebGPU |
| 멀티레이어 Cloth Sim | >= 15fps | GNN/GPU 서버 |
| Python-TS 교차 오차 | <= 0.01cm | 측정 로직 포팅 |
| 실루엣 너비 MAE | <= 3.0cm | 세그멘테이션 기반 |
| 실루엣 둘레 MAE | <= 5.0cm | 세그멘테이션 기반 |
| pnpm build | 0 errors | 프로덕션 빌드 |
| pytest (contract_api) | >= 59 passed | 기존 테스트 |

---

## 6. 최종 산출물 체크리스트

### 완료

- [x] 계약 v1 검증 API 문서/테스트 결과 (50 passed)
- [x] BodyScale 측정 정책/계약 문서 및 테스트 결과
- [x] P0/P1/P2 코드 결함 수정 및 회귀 테스트
- [x] P0 브라우저 실기 검증
- [x] Depth Anything Small 브라우저 PoC 결과 (WASM ~8.9초, 비동기 전환)
- [x] 정책 회귀 5항목 통과
- [x] GT 벤치마크 리포트 6세트 (CONDITIONAL PASS)
- [x] 1-step 전환 판정 결과 — NO-GO
- [x] 세그멘테이션 마스크 통합 + 실루엣 너비 추출
- [x] 실루엣 기반 너비/둘레 측정 교체 (프론트+백엔드)
- [x] BMI 보정 계수 재캘리브레이션
- [x] 실루엣 화면 시각화 (OffscreenCanvas + 측정 밴드)
- [x] Ramanujan 근사식 검증, depth ratio 교정, BMI factor 연속 보간
- [x] pytest 59 passed
- [x] **프론트엔드 스캐폴딩** (React 18.3 + Vite 6 + Three.js 0.172 + R3F, `pnpm build` 통과)
- [x] **백엔드 스캐폴딩** (FastAPI + SQLAlchemy 2.0 + asyncpg + Alembic, import 통과)
- [x] **인프라 스캐폴딩** (Docker Compose: nginx, api, postgres, redis, prometheus, grafana)
- [x] **AR 코어 셸 모듈 9개** (BodyTracker, PersonTracker, LightEstimator, PoseMapper, BodyMeasurer, QualityGate, BodyMeshManager, ClothSimulator, GarmentLoader)
- [x] **Kalidokit v2 adapter 셸** (v2 -> v1 landmark 변환 구조)
- [x] **AR 코어 모듈 구현 (Step 5+6+6b+7 코드 완료, 2026-03-09)**:
  - Kalidokit Tier B 직접 쿼터니언 솔버, PoseMapper VRM 매핑, BodyMeshManager VRM 로딩
  - BodyMeasurer.ts 전체 포팅 (96 vitest, 70건 교차 검증 PASS)
  - PersonTracker arm clipping (PoC-3), GarmentWarper TPS (PoC-2), GarmentLoader DRACO
  - `tsc --noEmit` 0건, `vite build` 성공, pytest 59 PASS
- [x] **기술 구현 가능성 종합 검토 문서** (`docs/research/autofit-v2-technical-review.md`)
  - 7개 기술 연동 포인트 + 6개 고난이도 기능 상세 분석 + MVP 리스크 완화 로드맵

### Phase 2E (진행중)

- [ ] GT 재벤치마크 (수정 상수 기반 6세트)
- [ ] scale 안정화 + 팔 클리핑 보정 + 길이 보정
- [ ] 감도 파라미터 튜닝 (성공률 >=80%)

### Phase 3 (AR 코어 — 코드 완료, 실행 검증 미완)

- [x] Kalidokit Tier B 직접 쿼터니언 구현 (Step 5)
- [x] BodyMeasurer.ts 포팅 + Python 교차 검증 70건 ±0.01cm (Step 6)
- [x] QualityGate.ts 기본 구현 (Step 6)
- [x] 트래킹+측정 통합 인프라 (Step 6b) — 96 vitest PASS
- [x] GarmentWarper TPS 워핑 엔진 (Step 7, PoC-2)
- [x] GarmentLoader DRACO + 캐시 (Step 7)
- [x] PersonTracker arm clipping (Step 6b, PoC-3)
- [x] PoseMapper VRM 본 매핑 (Step 5)
- [x] BodyMeshManager VRM 로딩 (Step 5)
- [x] 기술 검토 문서 작성 (`docs/research/autofit-v2-technical-review.md`)
- [ ] ⚠️ 브라우저 E2E 실행 테스트 (Step 10)
- [ ] ⚠️ Kalidokit Go/No-Go 판정 (Step 10)

### Phase 4 (AR 2D MVP — 부분 진행)

- [x] GarmentWarper TPS 코어 구현 (PoC-2 코드 완료)
- [x] GarmentLoader DRACO 로딩 + 캐시 구현
- [ ] 브라우저 E2E 실행 검증 + Kalidokit Go/No-Go (Step 10)
- [ ] AR 2D 오버레이 MVP 데모 — 의류 1벌 이상 (Step 11)
- [ ] R3F TryOnScene + GarmentWarper 씬 통합 (Step 11)
- [ ] 의류 에셋 준비 (배경 제거 PNG + 앵커 JSON) (Step 11)
- [ ] 사이즈 추천 로직 + UI (Step 11)
- [ ] 백엔드 API CRUD + Docker 통합 (Step 13)
- [ ] Frontend-Backend 통합 (Step 14)
- [ ] TRELLIS.2 PoC 결과 (의류 3건 이상 .glb 생성 품질 평가)

### Phase 5 (AR 2.5D + SMPL-X)

- [ ] AR 2.5D 깊이감/그림자 데모
- [ ] SMPL-X beta 파라미터 <-> BodyScale 매핑 검증 리포트
- [ ] TRELLIS.2 fine-tuned 모델 의류 5종 생성 품질 평가
- [ ] 파라메트릭 사이즈 시스템 프로토타입

### Phase 6 (3D 드레이핑 + 멀티레이어)

- [ ] UNIC 단일 의류 실시간 드레이핑 데모
- [ ] 착용 스타일 템플릿 2종 이상(넣입/빼입) 동작
- [ ] 멀티레이어 2레이어 충돌 없는 드레이핑 데모
- [ ] 센서 스테이션 구성 A~C 동작 확인

---

## 7. 폐기 항목

아래 항목은 기술 전환으로 더 이상 유효하지 않다.

### SwiftTry/diffusion 전환 관련

- `SWIFTTRY_API_SPEC.md` — 참조 보관만, 신규 작업 불가
- 추론 경계 산출물(4 MP4 + `test_pairs.txt`) — 폐기
- DWPose + SAM2 아티팩트 — 폐기
- `REPAINT_BINARIZE`, `MASK_RESIZE_NEAREST` 패치 — 폐기
- `tryon_video()` 연동 — 폐기
- R1~R4 폴백 규칙(SCHP/rembg 기반) — AR에서 재정의 필요
- rembg 의류 캐시(Day9-10 기존 계획) — AR 의류 에셋으로 대체

### 정확도/측정 관련

- `strict_1pct` 정확도 모드 — `accuracy_grade` 등급 체계로 대체 (deprecated alias만 잔존)
- ToF 거리센서 전용 설계 — HC-SR04 기반으로 재설계
- 1-step(정면만) 전환 — NO-GO 확정, 2-step 유지

### 3D 기술 관련

- Meshy AI 단독 사용 — TRELLIS.2 기반으로 재설계 (단독 사용 불가 판정)

### webcam-baseline 프로토타입 (단계적 폐기 예정)

- `webcam-baseline/app.js` — Phase 3 Step 6 포팅 완료 후 프로덕션 코드로 대체
- `contract_api/` — 백엔드 포팅 완료 후 `backend/app/` 로 대체
- 폐기 시점: Phase 4 AR MVP 완성 후 webcam-baseline은 레퍼런스 보관으로 전환

---

## 8. 핵심 기술 스택 요약

### 프론트엔드 (확정, 버전 pinned)

| 패키지 | 버전 | 역할 |
|--------|------|------|
| React | 18.3 | UI 프레임워크 |
| Three.js | **0.172.0 (pinned)** | 3D 렌더링 엔진 |
| @react-three/fiber | 8 | React Three.js 바인딩 |
| @react-three/drei | 9 | R3F 유틸리티/헬퍼 |
| @react-three/rapier | 1.5 | 물리 엔진 바인딩 |
| @pixiv/three-vrm | 3 | VRM 아바타 로드/렌더링 |
| @mediapipe/tasks-vision | 0.10 | Pose/Segmentation 추론 |
| onnxruntime-web | 1 | Depth Anything ONNX 추론 |
| Zustand | 5 | 전역 상태 관리 |
| @tanstack/react-query | 5 | 서버 상태/캐시 |
| idb-keyval | 6 | IndexedDB 에셋 캐시 |
| Tailwind CSS | 3.4 | 유틸리티 CSS |
| Vite | 6 | 빌드 도구 |
| TypeScript | 5 | 타입 시스템 |

### 백엔드 (확정)

| 패키지 | 버전 | 역할 |
|--------|------|------|
| FastAPI | >= 0.115 | 웹 프레임워크 |
| uvicorn | >= 0.32 | ASGI 서버 |
| SQLAlchemy | 2.0 (async) | ORM + 비동기 DB |
| asyncpg | >= 0.30 | PostgreSQL 드라이버 |
| Alembic | >= 1.14 | DB 마이그레이션 |
| Pydantic | >= 2.10 | 데이터 검증/직렬화 |
| PyJWT | >= 2.10 | JWT 인증 |
| Redis (hiredis) | >= 5.2 | 캐시/세션 |
| httpx | >= 0.28 | HTTP 클라이언트 |
| Python | >= 3.11 | 런타임 |
| uv | latest | 패키지 매니저/빌드 |

### 인프라 (확정)

| 서비스 | 버전 | 역할 |
|--------|------|------|
| nginx | 1.27-alpine | 리버스 프록시 + 정적 파일 |
| PostgreSQL | 16-alpine | 주 데이터베이스 |
| Redis | 7-alpine | 캐시/세션 스토어 |
| Prometheus | 2.54 | 메트릭 수집 |
| Grafana | 11.3 | 모니터링 대시보드 |

### AI/ML 모델

| 역할 | 선정 기술 | 비고 |
|------|-----------|------|
| 3D 의류 생성 | **TRELLIS.2** (fine-tuned) | O-Voxel open surface, MIT, 24GB+ GPU |
| 바디 모델 | **SMPL-X** | beta/theta 파라미터, BodyScale 매핑 |
| Pose Estimation | **MediaPipe BlazePose** | 33 kp, 30fps+, 브라우저 네이티브 |
| Cloth Simulation | **UNIC** (단일) / **GNN** (멀티레이어) | UNIC 실시간, GNN self-collision |
| 깊이 추정 | **Depth Anything V2 Metric Indoor** | Small ONNX 브라우저, 카메라 거리 보조 |
| 파라메트릭 템플릿 | **GarmentCode** 참조 자체 DSL | 봉제 패턴 프로그래밍 |

---

## 9. 핵심 리스크 관리

### Risk 1: Kalidokit v2 정합 (HIGH, Phase 3 Step 5)

- **문제**: MediaPipe Tasks Vision v2 출력 -> VRM bone rotation 변환 시 기존 Kalidokit v1 호환성 불확실
- **영향**: AR 오버레이에서 바디 추적 부정확 -> 의류 위치 정합 실패
- **완화**: Tier A(thin adapter) -> Tier B(직접 quaternion 계산) 2단계 전략
- **Go/No-Go**: T-pose 기준 관절 각도 +-10도 이내
- **대안**: Tier B 실패 시 MediaPipe Holistic legacy API 폴백 검토

### Risk 2: Python -> TS 측정 로직 포팅 (MEDIUM, Phase 3 Step 6)

- **문제**: 부동소수점 연산 차이, Ramanujan 근사 정밀도, BMI 보간 경계 조건
- **영향**: Python/TS 간 측정값 불일치 -> 사이즈 추천 오차
- **완화**: 교차 검증 +-0.01cm 기준, 동일 테스트 데이터셋으로 자동 비교
- **지표**: 교차 검증 통과율 100%

### Risk 3: TRELLIS.2 의류 생성 품질

- **문제**: 범용 3D 모델이라 봉제선, 디테일 부족 가능
- **영향**: 의류 현실감 저하 -> 사용자 신뢰도 감소
- **완화**: 의류 3D 데이터셋 fine-tune + 후처리 자동화 파이프라인
- **지표**: fine-tune 전후 시각적 품질 비교

### Risk 4: 멀티레이어 실시간 충돌 처리

- **문제**: 2벌 이상 의류 간 물리 시뮬레이션 실시간 매우 어려움
- **영향**: 레이어드 스타일 지원 불가 또는 성능 저하
- **완화**: 사전 베이크(대표 포즈별 Blend Shape) + 런타임 보간, 최대 3레이어 제한
- **지표**: 3레이어 렌더링 15fps 이상

### Risk 5: 실시간 파이프라인 성능

- **문제**: Pose estimation + SMPL fitting + cloth sim + rendering 매 프레임 처리
- **영향**: 프레임 드롭, 사용자 체감 지연
- **완화**: BlazePose 경량 모델, UNIC Neural 방식, WebGPU 가속, 서버 사이드 분리
- **지표**: 전체 파이프라인 end-to-end <= 33ms (30fps)

### Risk 6: GPU 서버 의존성

- **문제**: TRELLIS.2(24GB+), fine-tuning, 멀티레이어 sim 모두 GPU 필수
- **영향**: 개발/운영 비용 증가, 오프라인 매장 배포 제약
- **완화**: 에셋 사전 생성(오프라인) + 경량 런타임(온라인 분리), 구성 A->B->C 점진적 확장
- **지표**: 온라인 모드 GPU 불필요(사전 생성 에셋 사용)

### Risk 7: 센서 도착 지연 (현재 발생중)

- **문제**: HC-SR04, RPi4 부품 미도착으로 Track S 진행 불가
- **영향**: Premium 등급(매장) 검증 지연
- **완화**: Track W(웹캠 온라인) 메인으로 진행, Track S는 부품 도착 후 재개
- **상태**: 도착 시까지 보류, 영향은 제한적 (온라인 모드 우선)

### Risk 8: Three.js 버전 호환성

- **문제**: Three.js 0.172 pinned 상태에서 R3F/drei/three-vrm 업데이트 시 호환성 깨질 수 있음
- **영향**: 빌드 실패, 런타임 에러
- **완화**: Three.js pinned, 의존 패키지 업데이트 전 반드시 빌드 검증
- **지표**: `pnpm build` 0 errors 유지

---

## 10. 기획 문서 이슈 대처 계획 (2026-03-09 검토 결과)

> `docs/design/`, `docs/planning/` 전체 문서 정밀 검토 결과 발견된 8건의 이슈에 대한
> 수정/보완 계획. 수정은 해당 설계 문서에 직접 반영한다.

### 이슈 1 — Kalidokit API 버전 불일치 (긴급 — 블로커)

**문제**: `AR_BODY_TRACKING.md`, `REQUIREMENTS_SPECIFICATION.md`에 M2 착수 전 PoC 필수 조건과
실패 시 전환 경로가 구체적으로 명시되지 않아, 팀원이 블로커 심각도를 과소평가할 수 있음

**대처**:
- `AR_BODY_TRACKING.md`에 별도 절 추가: "Kalidokit v2 호환성 — Go/No-Go 게이트"
  - PoC 판정 기준 명시: T-pose 팔/다리 ±10°, ≥20fps, 떨림 <5°
  - Tier A(어댑터) → Tier B(포크) → Tier C(직접 쿼터니언) 3단계 폴백 경로
  - NO-GO 확정 시 일정 버퍼 3일 반영 명시
- `REQUIREMENTS_SPECIFICATION.md` FR-001 전제 조건에 PoC 게이트 주석 추가
- **수정 대상**: `docs/design/AR_BODY_TRACKING.md`, `docs/planning/REQUIREMENTS_SPECIFICATION.md`

### 이슈 2 — Body Measurer → Fit Evaluation 포팅 계약 불명확 (중간)

**문제**: Python `service.py` → TS `BodyMeasurer.ts` 포팅 시 입출력 타입 계약과 자동 검증
방법론이 설계 문서에 없어 포팅 완료 판정 기준이 모호함

**대처**:
- `WEBAR_ARCHITECTURE.md` 10.1 마이그레이션 테이블에 열 2개 추가: "입력 타입", "출력 타입"
- 자동 검증 방법론 추가: `scripts/gt_benchmark.py` 활용 교차 검증 절차 명시
  - 동일 6명 GT 입력 → Python/TS 각각 실행 → MAE 비교 → ±0.01cm 이내 통과
- CI 단계 추가 여부 결정 항목으로 등록
- **수정 대상**: `docs/design/WEBAR_ARCHITECTURE.md`

### 이슈 3 — Depth P2 분류와 현재 구현 상태 간 문서 불일치 (높음)

**문제**: FR-008이 P2(선택)로 기재되어 있으나, `webcam-baseline`에서는 Phase 2C/2D에서
Depth가 이미 구현·검증 완료됨. 기술 불확실이 아닌 일정 우선순위 문제인데 근거가 혼재

**대처**:
- `REQUIREMENTS_SPECIFICATION.md` FR-008 우선순위 주석 수정:
  - 기존: "기술적 복잡도 고려하여 MVP 이후로 연기"
  - 변경: "Python 베이스라인(webcam-baseline)에서 기술 검증 완료(Phase 2C/2D). 웹 TS 포팅은 일정 우선순위 기준 P2로 유지"
- `TECH_STACK_AND_ARCHITECTURE.md` 2.2b 스코프 조정 주석 동일하게 수정
- **수정 대상**: `docs/planning/REQUIREMENTS_SPECIFICATION.md`, `docs/planning/TECH_STACK_AND_ARCHITECTURE.md`

### 이슈 4 — 실루엣 측정 → Three.js depth buffer 연동 경로 누락 (중간)

**문제**: 세그멘테이션 마스크 실루엣 너비를 Three.js 렌더 파이프라인의 depth buffer와
어떻게 연동하는지 설계 문서에 설명이 없음

**대처**:
- `AR_BODY_TRACKING.md`에 절 추가: "실루엣 ↔ 3D 렌더 연동"
  - 실루엣 마스크(2D 픽셀 경계) → depth map 위치 샘플링 → 체표면 너비(cm) 계산 경로
  - Three.js DepthTexture / `gl.readPixels` 활용 방안 명시
  - 실루엣 없을 시 keypoint 폴백 경로 명시 (기존 동작 그대로)
- 기술 위험 3번 상태를 "설계 완료 필요"로 갱신
- **수정 대상**: `docs/design/AR_BODY_TRACKING.md`

### 이슈 5 — Depth 추론 성능 수치 혼재 (낮음)

**문제**: NFR-001-13/14 "< 20ms / < 50ms"는 추론 1회 기준인데, 실측 ~8.9초는 초기
WASM 모델 로딩 기준 — 동일 맥락에서 읽히면 오해 발생

**대처**:
- `REQUIREMENTS_SPECIFICATION.md` NFR-001-13, NFR-001-14에 단서 추가:
  - `(1회 추론, 모델 로드 이후 기준)`
- NFR-001-07 항목 하단에 Depth 모델 초기화 항목 신설:
  - `NFR-001-XX: Depth Anything V2 ONNX 초기화 < 15초 (WASM, 첫 로드 기준)`
- **수정 대상**: `docs/planning/REQUIREMENTS_SPECIFICATION.md`

### 이슈 6 — PersonTracker 재식별 우선순위 충돌 (높음)

**문제**: FR-001-12(재식별)가 P0으로 명시되어 있으나, `TECH_STACK_AND_ARCHITECTURE.md`에서
Stage 3 재식별은 "시간 내 최대"(사실상 P2)로 분류 — 두 문서 간 상충

**대처**:
- 두 문서 모두 P1(중요, 구현 목표)으로 통일:
  - `REQUIREMENTS_SPECIFICATION.md` FR-001-12 우선순위 P0 → P1, 수용 기준에 미구현 폴백 추가
    - "구현 시: 체형 벡터 기반 재식별 / 미구현 시: 소실 후 신규 사용자로 처리"
  - `TECH_STACK_AND_ARCHITECTURE.md` Stage 1(IoU Lock)만 P0, Stage 2/3은 P1/P2로 명시
- **수정 대상**: `docs/planning/REQUIREMENTS_SPECIFICATION.md`, `docs/planning/TECH_STACK_AND_ARCHITECTURE.md`

### 이슈 7 — VRM 바디 프리셋 12종 매핑 알고리즘 공백 (중간)

**문제**: FR-002-05 "키포인트 기반 체형 추정 → 프리셋 선택"이라 쓰여 있지만
12종 프리셋 중 하나를 선택하는 기준 알고리즘이 없음

**대처**:
- `AR_BODY_TRACKING.md`에 절 추가: "바디 프리셋 선택 알고리즘"
  - 입력: 어깨너비 + 키 + 힙 (3개 핵심 치수)
  - 성별: 사용자 직접 입력 (자동 추정 금지 — 프라이버시)
  - 사이즈 선택: 키 1차 분류 → 가슴/허리/힙 최근접 프리셋
  - 스케일 미세조정: 치수 차이만큼 본 스케일 적용 (±10% 범위 내)
- `ASSET_PIPELINE.md`에 프리셋 12종 기준 치수 테이블 추가
- **수정 대상**: `docs/design/AR_BODY_TRACKING.md`, `docs/design/ASSET_PIPELINE.md`

### 이슈 8 — TRELLIS.2 → VRM 의류 리깅 수동/자동 여부 불명확 (긴급 — 블로커)

**문제**: 기술 위험 2번이 HIGH이지만 실패 시 fallback이 없음. TRELLIS.2 출력 메쉬가
VRM 본 구조에 어떻게 바인딩되는지 수동/자동 여부가 불명확

**대처**:
- `ASSET_PIPELINE.md`에 리깅 프로세스 4단계 명확화:
  - Step 1 (TRELLIS.2): 메쉬 자동 생성
  - Step 2 (Blender): 의류 타입별 템플릿 리그에 반자동 바인딩 (수동 검수 포함)
  - Step 3 (서버): `Robust Weight Transfer`로 VRM 본 구조 스킨 웨이트 전송 (자동)
  - Step 4 (검증): 주요 자세 5개 렌더 확인 (T-pose, 만세, 앉기, 팔굽히기, 돌아서기)
- **Fallback 경로** 명시: TRELLIS.2 품질 불충분 시 CLO3D/Marvelous Designer 수동 의류 우선 사용
- 기술 위험 2번 소요 기준 명시: "리깅 1벌 기준 1주, 전체 에셋 N벌 × 소요로 확장"
- **수정 대상**: `docs/design/ASSET_PIPELINE.md`

### 이슈 대처 우선순위 요약

| 이슈 | 긴급도 | 수정 대상 문서 |
|------|--------|----------------|
| 이슈 1 (Kalidokit PoC 경로) | **즉시** | `AR_BODY_TRACKING.md`, `REQUIREMENTS_SPECIFICATION.md` |
| 이슈 8 (리깅 fallback) | **즉시** | `ASSET_PIPELINE.md` |
| 이슈 3 (Depth P2 불일치) | 높음 | `REQUIREMENTS_SPECIFICATION.md`, `TECH_STACK_AND_ARCHITECTURE.md` |
| 이슈 6 (재식별 우선순위 충돌) | 높음 | `REQUIREMENTS_SPECIFICATION.md`, `TECH_STACK_AND_ARCHITECTURE.md` |
| 이슈 7 (프리셋 매핑 공백) | 중간 | `AR_BODY_TRACKING.md`, `ASSET_PIPELINE.md` |
| 이슈 2 (포팅 계약 불명확) | 중간 | `WEBAR_ARCHITECTURE.md` |
| 이슈 4 (실루엣 연동 누락) | 중간 | `AR_BODY_TRACKING.md` |
| 이슈 5 (수치 혼재) | 낮음 | `REQUIREMENTS_SPECIFICATION.md` |

---

## 11. Phase 4 구현 스프린트 상세 계획 (2026-03-09 수립)

> **스프린트명**: AR 2D MVP 완성 + 백엔드 API + GT 보정 통합 스프린트
> **착수 조건**: Step 5~6b 코드 완료 (충족). 브라우저 실행 검증이 최우선.
> **주요 결과물**: 브라우저에서 의류 1벌 실시간 오버레이 + 백엔드 API 연동 + GT MAE ≤ 2.0cm

---

### Step 10: 브라우저 실행 E2E 검증 (Day 1~2)

**목적**: 코드 레벨 완성(96 vitest PASS)된 Step 5+6+6b가 실제 브라우저 환경에서
카메라→트래킹→측정→UI 전 파이프라인이 동작하는지 검증하고 Kalidokit v2 Go/No-Go를 판정한다.

#### 실행 순서

1. `cd frontend && pnpm dev` — localhost:5173 기동
2. 카메라 권한 허용 + 웹캠 피드 표시 확인 (`CameraFeed.tsx`)
3. BodyTracker.init() 성공 확인 (MediaPipe WASM ~5초 로드)
4. 33 랜드마크 오버레이 표시 + FPS 확인 (≥25fps)
5. PersonTracker 실루엣 추출 확인 → MeasurementOverlay 어깨/허리 너비 표시
6. BodyMeasurer 측정값 12수치 + 등급 표시 확인
7. Kalidokit v2 T-pose 검증 (VRM 더미 또는 스켈레톤 시각화)
   - 팔/다리 ±10° 오차 이내
   - 추론 ≥20fps
   - 정지 시 떨림 <5°
8. Go/No-Go 판정 → 결과 문서화

#### 실패 대응 경로

| 증상 | 대응 |
|------|------|
| 랜드마크 미감지 | GPU→CPU 폴백 강제 + `DELEGATE: CPU` 명시 확인 |
| 실루엣 추출 실패 | `outputSegmentationMasks: true` 플래그 + detectForVideo delegate 확인 |
| Kalidokit NO-GO | PoseMapper Tier C 전환 착수 (3일 버퍼), FR-002 홀드 |
| MeasurementOverlay 미표시 | `useMeasurement` 훅 콘솔 오류 확인 + UserInputForm 키/체중 입력 선행 |

---

### Step 11: AR 2D Overlay MVP 완성 (Day 2~5)

**목적**: GarmentWarper TPS 구현이 완료된 상태에서 실제 의류 에셋과 TryOnScene을 통합해
실시간 오버레이를 동작시킨다.

#### 11-1. 의류 에셋 준비

- 의류 정면 사진 → 배경 제거 (`rembg` CLI 또는 remove.bg API)
- 앵커 포인트 JSON 직접 작성 (이미지 에디터에서 좌표 측정):

```json
{
  "id": "shirt_001",
  "refShoulderCm": 44,
  "refTorsoCm": 65,
  "anchors": {
    "leftShoulder":  [0.28, 0.12],
    "rightShoulder": [0.72, 0.12],
    "leftWaist":     [0.32, 0.58],
    "rightWaist":    [0.68, 0.58],
    "leftHem":       [0.30, 0.95],
    "rightHem":      [0.70, 0.95]
  }
}
```

- 저장 위치: `frontend/public/garments/{id}.png` + `{id}.json`
- 최소 1벌(상의)로 MVP 통과

#### 11-2. TryOnScene GarmentWarper 연결

- `TryOnScene.tsx` 위에 `<canvas>` 오버레이 레이어 추가 (R3F Canvas와 동일 좌표계)
- `useBodyTracking` 랜드마크 → 화면 px 좌표 변환 (NDC → canvas px)
- `GarmentWarper.warp(srcAnchors, dstAnchors, garmentImageData)` 매 프레임 호출
- Canvas 2D `ctx.drawImage()` 로 워핑 결과 합성 + 신체 실루엣 마스크 클리핑

#### 11-3. 스케일 매핑

```
의류 가로 스케일 = shoulderWidthCm(측정) / garmentRefShoulderCm(JSON 메타)
의류 세로 스케일 = torsoLengthCm(측정) / garmentRefTorsoCm(JSON 메타)
```

#### 11-4. 사이즈 추천 로직 완성 (SizeSelector.tsx)

| 사이즈 | 어깨너비 | 가슴둘레 | 허리둘레 |
|--------|---------|---------|---------|
| XS | < 37cm | < 84cm | < 68cm |
| S  | < 40cm | < 90cm | < 73cm |
| M  | < 43cm | < 96cm | < 78cm |
| L  | < 46cm | < 102cm | < 84cm |
| XL | ≥ 46cm | ≥ 102cm | ≥ 84cm |

#### 완료 기준

| 항목 | 기준 |
|------|------|
| 실시간 오버레이 | 의류 1벌 ≥30fps 표시 |
| 포즈 추종 | 팔 벌리기/내리기 시 1프레임 이내 반영 |
| 사이즈 추천 | S/M/L 추천 텍스트 자동 표시 |

---

### Step 12: Phase 2E GT 보정 구현 (Day 2~5, 병행)

**목적**: GT 벤치마크 분석에서 발견된 3가지 구조적 문제를 `webcam-baseline` 코드에 보정한다.

#### 12-1. Scale 안정화 (`service.py`, P0)

```python
SCALE_MIN_CM_PER_PX = 0.05   # 하한 추가 (기존 없음)
SCALE_MAX_CM_PER_PX = 0.25   # 상한 강화 (기존 10.0)

ANATOMICAL_RANGES = {
    'shoulder_width': (25, 75),   # 범위 이탈 시 해당 부위 null
    'waist_width':    (20, 65),
    'arm_length':     (30, 80),
    'leg_length':     (50, 120),
    'torso_length':   (25, 70),
    'inseam':         (40, 100),
}
```

#### 12-2. 팔 제외 실루엣 클리핑 (`app.js`, P1)

```javascript
// shoulder 높이: keypoint(11,12).x ± 15px 범위 내 실루엣만 사용
// waist 높이: keypoint(23,24).x ± 30px 범위 내 실루엣만 사용
function extractTorsoSilhouetteWidthAtY(mask, y, landmarks, part) {
  const margin = part === 'shoulder' ? 15 : 30;
  const [lx, rx] = getKeypointXRange(landmarks, part, maskWidth);
  return findSilhouetteBounds(mask, y, lx - margin, rx + margin);
}
```

#### 12-3. 길이 보정 계수 (`service.py`, P2)

```python
WEBCAM_LENGTH_CORRECTION_FACTORS = {
    'arm':    0.85,   # +17.4% 과대 보정
    'leg':    1.20,   # -17.3% 과소 보정
    'torso':  0.78,   # +27.1% 과대 보정
    'inseam': 0.96,   # +3.9%  과대 보정
}
```

#### 12-4. 재벤치마크

- pytest 회귀 (59 → 65+ 예상)
- GT 재벤치마크 6명×5회=30세트
- 목표: 이상치율 <5%, MAE ≤ 2.0cm (핵심), MAE ≤ 3.5cm (둘레)

---

### Step 13: 백엔드 API 완성 (Day 3~7)

스캐폴딩이 이미 완료된 상태에서 로직을 구현한다.

| 세부 | 파일 | 핵심 구현 |
|-----|------|---------|
| 13-1 | `alembic/versions/001_init.py` | User/Garment/GarmentSize/Measurement 테이블 |
| 13-2 | `app/api/v1/auth.py` | bcrypt 해시, JWT 발급/검증/갱신, /me |
| 13-3 | `app/api/v1/garments.py` | CRUD + GarmentSize 사이즈 차트 |
| 13-4 | `app/api/v1/measurements.py` | accuracy_grade 포함 측정 결과 저장/조회 |
| 13-5 | `app/api/v1/fitting.py` | 측정값 vs 사이즈 차트 비교 → 추천 |
| 13-6 | `app/schemas/*.py` | Pydantic v2 요청/응답 스키마 전체 |
| 13-7 | `tests/` | pytest TestClient 통합 테스트 |
| 13-8 | Docker Compose | `docker compose up` 6-service 기동 확인 |

---

### Step 14: Frontend-Backend 통합 (Day 5~8)

| 세부 | 파일 | 내용 |
|-----|------|------|
| 14-1 | `src/api/client.ts` | axios 인스턴스 + JWT Bearer 인터셉터 + 토큰 갱신 |
| 14-2 | `src/api/auth.ts` | 회원가입/로그인/로그아웃 |
| 14-3 | `src/api/garments.ts` | GET /garments, GET /garments/{id} |
| 14-4 | `src/api/measurements.ts` | POST /measurements 측정 저장 |
| 14-5 | `src/api/fitting.ts` | POST /fitting/evaluate |
| 14-6 | `src/hooks/useAuth.ts` | TanStack Query 인증 훅 |
| 14-7 | `src/hooks/useGarment.ts` | 의류 목록/상세 쿼리 훅 |
| 14-8 | `useMeasurement` 확장 | 측정 완료 시 POST /measurements 자동 저장 |
| 14-9 | 카탈로그 페이지 | 의류 목록 API 연동 + 클릭 → 시착 진입 |

---

### Phase 4 의존성 다이어그램

```
Step 10: 브라우저 E2E 검증
  ├─ GO → Step 11 (AR 2D) 착수
  └─ Kalidokit NO-GO → Tier C 3일 대응 후 Step 11 합류

[병행]
Step 11: AR 2D Overlay MVP ────────────────────────────────────────┐
  └─ 의류 에셋 + GarmentWarper 통합 + 스케일 + 사이즈 추천          │
                                                                   │
Step 12: Phase 2E GT 보정 ─────────────────────────────────────────┤
  └─ scale 안정화(P0) → 팔 클리핑(P1) → 길이 보정(P2) → 재벤치마크  │
                                                                   │
Step 13: 백엔드 API ───────────────────────────────────────────────┤
  └─ Alembic + Auth + CRUD + Fitting + Docker                      │
                                                                   ▼
Step 14: Frontend-Backend 통합 ─────────────── AR MVP + API 연동 완성
  └─ API 클라이언트 + React Query + 측정 저장 + 핏 평가 흐름
```

### Phase 4 완료 기준 (DoD)

| 항목 | 기준 |
|------|------|
| Kalidokit Go/No-Go | 판정 완료 + 결과 문서화 |
| AR 2D 오버레이 | 의류 1벌 실시간 ≥30fps + 사이즈 추천 UI |
| Phase 2E 보정 | 이상치율 <5%, MAE ≤ 2.0cm |
| 백엔드 API | 4개 라우터 전체 동작 + Docker 6-service 기동 |
| Frontend-Backend 통합 | 측정 → 저장 → 핏 평가 end-to-end 동작 |
