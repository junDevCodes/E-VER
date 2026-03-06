# 작업 체크리스트 (2026-03-06, GT 벤치마크 + 감도 튜닝 + AR 착수 스프린트)

## 이전 스프린트 완료 항목

### P0 실기 검증 — 완료

- [x] P0-1 `captureStep` 미선언 코드 수정 완료
- [x] P0-2 front→side `runtime.gatePassedAt = null` 리셋 수정 완료
- [x] P0-3 `foot_y_ratio > 1` clamp 수정 (`buildAlignmentPayloadFromSnapshot` + photo 경로)
- [x] `node --check webcam-baseline/app.js` 통과
- [x] `python -m pytest contract_api/tests -q` → `50 passed`
- [x] **브라우저 실기: end-to-end 측정 성공** (로그 `body_measure_log.json` 확인 — status=pass)
- [x] **브라우저 실기: front 단계 정상 측정 확인** (게이트 15/15 안정, foot/head/span 모두 통과)
- [x] **브라우저 실기: front→side 전환 + side `quality-gate-pass` 발화 확인**
- [x] 캡처 루프 `FIRST_FRAME_RECEIVED` 이벤트 시퀀스 확인 (`firstFrameReceived: true`)

### 캡처 루프 안정성 개선 — 완료

- [x] MediaPipe timestamp mismatch 에러 수정 (가드 +0.001ms → +1ms)
- [x] 포즈 복구 시 `lastDetectTimestampMs = 0` 리셋 추가
- [x] `stableFrames` 하드 리셋(=0) → 점진적 감소(-3) 변경
- [x] `BOTTOM_BAND_RATIO` 0.08 → 0.15 완화 (foot 인식 안정화)
- [x] 수정 후 브라우저 실기: timestamp 에러 0건, stable 15/15 안정 유지 확인

### E2E API 호출 검증 — 완료

- [x] FastAPI 서버 기동: `python -m uvicorn contract_api.main:app --reload --port 8000`
- [x] Front+Side 캡처 → API 호출 → 응답 수신: status=pass, code=OK
- [x] 요청 payload: `policy.accuracy_grade: "standard"` 확인
- [x] 응답 body: `accuracy_grade_met` 필드 존재, `per_sample_each_metric_pass` 없음 확인
- [x] 측정 결과 UI 표시: PASS + confidence 0.99 + 수치 정상 표시

### accuracy_grade 리팩토링 — 완료

- [x] contracts.py: `WEBCAM_ACCURACY_GRADE_PREMIUM/STANDARD/ESTIMATE` 상수, 필드명 전환
- [x] service.py: 등급별 confidence_threshold (0.90/0.70/0.55), grade_gate_passed 로직
- [x] app.js: `GRADE_THRESHOLDS` 등급별 테이블, 게이트 판정 분기, API 페이로드
- [x] tests: 등급별 시나리오 테스트 추가, 49 → 50 passed
- [x] `strict_1pct` 활성 코드 참조 → **0건** (deprecated alias 1건만 잔존)
- [x] `per_sample_each_metric_pass` 코드베이스 → **0건**

### Depth Anything V2 ONNX 통합 — 완료

- [x] ONNX 모델 파일 생성 (99.1MB, `export_depth_onnx.py --method torch`)
- [x] ONNX Runtime Web 추론 코드 통합 (`ensureOrtLoaded` → `ensureDepthSession` → `preprocessFrameForDepth` → `extractBodyDepthFromMap`)
- [x] contracts.py: `WebcamBodyScaleDepthMetaInputV1`에 `shoulder_depth_cm`, `waist_depth_cm` 추가
- [x] service.py: depth_meta 제공 시 side-alignment 대신 depth-model 값 우선 사용
- [x] **실기: WASM 폴백 정상, waist 10.47cm 합리적 결과**
- [x] ~~추론 시간 ≤ 500ms~~ — WASM 8.9초 (WebGL int64 미지원). **비동기 전환 완료**
- [x] 기하 보정 계수 적용 (shoulder×3.0, waist×7.0) + 11점 수평 프로파일 리팩토링
- [x] WebGL→WASM 명시적 폴백 구현

### 정책 회귀 5항목 — 통과

- [x] 원본 프레임 영구 저장 0건 — 파일 I/O 없음, sessionStorage만 사용
- [x] TTL 24h 정책 유지 — 계약 계층에 영구 저장 로직 없음
- [x] SCHEMA_MISMATCH fail-fast 유지 — `errors.py` + ValidationError 핸들러 정상
- [x] 로그 스키마 버전 유지 — `capture-runtime-v5`, `eventSchemaVersion=v4`
- [x] 전체 회귀 — pytest 50 passed + node --check 통과

### 폐기 문서 아카이브 — 완료

- [x] `SWIFTTRY_API_SPEC.md` → `docs/archive/deprecated-2026-03-05/` 이동
- [x] `planning.md` → 동일 아카이브 이동
- [x] `virtual-tryon-planning.md` → 동일 아카이브 이동
- [x] contracts.py R1-R4 규칙에 혼동 방지 docstring 추가

---

## 현재 스프린트 (2026-03-06)

### Step 1. Depth ONNX 브라우저 실기 검증

#### 1-1. 서버 기동
- [ ] 백엔드: `cd ~/Desktop/workspace/S14P21M104 && uvicorn contract_api.main:app --host 0.0.0.0 --port 8000 --reload`
- [ ] 프론트: `cd webcam-baseline && npx serve .`
- [ ] 브라우저 접속: `http://localhost:3000`

#### 1-2. Depth 추론 검증
- [ ] ONNX 모델 로드 에러 없음 (Console에 `session load failed` 없음)
- [ ] `depth_meta.depth_source` = `"depth_anything_onnx"` (Network 탭)
- [ ] `depth_meta.shoulder_depth_cm` 양수 (15~35cm)
- [ ] `depth_meta.waist_depth_cm` 양수 (18~35cm)
- [ ] `[Depth] Model vs fixed-ratio comparison` 로그 출력 확인

#### 1-3. Latency 측정
- [ ] 첫 번째 측정: 모델 로딩 포함 (수 초 허용)
- [ ] **두 번째 이후**: latency_ms 기록
  - ≤ 500ms → PASS
  - 500~1500ms → MARGINAL
  - > 1500ms → NO-GO
- [ ] latency 판정 결과 기록: ___

#### 1-4. foot_y_ratio clamp 검증
- [ ] SCHEMA_MISMATCH 에러 발생 **없음** (이전 로그의 재현 불가 확인)

---

### Step 2. 감도 파라미터 튜닝

#### 2-1. 현재 설정으로 테스트
- [ ] Depth 모델 활성 상태에서 5회 연속 측정 시도
- [ ] 성공/실패 기록:
  - 시도 1: ___
  - 시도 2: ___
  - 시도 3: ___
  - 시도 4: ___
  - 시도 5: ___
- [ ] 실패 시 reject 코드 기록 (UNSTABLE_POSE / LOW_LIGHT / MOTION_BLUR 등)

#### 2-2. 파라미터 조정 (실패율 > 20% 시)

조정 가능한 파라미터 (app.js):

```
POSE_THRESHOLDS (L87-98):
  kpMin:        0.6  → 0.5 (더 관대하게)
  motionMax:    0.015 → 0.02 (약간의 움직임 허용)
  stableWindow: 10   → 8 (안정 프레임 감소)

BODY_SCALE_BETA (L2674):
  BODY_SPAN_MIN:  0.50 → 0.40 (전신 비율 완화)
  ALIGN_STABLE_N: 15   → 10 (정렬 안정 감소)

GRADE_THRESHOLDS.standard (L2688):
  minTrackingConfidence: 0.65 → 0.55
  minGuideScore:         70   → 60
```

- [ ] 파라미터 조정 실행 (필요 시)
- [ ] 조정 후 5회 재측정
- [ ] 성공률 80% 이상 확인
- [ ] 최종 파라미터 값 기록

---

### Step 3. GT 벤치마크

#### 3-1. 사전 준비
- [x] `scripts/gt_benchmark.py` 생성 + `--help` 동작 확인 (**완료**: Depth vs 고정 ratio 비교 + 1-step 판정 기능 추가)
- [ ] 줄자 확보 (cm, 0.5cm 정밀도)
- [ ] 측정 대상자 확보 (최소 1명, 목표 5명)
- [ ] 촬영 환경 고정 (밝은 실내, 카메라 ~1.2m, 거리 ~3m)
- [x] Depth 세션 프리로드 적용 (**이미 구현 완료** — app.js L2658-2661)

#### 3-2. 줄자 실측 GT (5명 × 3회 = 15세트)

```
측정 항목: 키, 어깨 너비, 허리 너비, 상의 기장, 인심, (어깨/허리 둘레)
```

- [ ] 대상자 A: 3회 완료
- [ ] 대상자 B: 3회 완료
- [ ] 대상자 C: 3회 완료
- [ ] 대상자 D: 3회 완료
- [ ] 대상자 E: 3회 완료

#### 3-3. 시스템 측정값 수집 (5명 × 3회)
- [ ] 대상자 A: 3회 API 응답 기록
- [ ] 대상자 B: 3회 API 응답 기록
- [ ] 대상자 C: 3회 API 응답 기록
- [ ] 대상자 D: 3회 API 응답 기록
- [ ] 대상자 E: 3회 API 응답 기록

#### 3-4. MAE 산출
- [ ] 부위별 MAE 계산
- [ ] Standard 등급 판정:
  - 키 MAE ≤ 1.0cm: ___
  - 어깨 너비 MAE ≤ 2.0cm: ___
  - 허리 너비 MAE ≤ 2.0cm: ___
  - 상의 기장 MAE ≤ 2.0cm: ___
  - 인심 MAE ≤ 2.0cm: ___
  - 어깨 둘레 MAE ≤ 3.5cm: ___
  - 허리 둘레 MAE ≤ 3.5cm: ___

#### 3-5. Depth vs 고정 ratio 비교
- [ ] 어깨 둘레: depth MAE ___ cm vs 고정 ratio MAE ___ cm
- [ ] 허리 둘레: depth MAE ___ cm vs 고정 ratio MAE ___ cm
- [ ] depth 개선 여부: ___

---

### Step 4. 1-step 전환 판단

- [ ] depth 둘레 MAE < 고정 ratio 둘레 MAE → GO / NO-GO
- [ ] 판정 근거 문서화
- [ ] GO 시: 1-step 전환 코드 작성 요청
  - [ ] `captureStep` "side" 상태 제거 (app.js L2771, 3340-3390, 4429-4451)
  - [ ] `updateCaptureStepUI()` → "STEP 1/1" 표시로 변경
  - [ ] `isSideStep` 분기 및 side 관련 임계값 제거
  - [ ] API 페이로드 `alignment_side` 처리 (optional 또는 빈 객체)
  - [ ] service.py `alignment_side` nullable 처리 + 1-step 호환 로직
- [ ] NO-GO 시: 2-step 유지, depth를 둘레 보조로만 활용

---

### Step 5. Phase 3 AR 오버레이 사전 조사

- [x] Three.js + WebGL 기초 렌더링 기술 요소 정리
- [x] MediaPipe 33 랜드마크 → 의류 앵커포인트 매핑 설계
- [x] TPS/어핀 워핑 알고리즘 후보 정리
- [x] `docs/ar-overlay-research.md` 조사 문서 생성

---

## Go Gate (AR 2D MVP 착수 조건)

- [x] P0 실기 검증 완료
- [x] accuracy_grade 리팩토링 완료 (50 passed)
- [x] Depth Anything 코드 통합 + ONNX 모델 + 비동기 전환 완료
- [x] foot_y_ratio clamp 수정 완료
- [x] 캡처 루프 안정성 개선 완료 (timestamp, stableFrames, foot)
- [x] E2E API 호출 검증 완료
- [x] 정책 회귀 5항목 통과
- [x] 폐기 문서 아카이브 완료
- [ ] 감도 파라미터 튜닝 완료
- [ ] GT 벤치마크 15세트 리포트
- [ ] Standard 등급 달성 또는 보정 방향 확정
- [ ] 1-step 전환 Go/No-Go 판정

---

## 백로그 (Phase 3~5)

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

---

## 폐기 확인 (AR 전환)

- [x] SwiftTry 연동 항목 전체 폐기 표시 (`plan.md` 반영)
- [x] DWPose + SAM2 폐기 표시
- [x] R1~R4 폴백/rembg 캐시 폐기 표시
- [x] `strict_1pct` → `accuracy_grade` 전환 **실행 완료**
- [x] 정확도 목표 절대 오차 기반 전환 반영
- [x] Meshy AI 단독 사용 불가 → TRELLIS.2 기반 재설계 반영
- [x] 3D 의류 가상화 기술 스택 결정 반영
- [x] 폐기 기획 문서 아카이브 이동 완료
