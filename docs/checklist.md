# 현재 작업 체크리스트 (2026-03-05, 검증+리팩토링 스프린트)

대상 작업: 검증 + accuracy_grade 리팩토링 + Depth Anything 통합 스프린트

## 0) P0 실기 검증 (최우선 블로커)

- [x] P0-1 `captureStep` 미선언 코드 수정 완료
- [x] P0-2 front→side `runtime.gatePassedAt = null` 리셋 수정 완료
- [x] P0-3 `foot_y_ratio > 1` clamp 수정 (`buildAlignmentPayloadFromSnapshot` + photo 경로)
- [x] `node --check webcam-baseline/app.js` 통과
- [x] `python -m pytest contract_api/tests -q` → `50 passed`
- [x] **브라우저 실기: end-to-end 측정 성공** (로그 `body_measure_log.json` 확인 — status=pass)
- [x] **브라우저 실기: front 단계 정상 측정 확인** (게이트 15/15 안정, foot/head/span 모두 통과)
- [x] **브라우저 실기: front→side 전환 + side `quality-gate-pass` 발화 확인**
- [x] 캡처 루프 `FIRST_FRAME_RECEIVED` 이벤트 시퀀스 확인 (`firstFrameReceived: true`)
- [ ] `FIRST_FRAME_TIMEOUT` 발생 시 자동 복구 동작 확인 (카메라 차단 시나리오 — 선택적)

### 0-1) 캡처 루프 안정성 개선 (2026-03-05 추가 수정)

- [x] MediaPipe timestamp mismatch 에러 수정 (가드 +0.001ms → +1ms)
- [x] 포즈 복구 시 `lastDetectTimestampMs = 0` 리셋 추가
- [x] `stableFrames` 하드 리셋(=0) → 점진적 감소(-3) 변경
- [x] `BOTTOM_BAND_RATIO` 0.08 → 0.15 완화 (foot 인식 안정화)
- [x] 수정 후 브라우저 실기: timestamp 에러 0건, stable 15/15 안정 유지 확인

### 0-2) E2E API 호출 검증 — **완료 (2026-03-05)**

- [x] **FastAPI 서버 기동**: `python -m uvicorn contract_api.main:app --reload --port 8000`
- [x] **Front+Side 캡처 → API 호출 → 응답 수신**: status=pass, code=OK
- [x] **요청 payload**: `policy.accuracy_grade: "standard"` 확인
- [x] **응답 body**: `accuracy_grade_met` 필드 존재 (webcam_meta + estimate), `per_sample_each_metric_pass` 없음 확인
- [x] **측정 결과 UI 표시**: PASS + confidence 0.99 + 수치 정상 표시

## 1) accuracy_grade 리팩토링 (코드 변경) — **완료 (2026-03-05)**

### 1-1. contracts.py 스키마 변경

- [x] `WEBCAM_ACCURACY_GRADE_PREMIUM/STANDARD/ESTIMATE` 상수 추가 (기존 상수 deprecated alias 유지)
- [x] `WebcamBodyScalePolicyInputV1.accuracy_mode` → `accuracy_grade`, 패턴 `r"^(premium|standard|estimate)$"`
- [x] `WebcamBodyScaleMetaV1.accuracy_mode` → `accuracy_grade` 필드명 변경
- [x] `WebcamBodyScaleMetaV1.strict_1pct_gate_passed` → `accuracy_grade_met: bool`
- [x] `WebcamBodyScaleMetaV1.target_relative_error_pct` → 삭제
- [x] `WebcamBodyScaleEstimateV1.per_sample_each_metric_pass` → `accuracy_grade_met: bool`
- [x] `WebcamBodyScaleEstimateV1.target_relative_error_pct` → 삭제
- [x] `WebcamBodyScaleMeasurementV1` validator → `accuracy_grade_met` 기반으로 갱신
- [x] `RuleHit` enum에 캡처 품질 규칙 혼동 방지 docstring 추가

### 1-2. service.py 로직 변경

- [x] 임포트 및 상수 교체 (`WEBCAM_ACCURACY_GRADE_*`)
- [x] `_resolve_webcam_policy()` → `accuracy_grade` 반환
- [x] 등급별 `confidence_threshold` 매핑 (premium=0.90, standard=0.70, estimate=0.55)
- [x] `grade_gate_passed` 등급별 판정 로직 구현
- [x] `NOT_MEASURABLE` reject → `premium && !grade_gate_passed`
- [x] 출력 구성 → `accuracy_grade`, `accuracy_grade_met` 반영

### 1-3. app.js 프론트엔드 변경

- [x] `ACCURACY_MODE: "strict_1pct"` → `ACCURACY_GRADE: "standard"`
- [x] `TARGET_RELATIVE_ERROR_PCT` 제거
- [x] `STRICT_*` 임계값 → `GRADE_THRESHOLDS` 등급별 테이블 구조화
- [x] 게이트 판정 → `grade` + `gradeThresholds` 기반 분기
- [x] API 페이로드 → `policy.accuracy_grade`
- [x] 이벤트 로깅 → `accuracyGrade` 필드 반영

### 1-4. 테스트 갱신

- [x] `_make_pass_payload()` → `accuracy_grade` 파라미터로 전환
- [x] 어서션 → `accuracy_grade_met`
- [x] 등급별 시나리오 테스트 추가 (premium pass/fail, standard pass, estimate gate)
- [x] `python -m pytest contract_api/tests -q` → **49 passed**
- [x] `node --check webcam-baseline/app.js` → 통과
- [x] `strict_1pct` 활성 코드 참조 → **0건** (deprecated alias 1건만 잔존)
- [x] `per_sample_each_metric_pass` 코드베이스 → **0건**

## 2) Depth Anything 실제 통합 — **코드 통합 완료 (2026-03-05)**

- [x] Depth Anything V2 Metric Indoor Small ONNX 모델 파일 확보 (99.1MB, `export_depth_onnx.py --method torch` 성공)
- [x] ONNX Runtime Web 로드 구현 (`ensureOrtLoaded()` + `ensureDepthSession()`)
- [x] `runDepthBenchmarkForCurrentFrame()` → 실제 ONNX 추론으로 교체
- [x] 어깨/허리 키포인트 좌표에서 차등 depth 추출 로직 구현 (`extractBodyDepthFromMap()`)
- [x] `depth_meta`에 `shoulder_depth_cm`, `waist_depth_cm` 필드 추가 → API 전송
- [x] service.py: `depth_meta` 제공 시 side-alignment 대신 depth-model 값 우선 사용
- [x] 고정 depth_ratio(0.65/0.75) vs depth 실측값 비교 로그 수집 (`console.info`)
- [x] `python -m pytest contract_api/tests -q` → **50 passed**
- [x] `node --check webcam-baseline/app.js` → 통과
- [x] **실기: ONNX 모델 파일 배치 후 브라우저 추론 동작 확인** — WASM 폴백 정상, waist 10.47cm 합리적 결과
- [x] ~~**실기: 추론 시간 측정 ≤ 500ms 확인**~~ — WASM 8.9초 (WebGL int64 미지원). **비동기 전환 완료 + 실기 검증 완료** (측정 즉시 반환, depth 8.7초 후 백그라운드 완료 확인)
- [x] 결과 분석: WebGL 불가(int64), WASM ~8~9초, 보정 계수 적용(shoulder×3.0, waist×7.0), depth를 non-blocking 보조 신호로 활용 방향 확정
- [x] `extractBodyDepthFromMap()` 11점 수평 프로파일 + 기하 보정 계수 리팩토링 완료
- [x] `ensureDepthSession()` WebGL→WASM 명시적 폴백 구현 완료

## 3) GT 벤치마크 (정확도 기준선 확보) — **예정: 2026-03-06**

- [x] 줄자 측정 항목 확정: 키, 어깨 너비, 허리 너비, 상의 기장, 인심
- [ ] 측정 대상자 확보 (최소 1명, 목표 5명)
- [ ] 줄자 실측 GT 수집: 대상자 × 3회
- [ ] 시스템 측정값 수집: 동일 대상자 × 3회 (리팩토링 완료 코드 기준)
- [ ] 부위별 MAE, 최대 오차, 편향(bias) 산출
- [ ] Standard 등급 판정: 핵심 치수 MAE ≤ 2.0cm, 둘레 MAE ≤ 3.5cm
- [ ] Depth 실측 vs 고정 ratio 둘레 MAE 비교 포함
- [ ] 미달 항목 보정 방향 정리
- [ ] GT 벤치마크 리포트 생성 및 아카이브

## 4) 1-step 전환 판단

- [ ] Depth 기반 둘레 MAE가 고정 ratio 대비 개선 확인 여부
- [ ] 개선 확인 시: 2-step → 1-step 전환 구현
  - [ ] `captureStep` "side" 상태 제거 (app.js L2771, 3340-3390, 4429-4451)
  - [ ] `updateCaptureStepUI()` → "STEP 1/1" 표시로 변경
  - [ ] `isSideStep` 분기 및 side 관련 임계값 제거
  - [ ] API 페이로드 `alignment_side` 처리 (optional 또는 빈 객체)
  - [ ] service.py `alignment_side` nullable 처리 + 1-step 호환 로직
- [ ] 미개선 시: 2-step 유지, depth를 둘레 보조 데이터로만 활용
- [ ] 전환 판정 결과 문서화 (Go/No-Go + 근거)

## 5) 정책 회귀 확인

- [x] 원본 프레임 영구 저장 0건 확인 — 파일 I/O 없음, sessionStorage만 사용
- [x] 사용자 유래 산출물 TTL `24h` 정책 유지 확인 — 계약 계층에 영구 저장 로직 없음
- [x] `SCHEMA_MISMATCH` fail-fast 유지 확인 — `errors.py` + ValidationError 핸들러 정상
- [x] 로그 스키마 버전(`capture-runtime-v5`, `eventSchemaVersion=v4`) 회귀 없음
- [x] 리팩토링 후 전체 회귀 (`pytest` 50 passed + `node --check`) 통과

## 6) 폐기 문서 정리

- [x] `SWIFTTRY_API_SPEC.md` → `docs/archive/deprecated-2026-03-05/` 이동
- [x] `planning.md` → 동일 아카이브 이동
- [x] `virtual-tryon-planning.md` → 동일 아카이브 이동
- [x] contracts.py R1-R4 규칙에 혼동 방지 docstring 추가

## 7) GT 벤치마크 준비 (2026-03-05 저녁)

### 7-1. MAE 산출 스크립트 준비

- [ ] `scripts/gt_benchmark.py` 생성
- [ ] 입력: GT(줄자) + 시스템 측정값 JSON/CSV
- [ ] 출력: 부위별 MAE, 최대 오차, 편향(bias), Standard 등급 판정
- [ ] 샘플 데이터로 동작 확인
- [ ] `python scripts/gt_benchmark.py --help` 실행 가능

### 7-2. Depth 세션 프리로드

- [ ] 카메라 초기화 시 `ensureDepthSession()` 백그라운드 호출
- [ ] 첫 depth 추론 시 cold start 제거 확인 (세션 로드 ~3초 분리)
- [ ] `node --check webcam-baseline/app.js` 통과

### 7-3. Phase 3 AR 오버레이 사전 조사

- [ ] Three.js + WebGL 기초 렌더링 기술 요소 정리
- [ ] MediaPipe 33 랜드마크 → 의류 앵커포인트 매핑 설계
- [ ] TPS/어핀 워핑 알고리즘 후보 정리
- [ ] `docs/ar-overlay-research.md` 조사 문서 생성

## 8) AR 2D 오버레이 MVP 착수 게이트

- [x] P0 실기 검증 완료
- [x] accuracy_grade 리팩토링 완료 + 전체 회귀 통과 (50 passed)
- [x] Depth Anything 실제 통합 완료 (비동기 전환 포함)
- [ ] GT 벤치마크 리포트 생성 (3/6 예정)
- [ ] Standard 등급 달성 또는 보정 방향 확정
- [ ] 1-step 전환 Go/No-Go 판정 완료
- [x] 정책 회귀 5항목 통과
- [x] 폐기 문서 아카이브 완료
- [ ] Go/No-Go 결정을 `docs/task.md`, `plan.md`에 반영

## 8) 백로그 (Phase 3~5)

### Phase 3: AR 2D MVP + 에셋 기반 구축

- [ ] Three.js + WebGL 오버레이 렌더링 엔진 구현
- [ ] MediaPipe 33 키포인트 → 의류 앵커 매핑 테이블
- [ ] TPS/어핀 워핑 알고리즘 구현
- [ ] BodyScale 측정값 → 의류 스케일 매핑
- [ ] 의류 에셋 파이프라인 확정 및 구현 (검토 중)
- [ ] 사이즈 추천 로직(측정값 → S/M/L)
- [ ] TRELLIS.2 PoC: 의류 이미지 → .glb 3D 메쉬 생성 품질 확인
- [ ] 센서 스테이션 구성 A(STM32 → 개발 PC)

### Phase 4: AR 2.5D + SMPL-X + TRELLIS.2 Fine-tune

- [ ] AR 2.5D 깊이감/그림자 (parallax, ambient occlusion)
- [ ] SMPL-X β 파라미터 ↔ BodyScale 측정값 매핑 regression
- [ ] BlazePose → SMPL-X θ 실시간 포즈 피팅
- [ ] TRELLIS.2 의류 데이터셋 fine-tuning (GPU 서버)
- [ ] 센서 스테이션 구성 B(RPi4 단독)

### Phase 5: 3D 드레이핑 + 멀티레이어

- [ ] UNIC Neural Cloth Sim 단일 의류 실시간 드레이핑
- [ ] 착용 스타일 템플릿: 빼입(P0) → 넣입/단추(P1) → 레이어드(P3)
- [ ] GNN 기반 멀티레이어 충돌 처리 (최대 3레이어)
- [ ] 센서 스테이션 구성 C(RPi4 + GPU 서버)

## 9) 폐기 확인 (AR 전환)

- [x] SwiftTry 연동 항목 전체 폐기 표시 (`plan.md` 반영)
- [x] DWPose + SAM2 폐기 표시
- [x] R1~R4 폴백/rembg 캐시 폐기 표시
- [x] `strict_1pct` 정확도 모드 → `accuracy_grade` 전환 계획 수립
- [x] 정확도 목표 절대 오차 기반 전환 (`plan.md` 반영)
- [x] Meshy AI 단독 사용 불가 판정 → TRELLIS.2 기반 재설계 (`plan.md` 반영)
- [x] 3D 의류 가상화 기술 스택 결정 (`plan.md` 섹션 0-2.E, 8 반영)
- [ ] **strict_1pct 코드 리팩토링 실행** (이번 스프린트)
- [ ] **폐기 기획 문서 아카이브 이동** (이번 스프린트)
