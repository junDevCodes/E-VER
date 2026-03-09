# 가상 의류 피팅 단계별 작업 계획 (3D 가상화 기술 검토 반영)

## 0. 목적/범위

- 목적: 웹캠/센서 기반 신체 측정 파이프라인을 안정화하고, TRELLIS.2 기반 3D 의류 가상화 + 실시간 AR 합성까지의 전체 파이프라인을 단계별로 구현한다.
- 범위: 기존 SwiftTry(diffusion) 연동을 **AR 가상화(2D→2.5D→3D)** 로 전환하고, TRELLIS.2 3D 의류 생성 + SMPL-X 바디 피팅 + Neural Cloth Simulation을 포함한다.
- 제외: 멀티레이어 4벌 이상 동시 시뮬레이션, 상용 의류 CAD 도구(CLO3D/Browzwear) 연동

## 0-1. 진행 상태 (2026-03-08 최신)

- 완료: Phase 1 Day1~3(웹캠 캡처 + MediaPipe Pose + 품질 게이트)
- 완료: Phase 2 Day4~5(FastAPI 계약 검증 계층)
- 완료: Phase 2A Day6~8(BodyScale 측정 계층 — 센서 트랙 + 웹캠 베타 트랙)
- 완료: P0/P1/P2 코드 리뷰 결함 10건 수정(`captureStep` 미선언 근본 원인 포함)
- 완료: `strict_1pct` → `accuracy_grade` 리팩토링 (premium/standard/estimate 3등급)
- 완료: Depth Anything V2 ONNX 코드 통합 (시뮬레이션 → 실제 추론 파이프라인)
- 완료: 캡처 루프 안정성 개선 (timestamp 가드, stableFrames 점진 감소, foot 임계값 완화)
- 완료: 폐기 문서 아카이브 (`SWIFTTRY_API_SPEC.md`, `planning.md`, `virtual-tryon-planning.md`)
- 완료: `python -m pytest contract_api/tests -q` → **50 passed**, `node --check` 통과
- 완료: 브라우저 실기 — Front/Side 캡처 정상, 게이트 안정, timestamp 에러 해소
- **전환**: diffusion 모델(SwiftTry/FitDiT) → AR 가상화 방식으로 변경 결정
- **전환**: 정확도 목표를 상대 오차(±1%) → 절대 오차(등급별) 기반으로 변경
- 완료: E2E API 호출 검증 (accuracy_grade 정상, 200 OK, depth_meta 필드 확인)
- 완료: Depth Anything 브라우저 실기 (WASM 폴백, 비동기 전환, 기하 보정 계수 적용)
- 완료: 정책 회귀 5항목 통과 (원본 저장 0건, TTL, SCHEMA_MISMATCH, 로그 버전, 회귀 테스트)
- 완료: GT 벤치마크 준비 도구 (`scripts/gt_benchmark.py` — premium/standard/estimate 등급별 임계값 + `--grade` 인자)
- 완료: Depth 세션 프리로드 구현 (카메라 초기화 시 백그라운드 `ensureDepthSession()` 호출)
- 완료: Phase 3 AR 오버레이 사전 조사 (`docs/ar-overlay-research.md` — Three.js/TPS/앵커 매핑 정리)
- 완료: service.py 버그 2건 수정 (side_alignment None 접근, accuracy_grade_met 단일 소스 통합)
- 완료: 문서 통합 (`plans/` 삭제, `docs/` 단일 정규 위치로 병합)
- 완료: GT 벤치마크 6세트 실행 (CONDITIONAL PASS — 길이 OK, 너비/둘레 구조적 개선 필요)
- 완료: 1-step 전환 판정 NO-GO 확정 (정면 depth body thickness 물리적 불가)
- 완료: Phase 2C 체표면 실루엣 기반 측정 (세그멘테이션 마스크 + 실루엣 너비 교체 + 화면 시각화)
- 완료: Phase 2D 수식 검증 + 상수 캘리브레이션 (depth ratio, BMI factor 연속 보간, 59 passed)
- **현재**: GT 재벤치마크 (수정 상수 기반 6세트 — 너비 오차 ≤5%, 둘레 오차 ≤10% 목표)
- **현재**: 감도 파라미터 튜닝 (성공률 ≥80% 목표)
- 다음: AR 2D 오버레이 MVP (Phase 3) — Go Gate 통과 후 착수

## 0-2. 핵심 전환 결정 요약 (2026-03-05)

### A. diffusion → AR 전환

- 기존: SwiftTry diffusion 모델 기반 배치 추론(4 MP4 + test_pairs.txt)
- 변경: AR 가상화 방식으로 실시간 의류 오버레이(단계적: 2D → 2.5D → 3D)
- 폐기 대상: SwiftTry 연동 경계(Phase 3-4 전체), DWPose+SAM2, R1~R4 폴백, rembg 캐시
- 유지 대상: 웹캠 캡처/게이트(Phase 1), BodyScale 측정(Phase 2), 계약 검증 계층

### B. 정확도 목표 절대 오차 전환

| 등급 | 대상 | 핵심 치수(어깨/기장) | 파생 치수(둘레) | 비고 |
|------|------|---------------------|----------------|------|
| **Premium** | 센서형(매장) | ±1.0cm | ±2.0cm | HC-SR04 거리 보정 + 웹캠 |
| **Standard** | 웹캠형(온라인, 키 입력) | ±2.0cm | ±3.5cm | Depth Anything 보조 |
| **Estimate** | 웹캠(키 미입력) | ±5.0cm | ±8.0cm | 참고용, Path B/C |

- 기존 `strict_1pct` 모드는 폐기하고, `accuracy_grade: premium/standard/estimate`로 대체
- 기존 MAE 보조지표(`너비<=2.5cm`, `둘레<=4.0cm`)는 Standard 등급 기준으로 재활용

### C. Depth Anything 도입 전략

- 목적: 정면 1회 촬영으로 둘레 추정 정확도 향상(고정 depth_ratio → 실측 depth)
- 단기 효과: 2-step(정면+측면) → **1-step(정면만)** 전환 가능성
- 모델: Depth Anything V2 Metric Indoor
- 배포: 온라인(브라우저 Small ONNX ~400ms), 매장(RPi4 Base CPU ~1.5s)
- 도입 단계: 메타 로그 수집 → 고정 ratio 대비 비교 → 검증 후 1-step 전환

### D. 센서 스테이션 하드웨어 (RPi4 단독 구성)

| 부품 | 수량 | 역할 |
|------|------|------|
| HC-SR04 초음파 센서 | 1 | 사용자-카메라 거리 확인(빔 ~15°, ±1-2cm), 카메라 높이(~120cm)에 설치 |
| Raspberry Pi 4 | 1 | 센서 GPIO 직결 + 엣지 서버(웹캠+MediaPipe+FastAPI+AR) |
| USB 웹캠 | 1 | 720p/1080p 캡처 |
| (옵션) QMC5883 지자기센서 | 1 | 설치 방향 확인(직접 측정 기여 제한적) |

- HC-SR04 1개로 단순화: 빔 원추 15°(150cm에서 ~39cm) → 부위별 깊이 구분 불가, 둘레는 Depth Anything 담당
- 아키텍처 진행: **A(RPi4 개발/프로토타입) → B(RPi4 매장 단독) → C(RPi4+GPU 서버)**

### E. 3D 의류 가상화 기술 스택 결정 (신규)

기술 검토서(`docs/ar-3d-garment-technical-review.md`) 기반 결정 사항:

- **3D 생성**: TRELLIS.2 (4B params, MIT license) — Meshy AI 대비 O-Voxel open surface 지원으로 의류 도메인 적합
- **바디 모델**: SMPL-X — β(체형) + θ(포즈) 파라미터, BodyScale 측정값 → β 매핑으로 개인화
- **Cloth Simulation**: UNIC(단일 의류, 실시간) → GNN 기반(멀티레이어, 고성능 GPU)
- **렌더링**: Three.js + WebXR(웹) / Unity + AR Foundation(앱, 장기)
- **착용 스타일**: 파라메트릭 템플릿(넣입/빼입/단추/레이어드) — GarmentCode DSL 참조
- **멀티레이어**: 최대 3레이어(상하의+아우터), 사전 베이크 + 런타임 보간 전략

#### 전체 파이프라인 구조

```
[오프라인 에셋 파이프라인]
  의류 이미지 → TRELLIS.2(fine-tuned) → Raw 3D Mesh(.glb+PBR)
    → 파라메트릭 템플릿화(사이즈/착용 스타일)
    → Differentiable Cloth Sim(사전 시뮬레이션 → Blend Shape 베이크)
    → SMPL-X 바디 피팅 + 리깅/스키닝 → 최종 에셋 저장

[실시간 렌더링 파이프라인]
  카메라(30fps) → MediaPipe BlazePose → 2D/3D Keypoints
    → SMPL-X Fitting(실시간 체형+포즈)
    → Neural Cloth Sim(UNIC/GNN) + 멀티레이어 충돌처리
    → GPU 렌더링(Three.js/Unity) + 카메라 프레임 합성 → 최종 출력
```

#### Meshy AI 단독 사용 불가 판정

| 항목 | Meshy AI | TRELLIS.2 |
|------|----------|-----------|
| 의류 형태 3D 생성 | O | O (O-Voxel open surface) |
| PBR 텍스처 | O | O (Base Color, Metallic, Roughness, Alpha) |
| 제직방식 물리 시뮬레이션 | **X** | X (별도 cloth sim 필요, 동일) |
| 정확한 사이즈 스펙 | **X** | △ (SMPL β 매핑으로 보완 가능) |
| 직물 역학적 드레이프 | **X** | X (UNIC/GNN으로 별도 처리) |
| Fine-tune 가능 | X (API 전용) | **O** (MIT, 학습 코드 공개) |
| Open surface 토폴로지 | △ | **O** (O-Voxel 네이티브) |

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

### 1-4. BodyScale 측정 정책 (수정)

- 운영 트랙: **Track W(웹캠 + Depth Anything)** 우선, **Track S(HC-SR04 + 웹캠)** 매장용 병행
- Track W: `scale_cm_per_px = ref_height_cm / pixel_height_px` 기반 + Depth Anything depth 보조
- Track S: HC-SR04 거리 측정으로 고정 거리(150cm) 확인 + 웹캠 측정 보정
- 프레이밍 게이트: `head<=40%`, `foot>=85%`, `body_span>=50%`, `N=15` 안정 (점진 감소 방식)
- 정확도 등급: `premium`(매장 ±1cm) / `standard`(온라인 ±2cm) / `estimate`(키 미입력 ±5cm)
- 실패 코드: `BODY_OUT_OF_FRAME`, `BODY_SCALE_LOW_CONFIDENCE`, `NOT_MEASURABLE`
- 센서 전용 실패 코드: `DISTANCE_SENSOR_UNAVAILABLE`, `DISTANCE_OUT_OF_RANGE`

### 1-5. AR 가상 피팅 인터페이스 (3D 기술 검토 반영)

#### 단계별 접근

| 단계 | 구현 | 기술 | 대상 환경 |
|------|------|------|-----------|
| **Phase A (MVP)** | 2D 오버레이 | 의류 정면 이미지 + TPS/어핀 워핑 + 관절 앵커 | 웹(Three.js) |
| **Phase B (고도화)** | 2.5D | 깊이감/그림자/parallax + 바디 실루엣 마스킹 | 웹(Three.js + WebGL) |
| **Phase C (프리미엄)** | 3D 메쉬 | SMPL-X 바디 + TRELLIS.2 의류 메쉬 + Neural Cloth Sim | 웹(Three.js+WebGPU) / 앱(Unity) |

#### 오프라인 에셋 파이프라인

- 3D 의류 생성: **TRELLIS.2** (의류 데이터셋 fine-tune, GPU 24GB+ 필요)
  - 출력: `.glb` + PBR(Base Color, Metallic, Roughness, Alpha)
  - 생성 속도: H100 기준 512³ ~3초, 1024³ ~17초
  - O-Voxel 표현으로 open surface(의류) 토폴로지 네이티브 지원
- 파라메트릭 템플릿: **GarmentCode** DSL 참조 자체 구현
  - 파라미터: `tuck_state`, `button_openness`, `wrap_target`, `layer_order`, `size_params`
- 사전 시뮬레이션: Differentiable Cloth Simulator → Blend Shape 베이크
- 바디 피팅: **SMPL-X** β 파라미터 ↔ BodyScale 실측 치수 매핑 + 리깅/스키닝

#### 실시간 렌더링 파이프라인

- Pose Estimation: **MediaPipe BlazePose** (33 키포인트, 30fps+, 모바일/웹)
  - 서버 사이드 대안: RTMW (133 whole-body 키포인트)
- 바디 메쉬: BlazePose keypoints → SMPL-X 파라미터 피팅 (실시간)
- Cloth Simulation:
  - 단일 의류: **UNIC** (Neural Deformation Field, Marvelous Designer보다 빠름)
  - 멀티레이어: **GNN 기반** (SAGS-GNN, self-collision 처리, 고성능 GPU 필요)
  - 완화 전략: 대표 포즈 N개 사전 베이크 → 런타임 보간 (연산량 극감)
- 렌더링: **Three.js + WebXR** (웹) / **Unity + AR Foundation** (네이티브 앱, 장기)

#### 착용 스타일 템플릿

| 착용 방식 | 구현 방법 | 난이도 | 우선순위 |
|-----------|-----------|--------|----------|
| 빼입 (untucked) | 기본 드레이프 결과 그대로 | ★★☆☆☆ | P0 (MVP) |
| 넣입 (tuck-in) | waist 기준 clipping plane + 메시 변형 | ★★★☆☆ | P1 |
| 단추 잠그기 | 닫힌 상태 기본 토폴로지 + Morph Target | ★★★☆☆ | P1 |
| 단추 열기 | 좌/우 패널 분리 → Blend Shape 열림 제어 | ★★★★☆ | P2 |
| 허리에 매기 | Bone constraint + waist 래핑 포즈 사전 정의 | ★★★★☆ | P3 |
| 목에 매기 | Neck bone attachment + 중력 시뮬레이션 | ★★★☆☆ | P3 |
| 레이어드 | 멀티레이어 cloth collision (최대 3레이어) | ★★★★★ | P3 |

#### 멀티레이어 충돌 처리 전략

- 단일 의류: Body ↔ 의류 → 충돌면 1쌍
- 2벌(상하의): Body ↔ 상의 ↔ 하의 → 충돌면 3쌍
- 3벌(+아우터): Body ↔ 이너 ↔ 아우터 ↔ 하의 → 충돌면 6쌍
- **실용 제한**: 실시간 서비스에서 최대 3레이어(상하의+아우터)
- **완화 전략**: 사전 베이크(대표 포즈별 Blend Shape) + 런타임 보간

#### BodyScale 측정값 → AR 매핑

- `shoulder_width_cm` → 의류 가로 비율
- `torso_length_cm` → 의류 세로 비율
- `chest_circumference_cm` → SMPL-X β 파라미터 → 의류 드레이핑 형상
- `waist_circumference_cm` → SMPL-X β 파라미터 → 하의/넣입 시뮬레이션

---

## 2. 실행 환경 전략

### 2-1. 노트북 로컬 (기본 트랙)

- 용도: 웹캠 입력, MediaPipe Pose, 품질 게이트, Depth Anything Small PoC, AR 2D 오버레이 개발
- 장점: 실제 사용자 환경과 가장 유사, 디버깅 속도 빠름
- 구성 A(개발 단계): 개발 PC + USB 웹캠 (센서 없이 webcam-beta 트랙)

### 2-2. RPi4 엣지 (매장 트랙)

- 용도: 센서 스테이션 운영, Depth Anything Base 추론, 오프라인 매장 키오스크
- 구성 B: RPi4 + HC-SR04 GPIO 직결 + USB 웹캠 + HDMI 모니터 (단독 동작, 인터넷 불필요)
- 구성 C(장기): RPi4 게이트웨이 + 로컬 GPU 서버 연동

### 2-3. GPU 서버 (3D 에셋 + 실험 트랙)

- 용도: TRELLIS.2 3D 의류 생성(24GB+ GPU 필수), Depth Anything Large 벤치마크, Cloth Sim 학습
- 운영: Colab/RunPod에서 TRELLIS.2 fine-tune 및 에셋 생성 → 결과 .glb 다운로드
- 장기: 구성 C에서 RPi4 → GPU 서버 연동 시 실시간 추론

---

## 3. 단계별 작업 계획

## Phase 1. 로컬 캡처/게이트 고정 (Day 1~3) — 완료

### Day 1: 웹캠 캡처 베이스라인 (완료)

- 웹캠 권한 요청/거부/재시도 UX, 720p 캡처 파이프라인, FPS/드롭률 계측

### Day 2~3: MediaPipe Pose + 품질 게이트 (완료)

- 키포인트 추출, 게이트 조건, 실패 코드별 가이드 UI

---

## Phase 2. 측정/계약 계층 (Day 4~8) — 완료

### Day 4~5: FastAPI 계약 계층 (완료)

- `CaptureQualityResultV1`, `FallbackDecisionV1`, `PreprocessBundleV1` 스키마
- `SCHEMA_MISMATCH` fail-fast, fixture 매트릭스

### Day 6~8: BodyScale 측정 계층 (완료)

- 센서 트랙 + 웹캠 베타 트랙 이중 구현
- 어깨/허리 너비·둘레 + 팔/다리/몸통/인심 길이 측정
- 정면+측면 2-step, 하이브리드 가이드, temporal fusion
- P0/P1/P2 코드 리뷰 결함 10건 수정 완료

---

## Phase 2B. 기반 안정화 + 벤치마크 (현재 스프린트, ~1주)

### 즉시: P0 실기 검증 + 캡처 루프 안정화

작업:

- P0-1(`captureStep` 미선언) 수정의 브라우저 실기 검증
- P0-2(side 단계 `quality-gate-pass` 발화) 실기 검증
- 캡처 루프 `FIRST_FRAME_RECEIVED` 시퀀스 확인

완료 기준:

- 브라우저에서 front→side 전환 정상, 양 단계 모두 측정 완료
- `gate=waiting` 고착 재현 시 `FIRST_FRAME_TIMEOUT` → 자동 복구 동작 확인

### Day 9 (3/5): GT 벤치마크 준비

작업:

- MAE 산출 스크립트 (`scripts/gt_benchmark.py`) — GT vs 시스템 입력 → 부위별 MAE, 최대 오차, 편향 자동 산출
- Depth ONNX 세션 프리로드 — 카메라 초기화 시 백그라운드 로드로 cold start 제거
- Phase 3 AR 오버레이 사전 조사 — Three.js + MediaPipe 랜드마크 → 의류 앵커 매핑 기초 조사

완료 기준:

- `python scripts/gt_benchmark.py --help` 실행 가능, 샘플 데이터로 리포트 출력 확인
- 브라우저 로드 시 depth 세션 백그라운드 프리로드 확인
- AR 오버레이 핵심 기술 요소(워핑, 앵커, 렌더링) 정리 문서 생성

### Day 10 (3/6): GT 벤치마크 실행

작업:

- 줄자 실측 GT 수집: 대상자 × 3회 (키, 어깨 너비, 허리 너비, 상의 기장, 인심)
- 시스템 측정값 수집: 동일 대상자 × 3회
- `scripts/gt_benchmark.py`로 MAE 리포트 자동 생성
- 정확도 등급 달성 여부 판정: Standard(±2cm) 기준

완료 기준:

- 부위별 MAE 리포트 생성, Standard 등급 기준 충족/미달 항목 식별
- 미달 항목에 대한 보정 방향(scale 보정, 랜드마크 매핑 교체 등) 정리

### Day 11: Depth Anything PoC 결과 반영 (기존 Day 10 통합)

작업:

- Depth Anything V2 Metric Indoor Small 모델 브라우저 ONNX 로드
- 측정 시 depth map 1회 추론 → 어깨/허리 차등 depth 추출
- 기존 고정 depth_ratio(0.65/0.75) vs depth 실측값 비교 로그 수집
- 둘레 정확도 개선 여부 판정(GT 대비)

완료 기준:

- 브라우저에서 Depth Small 추론 성공(~400ms 이내)
- 고정 ratio 대비 depth 기반 둘레 MAE 개선 확인 시 → 1-step 전환 착수 판단

### Day 11: 정확도 보정 + 1-step 전환 판단

작업:

- GT 벤치마크 + Depth PoC 결과 기반 알고리즘 보정
  - scale_cm_per_px 보정, 랜드마크-부위 매핑 조정, depth_ratio 실측 대체
- depth 기반 둘레가 고정 ratio 대비 MAE 개선 확인되면:
  - 2-step(정면+측면) → 1-step(정면만) 전환 구현
  - 측면 촬영 UI 제거, depth 기반 깊이 자동 산출
- 정확도 등급 체계를 코드에 반영(`accuracy_grade: premium/standard/estimate`)

완료 기준:

- Standard 등급(±2cm) 핵심 치수에서 달성 확인
- 1-step 전환 시 둘레 정확도가 2-step 대비 동등 이상

---

## Phase 2C. 체표면 실루엣 기반 측정 개선 — 완료

### 배경
GT 벤치마크 결과 keypoint 기반 너비 측정에 구조적 과소추정 발견:
- 어깨: kp 39cm vs GT 47cm (-17%) — 관절 중심(glenohumeral joint) 측정
- 허리: kp 22cm vs GT 47cm (-54%) — 고관절 중심 측정
- 해결: 세그멘테이션 마스크 실루엣 너비로 교체하여 체표면 경계 직접 측정

### 구현 내용
- PoseLandmarker `outputSegmentationMasks: true` (VIDEO + IMAGE)
- `extractSilhouetteWidthAtY()` / `extractAllSilhouetteWidths()` — 어깨/가슴/허리/엉덩이 4개 높이
- Backend: 실루엣 우선 너비 로직, `bmi_circumference_factor_silhouette()` (연속 보간)
- `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS_SILHOUETTE` (shoulder: 0.58, waist: 0.65)
- 하위 호환: 실루엣 None 시 keypoint 폴백
- 실루엣 화면 시각화: OffscreenCanvas 마스크 오버레이 + 측정 밴드 수평선 + 스켈레톤 간소화
- 테스트: 59 passed (50 기존 + 9 신규)

### 1-step 전환 판정: NO-GO
- depth body thickness: shoulder 2.79~17.64cm, waist 2.27~4.83cm (불안정)
- latency: 6370~6588ms (budget 1500ms 초과)
- 2-step(front+side) 유지, depth는 카메라 거리 보조로만 활용

---

## Phase 2D. 수식 검증 + 상수 캘리브레이션 — 완료 (코드), GT 재벤치마크 대기

### 배경
실루엣 로그 분석에서 sil/kp ratio 이상(허리 3.2x) 발견 → 기존 상수/수식 전면 검증 실시.
RoyMech British anthropometric 50th percentile, 인체측정학 논문 기반 교차 검증.

### 수정 내용
| 항목 | 기존 | 수정 | 근거 |
|------|------|------|------|
| keypoint depth ratio (shoulder) | 0.65 | **0.60** | RoyMech biacromial ~0.60 |
| keypoint depth ratio (waist) | 0.75 | **0.71** | RoyMech abdominal ~0.71 |
| silhouette depth ratio (shoulder) | 0.55 | **0.58** | 체표면 > 골격, 보수적 |
| silhouette depth ratio (waist) | 0.40 | **0.65** | **치명적 수정** (GT ~0.71) |
| DEFAULT_BMI_CIRCUMFERENCE_FACTOR | 0.80 | **0.88** | BMI 22 정상 기준 |
| BMI factor 함수 | 4-step | **연속 선형 보간** | 불연속 점프 제거 |

### 확인 완료 항목
- Ramanujan 2nd approximation: 수식 정확 (O(λ¹⁰) 오차)
- Pinhole camera model: 수학적 정확
- 59 pytest passed

### 다음 단계
- GT 재벤치마크 (수정 상수 기반 6세트, 실기 필요)
- 성공 기준: 너비 오차 ≤5%, 둘레 오차 ≤10%

---

## Phase 3. AR 2D 오버레이 MVP + 에셋 기반 구축 (~2-3주)

### Day 12~14: AR 2D 렌더링 엔진 구축

작업:

- Three.js + WebGL 오버레이 렌더링 엔진 구현
- MediaPipe 33 키포인트 → 의류 앵커포인트 매핑 테이블 설계
- TPS(Thin Plate Spline) 또는 어핀 워핑 알고리즘 구현
- 의류 이미지 스케일링: BodyScale 측정값 → 의류 비율 매핑
  - `shoulder_width_cm` → 의류 가로 비율
  - `torso_length_cm` → 의류 세로 비율

완료 기준:

- 정면 고정 자세에서 의류 이미지가 신체에 자연스럽게 오버레이
- 측정값 변경 시(다른 사이즈) 의류 스케일 자동 조정
- 렌더링 30fps 이상 유지

### Day 15~17: 의류 에셋 파이프라인 + 사이즈 추천

작업:

- 의류 에셋 준비 방식 확정 (검토 중: 상품 사진 자동 처리 vs 마네킹 규격 촬영)
- 측정값 → 사이즈 추천 로직(S/M/L 매핑 테이블)
- TRELLIS.2 3D 의류 생성 PoC 착수 (GPU 서버)
  - 의류 이미지 → TRELLIS.2 → Raw .glb 출력 품질 확인
  - PBR 텍스처(Base Color, Metallic, Roughness) 생성 품질 확인
  - O-Voxel open surface 토폴로지 의류 적합성 검증
- AR 렌더링과 사이즈 추천 UI 통합

완료 기준:

- 의류 1벌 이상 AR 2D 오버레이 + 사이즈 추천 end-to-end 동작
- TRELLIS.2 PoC: 의류 이미지 3건 이상 → 3D 메쉬 생성 성공 및 품질 평가 완료

### Day 18~20: 센서 스테이션 프로토타입 (RPi4 구성 A)

작업:

- RPi4 GPIO: HC-SR04 1채널 10Hz 거리 측정 (gpiozero + pigpio)
- sensor_server.py: HTTP `/sensor/distance` 엔드포인트 (이미 구현 완료)
- 고정 거리(150cm) 마킹 기반 측정 프로토콜 설계
- HC-SR04 거리 vs 실측 거리 벤치마크 (hcsr04_benchmark.py)

완료 기준:

- RPi4 GPIO 센서 폴링 안정(10Hz, 패킷 손실 <1%)
- 고정 위치에서 거리 측정 오차 ±2cm 이내

---

## Phase 4. AR 2.5D 고도화 + SMPL-X 통합 (~3-4주)

### Day 21~24: AR 2.5D 깊이감 + 그림자

작업:

- Three.js 기반 깊이감/그림자 효과 추가
  - Parallax 효과: Depth Anything depth map 활용
  - Ambient Occlusion 기반 자연광 그림자
- 바디 실루엣 기반 의류 마스킹 개선 (MediaPipe segmentation)
- 자세 변화 시 부드러운 의류 추종 (pose-dependent 워핑)

완료 기준:

- 2D 대비 시각적 깊이감/현실감 체감 가능
- 자세 변화(팔 벌리기, 회전) 시 의류 자연스러운 추종

### Day 25~28: SMPL-X 바디 모델 통합

작업:

- SMPL-X 모델 로드 및 파라미터 체계 구현
  - β(체형 10~300차원) + θ(포즈 관절 회전)
- BodyScale 측정값 → SMPL-X β 파라미터 매핑 regression
  - 입력: `shoulder_width_cm`, `chest_circumference_cm`, `waist_circumference_cm`, `hip_circumference_cm`, `height_cm`
  - 출력: β 파라미터 벡터 → 개인화된 3D 바디 메쉬
- MediaPipe BlazePose 키포인트 → SMPL-X θ(포즈) 실시간 피팅
  - GHUM 리프터(MLP-Mixer) 참조, 75 키포인트 → SMPL 통계 바디 매핑
- Three.js에서 SMPL-X 바디 메쉬 렌더링 검증

완료 기준:

- BodyScale 측정값으로 개인화된 SMPL-X 바디 메쉬 생성
- 실시간 포즈 추적 시 SMPL-X 바디가 자연스럽게 움직임
- 바디 메쉬 위에 의류 오버레이 위치 정합 확인

### Day 29~31: TRELLIS.2 Fine-tuning + 의류 3D 에셋 파이프라인

작업:

- TRELLIS.2 의류 데이터셋 준비 및 fine-tuning (GPU 서버)
  - 학습 데이터: 의류 3D 모델 → O-Voxel 변환 → compact latent
  - 설정: `shape_vae_next_dc_f16c32_fp16_ft_512.json` 참조
  - 목표: 봉제선/디테일 품질 향상
- 생성된 .glb 메쉬 후처리 자동화 파이프라인
  - PBR 텍스처 최적화
  - 메쉬 토폴로지 정리 (non-manifold 제거, 면수 최적화)
- 파라메트릭 사이즈 시스템 프로토타입
  - SMPL-X β 매핑 기반 의류 메쉬 리사이즈

완료 기준:

- Fine-tuned TRELLIS.2로 의류 5종 이상 3D 생성 품질 확인
- .glb → Three.js 로드 → PBR 렌더링 정상 동작
- 사이즈 파라미터 변경 시 의류 메쉬 비례 변형 확인

### 센서 스테이션 구성 B (RPi4 매장 단독, 병행)

작업:

- RPi4에 FastAPI + MediaPipe + Depth Anything Base 이관
- HC-SR04 GPIO 직결 + sensor_server.py 매장 운영화
- USB 웹캠 1080p + HDMI 키오스크 모니터 구성
- 매장 측정 프로토콜 운영화(바닥 마킹, 안내 UI)

완료 기준:

- RPi4 단독으로 측정 + AR 오버레이 동작(인터넷 불필요)
- Premium 등급(±1cm) 핵심 치수 달성 확인

---

## Phase 5. 3D 의류 드레이핑 + 멀티레이어 (~4-6주)

### Neural Cloth Simulation 통합

작업:

- UNIC(Neural Deformation Field) 단일 의류 실시간 드레이핑 구현
  - SMPL-X 바디 위에 의류 메쉬 드레이핑
  - 의류 정점 = SMPL 정점 + displacement offset
  - pose-dependent 변형: CAPE/SCULPT 모델 참조
- 런타임 성능 최적화
  - WebGPU 가속 또는 서버 사이드 추론 + WebSocket 스트리밍

완료 기준:

- 단일 의류 실시간 드레이핑 30fps (WebGPU) 또는 15fps (WASM 폴백)
- 포즈 변화 시 의류 형상이 물리적으로 자연스러운 변형

### 착용 스타일 템플릿 구현

작업:

- P0: 빼입(untucked) — 기본 드레이프 상태
- P1: 넣입(tuck-in) — waist clipping plane + 메시 변형
- P1: 단추 잠그기 — 닫힌 토폴로지 기본 + Morph Target
- P2: 단추 열기 — 좌/우 패널 분리 → Blend Shape 제어
- 파라미터 인터페이스: `tuck_state`, `button_openness`, `wrap_target`

완료 기준:

- 넣입/빼입 2종 스타일 전환 실시간 동작
- 단추 열기/잠그기 연속 애니메이션

### 멀티레이어 충돌 처리

작업:

- GNN 기반 멀티레이어 cloth simulation 도입 (고성능 GPU)
  - 상하의 조합(2레이어): Body ↔ 상의 ↔ 하의
  - 아우터 추가(3레이어): Body ↔ 이너 ↔ 아우터 ↔ 하의
- 사전 베이크 하이브리드 전략
  - 대표 포즈 N개(서기/걷기/앉기 등) 오프라인 시뮬레이션
  - Blend Shape로 저장 → 런타임 보간
- 메시 간 관통(penetration) 방지 + 간격 유지

완료 기준:

- 상하의 2레이어 실시간 충돌 없이 동작
- 3레이어(+아우터) 사전 베이크 기반 동작 확인

### 센서 스테이션 구성 C (GPU 서버 연동, 장기)

작업:

- RPi4 → WiFi/Ethernet → 로컬 GPU 서버
- Depth Anything Large 실시간 추론
- TRELLIS.2 on-demand 의류 생성 API
- SMPL-X + Neural Cloth Sim 서버 사이드 추론

완료 기준:

- RPi4 → GPU 서버 파이프라인 end-to-end 동작
- 3D 의류 드레이핑 실시간 렌더링(서버 추론 + 클라이언트 렌더링)

---

## 4. 환경별 병행 계획

### Track A. 브라우저 실험 (온라인)

- Depth Anything Small ONNX 브라우저 PoC
- AR 2D/2.5D 오버레이 개발/테스트 (Three.js + WebGL/WebGPU)
- GT 벤치마크 실측 수집
- SMPL-X 웹 렌더링 검증

### Track B. 센서 스테이션 (매장)

- 구성 A → B → C 단계적 확장
- HC-SR04 + 웹캠 조합 측정 정확도 벤치마크
- 매장 키오스크 UI/UX

### Track C. GPU 서버 (3D 에셋 생성)

- TRELLIS.2 fine-tuning 및 의류 3D 생성
- Depth Anything 모델 크기별 정확도/지연 비교
- Neural Cloth Simulation 학습/벤치마크
- 멀티레이어 사전 베이크 시뮬레이션

---

## 5. 테스트/수용 기준

### 측정 파이프라인

- 게이트 판정 테스트: 정상/저조도/블러/흔들림 케이스 검증
- BodyScale 정렬 테스트: 머리/발 가이드 pass/reject 검증
- GT 벤치마크 테스트: 5명×3회 줄자 실측 대비 MAE 산출
- Depth Anything 테스트: 고정 ratio vs depth 실측 둘레 비교
- 계약 테스트: 스키마 오류 시 `SCHEMA_MISMATCH` 즉시 반환
- 개인정보 테스트: 원본 프레임 영구 저장 0건

### 센서 스테이션

- 센서 통신 테스트: RPi4 GPIO HC-SR04 폴링 안정성(10Hz, 패킷 손실 <1%)

### AR 렌더링

- AR 2D 오버레이 테스트: 의류 앵커-관절 정합, 스케일 자동 조정
- AR 2.5D 테스트: 깊이감/그림자 시각적 품질, 자세 추종 부드러움
- SMPL-X 피팅 테스트: BodyScale → β 매핑 정확도, 실시간 포즈 추적 지연

### 3D 의류 파이프라인

- TRELLIS.2 생성 테스트: 의류 이미지 → .glb 출력 품질 평가 (형태/텍스처/토폴로지)
- 사이즈 파라미터 테스트: SMPL-X β 변경 시 의류 메쉬 비례 변형 정확도
- Cloth Sim 테스트: 단일 의류 드레이핑 물리적 자연스러움
- 멀티레이어 테스트: 2-3레이어 관통(penetration) 발생 빈도
- 착용 스타일 테스트: 넣입/빼입/단추 상태 전환 정상 동작

### 수치 목표

| 항목 | 목표 | 비고 |
|------|------|------|
| false trigger | < 5% | 품질 게이트 |
| missed trigger | < 8% | 품질 게이트 |
| Standard 핵심 치수 MAE | ≤ 2.0cm | 웹캠+키입력 |
| Standard 둘레 MAE | ≤ 3.5cm | 웹캠+키입력 |
| Premium 핵심 치수 MAE | ≤ 1.0cm | 매장 센서 |
| Premium 둘레 MAE | ≤ 2.0cm | 매장 센서 |
| Depth Anything 브라우저 추론 | ≤ 500ms | Small 모델 |
| HC-SR04 반복편차 | ≤ 20mm | 고정 거리 |
| AR 2D 오버레이 렌더링 | ≥ 30fps | Three.js |
| SMPL-X 포즈 피팅 지연 | ≤ 50ms | 실시간 추적 |
| TRELLIS.2 의류 생성 | ≤ 60s (1024³) | H100 기준 |
| 단일 의류 Cloth Sim | ≥ 30fps | UNIC/WebGPU |
| 멀티레이어 Cloth Sim | ≥ 15fps | GNN/GPU 서버 |
| 의류 에셋 캐시 히트율 | ≥ 95% | .glb 프리로드 |
| 실루엣 너비 MAE | ≤ 3.0cm | 세그멘테이션 기반 |
| 실루엣 둘레 MAE | ≤ 5.0cm | 세그멘테이션 기반 |

---

## 6. 최종 산출물 체크리스트

### 완료

- [x] 계약 v1 검증 API 문서/테스트 결과
- [x] BodyScale 측정 정책/계약 문서 및 테스트 결과
- [x] P0/P1/P2 코드 결함 수정 및 회귀 테스트(50 passed)

### Phase 2B (현재 스프린트)

- [x] **P0 브라우저 실기 검증 완료**
- [x] **Depth Anything Small 브라우저 PoC 결과** (WASM ~8.9초, 비동기 전환, 기하 보정 계수 적용)
- [x] 정책 회귀 5항목 통과 (원본 저장 0건, TTL, SCHEMA_MISMATCH, 로그 버전, 회귀 테스트)
- [x] **GT 벤치마크 리포트(6세트, CONDITIONAL PASS)** (`docs/ljy_gt.md`)
- [x] 정확도 등급 달성 리포트 — 길이 OK, 너비/둘레 구조적 개선 필요
- [x] 1-step 전환 판정 결과 — **NO-GO** (정면 depth 물리적 한계)

### Phase 2C (체표면 실루엣)

- [x] 세그멘테이션 마스크 통합 + 실루엣 너비 추출
- [x] 실루엣 기반 너비/둘레 측정 교체 (프론트+백엔드)
- [x] BMI 보정 계수 재캘리브레이션
- [x] 실루엣 화면 시각화 (OffscreenCanvas + 측정 밴드 + 스켈레톤 간소화)
- [x] pytest 59 passed (50 기존 + 9 신규)

### Phase 2D (수식 검증 + 상수 캘리브레이션)

- [x] Ramanujan 근사식 검증 (정확 확인)
- [x] depth ratio 교정 (RoyMech anthropometric 기반)
- [x] BMI factor → 연속 선형 보간 `_lerp_bmi_factor()` 전환
- [x] DEFAULT_BMI_CIRCUMFERENCE_FACTOR 0.80→0.88
- [x] 테스트 기대값 업데이트 + 59 passed 확인
- [ ] GT 재벤치마크 (수정 상수 기반 6세트)

### Phase 3 (AR 2D MVP + 에셋 기반)

- [ ] AR 2D 오버레이 MVP 데모(의류 1벌 이상)
- [ ] 의류 에셋 파이프라인 정의
- [ ] 사이즈 추천 로직 + UI
- [ ] TRELLIS.2 PoC 결과(의류 3건 이상 .glb 생성 품질 평가)
- [ ] RPi4 GPIO 센서 폴링 검증 로그
- [ ] 센서 스테이션 구성 A(RPi4) 벤치마크

### Phase 4 (AR 2.5D + SMPL-X)

- [ ] AR 2.5D 깊이감/그림자 데모
- [ ] SMPL-X β 파라미터 ↔ BodyScale 매핑 검증 리포트
- [ ] TRELLIS.2 fine-tuned 모델 의류 5종 생성 품질 평가
- [ ] 파라메트릭 사이즈 시스템 프로토타입
- [ ] 센서 스테이션 구성 B(RPi4) 동작 확인
- [ ] 매장 Premium 등급(±1cm) 달성 리포트

### Phase 5 (3D 드레이핑 + 멀티레이어)

- [ ] UNIC 단일 의류 실시간 드레이핑 데모
- [ ] 착용 스타일 템플릿 2종 이상(넣입/빼입) 동작
- [ ] 멀티레이어 2레이어 충돌 없는 드레이핑 데모
- [ ] 센서 스테이션 구성 C(GPU 서버 연동) 동작 확인

---

## 7. 폐기 항목 (SwiftTry 전환 이전)

아래 항목은 diffusion → AR 전환으로 더 이상 유효하지 않다.

- `SWIFTTRY_API_SPEC.md` — 참조 보관만, 신규 작업 불가
- 추론 경계 산출물(4 MP4 + `test_pairs.txt`) — 폐기
- DWPose + SAM2 아티팩트 — 폐기
- `REPAINT_BINARIZE`, `MASK_RESIZE_NEAREST` 패치 — 폐기
- `tryon_video()` 연동 — 폐기
- R1~R4 폴백 규칙(SCHP/rembg 기반) — AR에서 재정의 필요
- rembg 의류 캐시(Day9-10 기존 계획) — AR 의류 에셋으로 대체
- `strict_1pct` 정확도 모드 — `accuracy_grade` 등급 체계로 대체
- ToF 거리센서 전용 설계 — HC-SR04 기반으로 재설계
- Meshy AI 단독 사용 — TRELLIS.2 기반으로 재설계 (단독 사용 불가 판정)

---

## 8. 핵심 기술 스택 요약

| 역할 | 선정 기술 | 대안 | 선정 사유 |
|------|-----------|------|-----------|
| 3D 의류 생성 | **TRELLIS.2** (fine-tuned) | Meshy AI, Rodin Gen-2 | O-Voxel open surface, MIT, fine-tune 가능 |
| 파라메트릭 템플릿 | **GarmentCode** 참조 자체 DSL | SMPLicit, GarmentX | 봉제 패턴 프로그래밍, 리타겟팅 지원 |
| 바디 모델 | **SMPL-X** | GHUM (Google) | β/θ 파라미터, BodyScale 매핑 용이 |
| Pose Estimation | **MediaPipe BlazePose** (웹/모바일) | RTMW (서버), DensePose | 33 키포인트, 30fps+, 브라우저 네이티브 |
| Cloth Simulation | **UNIC** (단일) / **GNN** (멀티레이어) | Gaussian Garments, PBD | UNIC 실시간, GNN self-collision 처리 |
| 렌더링/합성 | **Three.js + WebXR** (웹) | Unity+AR Foundation (앱) | 웹 우선 전략, WebGPU 지원 |
| 사이즈 추정 | **BodyScale → SMPL-X β** | SMPLify-X (사진→체형) | 기존 측정 파이프라인 재활용 |
| 깊이 추정 | **Depth Anything V2 Metric Indoor** | MiDaS, ZoeDepth | Metric depth, 브라우저 ONNX 지원 |

---

## 9. 핵심 리스크 관리

### Risk 1: TRELLIS.2 의류 생성 품질

- **문제**: 범용 3D 모델이라 봉제선, 디테일 부족 가능
- **영향**: 의류 현실감 저하 → 사용자 신뢰도 감소
- **완화**: 의류 3D 데이터셋 fine-tune + 후처리 자동화 파이프라인
- **지표**: fine-tune 전후 시각적 품질 비교 (봉제선/텍스처/실루엣)

### Risk 2: 착용 스타일 템플릿 조합 폭발

- **문제**: 모든 의류 × 모든 착용방식 수동 정의 시 조합 폭발
- **영향**: 에셋 준비 시간 기하급수 증가
- **완화**: GarmentCode DSL 기반 규칙 자동 생성, 파라미터 인터페이스 표준화
- **지표**: 신규 의류 1벌 에셋 준비 시간 < 30분 (자동화 포함)

### Risk 3: 멀티레이어 실시간 충돌 처리

- **문제**: 2벌 이상 의류 간 물리 시뮬레이션 실시간 매우 어려움
- **영향**: 레이어드 스타일 지원 불가 또는 성능 저하
- **완화**: 사전 베이크(대표 포즈별 Blend Shape) + 런타임 보간, 최대 3레이어 제한
- **지표**: 3레이어 렌더링 15fps 이상

### Risk 4: 실시간 파이프라인 성능

- **문제**: Pose estimation + SMPL fitting + cloth sim + rendering 매 프레임 처리
- **영향**: 프레임 드롭, 사용자 체감 지연
- **완화**: BlazePose 경량 모델, UNIC Neural 방식, WebGPU 가속, 서버 사이드 분리
- **지표**: 전체 파이프라인 end-to-end ≤ 33ms (30fps 유지)

### Risk 5: GPU 서버 의존성

- **문제**: TRELLIS.2(24GB+), fine-tuning, 멀티레이어 sim 모두 GPU 필수
- **영향**: 개발/운영 비용 증가, 오프라인 매장 배포 제약
- **완화**: 에셋 사전 생성(오프라인) + 경량 런타임(온라인 분리), 구성 A→B→C 점진적 확장
- **지표**: 온라인 모드 GPU 불필요(사전 생성 에셋 사용), 매장 모드 구성 C에서 GPU 공유
