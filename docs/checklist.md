# 작업 체크리스트 — 이중 트랙 스프린트 (2026-03-09)

> **[이중 트랙 운영]**
> - **Track W (온라인)**: 브라우저 웹캠 + Depth Anything ONNX 기반 온라인 측정 완성
> - **Track S (오프라인 사전 검증)**: RPi4 + 웹캠 인프라 검증 + Mock 센서 서버 테스트
>   (HC-SR04, MPU6050, 점퍼선 미도착 → 실제 GPIO 테스트 불가, Mock 모드 선제 검증)

---

## 이전 스프린트 완료 항목 (2026-03-08 기준)

### P0 실기 검증 — 완료

- [x] P0-1 `captureStep` 미선언 코드 수정 완료 (ReferenceError → 게이트 waiting 고착 근본 원인 제거)
- [x] P0-2 front→side `runtime.gatePassedAt = null` 리셋 수정 완료
- [x] P0-3 `foot_y_ratio > 1` clamp 수정 (`buildAlignmentPayloadFromSnapshot` + photo 경로)
- [x] `node --check webcam-baseline/app.js` 통과
- [x] `python -m pytest contract_api/tests -q` → `50 passed`
- [x] 브라우저 실기: front→side 전환 + `quality-gate-pass` 발화 정상 확인
- [x] 브라우저 실기: 게이트 15/15 안정, foot/head/span 통과 확인

### 캡처 루프 안정성 개선 — 완료

- [x] MediaPipe timestamp mismatch 에러 수정 (가드 +0.001ms → +1ms)
- [x] 포즈 복구 시 `lastDetectTimestampMs = 0` 리셋
- [x] `stableFrames` 하드 리셋(=0) → 점진적 감소(−3) 변경
- [x] `BOTTOM_BAND_RATIO` 0.08 → 0.15 완화 (foot 인식 안정화)

### E2E API 호출 검증 — 완료

- [x] FastAPI 서버 기동 확인
- [x] Front+Side 캡처 → API 호출 → status=pass, 200 OK
- [x] `accuracy_grade: "standard"` 정상 확인
- [x] `accuracy_grade_met` 필드 존재, `per_sample_each_metric_pass` 없음 확인
- [x] 측정 결과 UI: PASS + confidence 0.99 + 수치 정상 표시

### accuracy_grade 리팩토링 — 완료

- [x] `contracts.py`: PREMIUM/STANDARD/ESTIMATE 상수, 필드명 전환
- [x] `service.py`: 등급별 confidence_threshold, grade_gate_passed 로직
- [x] `app.js`: `GRADE_THRESHOLDS` 등급별 테이블, 게이트 판정 분기
- [x] 테스트: 등급별 시나리오 추가, 49 → 50 passed
- [x] `strict_1pct` 활성 코드 참조 → **0건** (deprecated alias 1건만 잔존)
- [x] `per_sample_each_metric_pass` 코드베이스 → **0건**

### Depth Anything V2 ONNX 통합 — 완료

- [x] ONNX 모델 파일 생성 (99.1MB)
- [x] 추론 코드 통합 (`ensureOrtLoaded` → `ensureDepthSession` → `preprocessFrameForDepth` → `extractBodyDepthFromMap`)
- [x] `contracts.py`: `WebcamBodyScaleDepthMetaInputV1`에 `shoulder_depth_cm`, `waist_depth_cm` 추가
- [x] `service.py`: depth_meta 제공 시 side-alignment 대신 depth-model 값 우선 사용
- [x] 실기: WASM 폴백 정상, waist ~10.47cm 합리적 결과
- [x] 비동기 전환 완료 (WASM ~8.9초, non-blocking)
- [x] 기하 보정 계수 적용 (shoulder×3.0, waist×7.0, 11점 수평 프로파일)
- [x] WebGL→WASM 명시적 폴백 구현
- [x] Depth 세션 프리로드 구현 (카메라 초기화 시 백그라운드 `ensureDepthSession()`)

### 정책 회귀 5항목 — 통과

- [x] 원본 프레임 영구 저장 0건
- [x] TTL 24h 정책 유지
- [x] SCHEMA_MISMATCH fail-fast 유지
- [x] 로그 스키마 버전 유지 (`capture-runtime-v5`, `eventSchemaVersion=v4`)
- [x] 전체 회귀: pytest 50 passed + node --check 통과

### service.py 버그 수정 — 완료

- [x] L835: `side_alignment.stable_pass_count` None 접근 가드 추가
- [x] L1040: `accuracy_grade_met` 단일 소스 통합 (`grade_gate_passed AND status==PASS`)
- [x] `app.js`: depth 프리로드 `.catch(() => {})` → `console.warn` 로깅으로 교체
- [x] `scripts/gt_benchmark.py`: premium/estimate 임계값 추가, `--grade` 인자 지원

### 문서 통합 — 완료

- [x] `plans/` 디렉토리 삭제
- [x] `docs/` 단일 정규 위치로 확정
- [x] `docs/ar-overlay-research.md` 생성 (Three.js + TPS + 앵커 매핑 정리)
- [x] MEMORY.md + plan.md 동기화 완료

### MPU6050 틸트 감지 + cos(θ) 보정 구현 — 완료 (2026-03-09)

- [x] `sensor_server.py`: MPU6050 상수 추가 (addr=0x68, 1Hz 폴링, 15° 경고, 2초 캘리브레이션)
- [x] `_MockTiltSensor` 클래스: `--mock-tilt-deg` 고정 틸트 반환
- [x] `_RealTiltSensor` 클래스: smbus2 I2C → pitch = atan2(ax, sqrt(ay²+az²))
- [x] `TiltPoller` 클래스: 1Hz 비동기 폴링, calibrate() 중앙값 오프셋, get_tilt() 접근자
- [x] `SensorPoller._sample()`: `median_mm × cos(tilt_deg)` 보정, |tilt| > 15° → TILT_WARNING
- [x] `/sensor/tilt` 엔드포인트 추가
- [x] CLI `--mock-tilt-deg <float>` 인자 추가, `--mock` 시 자동 0° mock
- [x] Graceful fallback: MPU6050 미연결 → 보정 없이 동작 (하위 호환 100%)
- [x] `docs/sensor-station-wiring-test-guide.md`: BOM, 배선도, 핀맵, 테스트 항목 업데이트
- [x] Python 구문 검증 통과 + pytest 50 passed + node --check 통과

---

## 현재 스프린트 — Track W (2026-03-09 — 온라인 모드)

### Step 1. Depth ONNX 브라우저 실기 검증

#### 1-1. 서버 기동

- [x] 백엔드: `python -m uvicorn contract_api.main:app --host 0.0.0.0 --port 8000 --reload`
- [x] 프론트: `cd webcam-baseline && npx serve .`
- [x] 브라우저: `http://localhost:3000`

#### 1-2. Depth 추론 검증

- [x] ONNX 모델 로드 에러 없음 (provider: wasm 정상)
- [x] `depth_meta.depth_source = "depth_anything_onnx"` 확인
- [x] `[Depth] Model vs fixed-ratio comparison` 콘솔 로그 출력 확인
- [x] `shouldEvaluateDepthAssist` 버그 수정 (standard/premium 등급 시 항상 depth 실행)
- [x] `shoulder_depth_cm` → 2.26cm (정면 뷰 한계: 중앙-에지 차이 4mm, 비현실적)
- [x] `waist_depth_cm` → null (semiMinor=0, 정면 뷰 깊이 차이 미검출)
- [x] `subject_distance_m` → ~2.6m (카메라-피사체 거리, 물리적 정확)

**결론**: 정면 depth map에서 body thickness 추정은 물리적 한계 (Go/No-Go 근거 #1).
카메라 거리 추정 + scale 검증 용도로 유효.

#### 1-3. Latency 측정

- [x] latency_ms 기록: **6713 ms**
- [x] 판정: WASM 비동기 경로 (non-blocking) — 측정 UX에 영향 없음, budget 10s 이내 PASS

#### 1-4. 검증 결과

- [x] foot_y_ratio clamp 검증 (SCHEMA_MISMATCH 에러 없음)
- [x] depth 추론 실행 정상 → Step 2 진행 가능
- [x] Step 1 결과: **PASS (depth 모델 동작 확인, body depth 정면 한계 기록)**

---

### Step 2. 감도 파라미터 튜닝

#### 2-1. 현재 설정으로 5회 측정

- [ ] 시도 1: (PASS / FAIL — reject 코드: _____)
- [ ] 시도 2: (PASS / FAIL — reject 코드: _____)
- [ ] 시도 3: (PASS / FAIL — reject 코드: _____)
- [ ] 시도 4: (PASS / FAIL — reject 코드: _____)
- [ ] 시도 5: (PASS / FAIL — reject 코드: _____)
- [ ] 성공률: ___/5 (_____%)

#### 2-2. 파라미터 조정 (실패율 >20% 시)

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

- [ ] 파라미터 조정 실행 (필요 시)
- [ ] 조정된 파라미터 기록:
  - kpMin: _____
  - motionMax: _____
  - stableWindow: _____
  - BODY_SPAN_MIN: _____
  - ALIGN_STABLE_N: _____

#### 2-3. 조정 후 재측정

- [ ] 재측정 5회 성공률: ___/5 (_____%)
- [ ] 성공률 ≥80% 확인 → Step 3 진행

---

### Step 3. GT 벤치마크 실행 (온라인 모드 전용)

> **GT 벤치마크 6세트 실행 완료 — CONDITIONAL PASS (docs/ljy_gt.md 참조)**

#### 3-1. 사전 준비

- [x] 줄자 확보 (cm, 0.5cm 정밀도)
- [x] 측정 대상자 확보 (최소 2명, 목표 5명)
- [x] 촬영 환경 고정 (밝은 실내, 카메라 ~1.2m 높이, 거리 ~3m)
- [x] `scripts/gt_benchmark.py` 준비 완료 (완료)
- [x] Depth 세션 프리로드 적용 완료 (완료)

#### 3-2. 줄자 실측 GT (목표 5명 × 3회)

```
측정 항목: 키, 어깨 너비, 허리 너비, 상의 기장, 인심, (선택: 어깨/허리 둘레)
```

- [ ] 대상자 A: 3회 실측 완료 (키: ___, 어깨: ___, 허리: ___)
- [ ] 대상자 B: 3회 실측 완료
- [ ] 대상자 C: 3회 실측 완료
- [ ] 대상자 D: 3회 실측 완료
- [ ] 대상자 E: 3회 실측 완료

#### 3-3. 시스템 측정값 수집 (동일 인원 × 3회 API 응답)

- [ ] 대상자 A: 3회 API 응답 기록 (JSON 저장)
- [ ] 대상자 B: 3회 API 응답 기록
- [ ] 대상자 C: 3회 API 응답 기록
- [ ] 대상자 D: 3회 API 응답 기록
- [ ] 대상자 E: 3회 API 응답 기록

#### 3-4. MAE 산출

```bash
python scripts/gt_benchmark.py benchmark_data.json --grade standard
```

Standard 등급 판정 결과:

- [ ] 키 MAE ≤ 1.0cm: _____ cm (PASS / FAIL)
- [ ] 어깨 너비 MAE ≤ 2.0cm: _____ cm (PASS / FAIL)
- [ ] 허리 너비 MAE ≤ 2.0cm: _____ cm (PASS / FAIL)
- [ ] 상의 기장 MAE ≤ 2.0cm: _____ cm (PASS / FAIL)
- [ ] 인심 MAE ≤ 2.0cm: _____ cm (PASS / FAIL)
- [ ] 어깨 둘레 MAE ≤ 3.5cm: _____ cm (PASS / FAIL / 미측정)
- [ ] 허리 둘레 MAE ≤ 3.5cm: _____ cm (PASS / FAIL / 미측정)

#### 3-5. Depth vs 고정 ratio 비교

- [ ] 어깨 둘레: depth MAE _____ cm vs 고정 ratio MAE _____ cm
- [ ] 허리 둘레: depth MAE _____ cm vs 고정 ratio MAE _____ cm
- [ ] depth 개선 여부: (YES / NO)

---

### Step 4. 1-step 전환 판단

- [x] depth 둘레 MAE 전체 항목 < 고정 ratio 둘레 MAE → **NO-GO**
- [x] 판정 근거 기록:
  ```
  판정: NO-GO — 정면 depth map body thickness 추정 물리적 불가.
  근거: shoulder 2.79~17.64cm (GT~20cm, null 다수), waist 2.27~4.83cm,
        latency 6370~6588ms (budget 1500ms 초과).
  2-step(front+side) 유지.
  ```
- [ ] GO 시: 1-step 전환 코드 구현 착수
  - [ ] `captureStep` "side" 상태 제거
  - [ ] `updateCaptureStepUI()` "STEP 1/1" 표시
  - [ ] `isSideStep` 분기 및 side 임계값 제거
  - [ ] `service.py` `alignment_side` nullable 처리
  - [ ] 전환 후 `pytest 50+ passed` 회귀 확인
- [x] NO-GO 시: 2-step 유지 확정 기록, depth 보조 활용 방향 문서화

---

### Phase 2C. 체표면 실루엣 기반 측정 개선 (2026-03-09 착수)

#### Phase 2C-1. 세그멘테이션 통합 + 실루엣 너비 추출

- [x] PoseLandmarker `outputSegmentationMasks: true` 활성화 (VIDEO + IMAGE 모드)
- [x] 마스크 데이터 추출 (`runtime.pose.latestSegMask` 저장)
- [x] `extractSilhouetteWidthAtY()` — 특정 Y좌표 body 픽셀 좌우 경계 탐색
- [x] `extractAllSilhouetteWidths()` — 어깨/가슴/허리/엉덩이 4개 높이 추출
- [x] 캡처 파이프라인 연결 (`bodyScaleBetaState` 실루엣 필드 저장)
- [x] 이중 로깅 (keypoint vs 실루엣 콘솔 비교 출력)

#### Phase 2C-2. 너비/둘레 측정 교체

- [x] Frontend: 페이로드에 `silhouette_*_px` + `silhouette_mask_available` 필드 추가
- [x] Backend: `WebcamBodyScaleAlignmentInputV1`에 5개 Optional 필드 추가
- [x] Backend: 너비 계산 실루엣 우선 전환 (None이면 keypoint 폴백)
- [x] Backend: `bmi_circumference_factor_silhouette()` 추가 (k=0.85~0.92)
- [x] Backend: `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS_SILHOUETTE` 추가 (shoulder: 0.55, waist: 0.40)
- [x] 사진 업로드 경로(`buildAlignmentFromPhotoLandmarks`) 동일 적용
- [x] Temporal fusion 실루엣 필드 포함

#### Phase 2C-3. 테스트

- [x] 실루엣 페이로드 → 기존보다 큰 shoulder_width_cm 확인
- [x] 실루엣 None → 기존과 동일 결과 확인 (하위 호환)
- [x] `bmi_circumference_factor_silhouette()` BMI 범위별 테스트
- [x] 부분 실루엣 (shoulder만) → 혼합 동작 확인
- [x] `silhouette_mask_available` 필드 스키마 수용 확인
- [x] pytest 59 passed (50 기존 + 9 신규)

#### Phase 2C-4. 실루엣 화면 시각화

- [x] OffscreenCanvas 기반 실루엣 마스크 오버레이 (emerald 20% opacity)
- [x] 어깨/허리 높이 수평 측정선 (orange dashed)
- [x] 실루엣 활성 시 스켈레톤 간소화 (핵심 6개 관절만)
- [x] 런타임 로그에 실루엣 메트릭 추가 (sil/kp ratio, px 값 9개 필드)
- [x] 브라우저 시각 확인 완료 (실루엣 채우기 + 수평선 정상 표시)

---

### Phase 2D. 수식 검증 + 상수 캘리브레이션 (2026-03-09)

#### Phase 2D-1. 수식 검증

- [x] Ramanujan 2nd approximation 정확성 확인 (O(λ¹⁰) 오차)
- [x] Pinhole camera model 수학적 정확성 확인
- [x] 인체측정학 근거 교차 검증 (RoyMech British adults 50th percentile)

#### Phase 2D-2. 상수 교정

- [x] `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS` shoulder 0.65→0.60, waist 0.75→0.71
- [x] `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS_SILHOUETTE` shoulder 0.55→0.58, waist 0.40→0.65 (**치명적 수정**)
- [x] `DEFAULT_BMI_CIRCUMFERENCE_FACTOR` 0.80→0.88

#### Phase 2D-3. BMI factor 연속 보간 전환

- [x] `_lerp_bmi_factor()` 함수 신규 구현 (breakpoint 6개, 선형 보간)
- [x] `bmi_circumference_factor()` keypoint용 breakpoint 교체
- [x] `bmi_circumference_factor_silhouette()` silhouette용 breakpoint 교체
- [x] step function 완전 제거

#### Phase 2D-4. 테스트 업데이트

- [x] 11개 테스트 기대값 업데이트 (연속 보간 + 신규 상수 반영)
- [x] `test_default_bmi_factor_without_weight` side depth ratio 정합 수정
- [x] pytest 59 passed 확인

#### Phase 2D-5. GT 재벤치마크 (실기 필요)

- [ ] 수정 상수 기반 GT 재측정 (LJY 동일 기준 6세트)
- [ ] keypoint vs 실루엣 비교 리포트
- [ ] 너비 오차 ≤5%, 둘레 오차 ≤10% 확인

---

### Step 5. AR 2D 오버레이 MVP (Go Gate 통과 후)

#### 5-1. 렌더링 엔진 구축

- [ ] `webcam-baseline/ar-overlay.js` 파일 생성
- [ ] Three.js CDN 로드 또는 번들 추가
- [ ] Canvas 2D + WebGL 오버레이 초기 렌더링 동작 확인

#### 5-2. 앵커 매핑 구현

- [ ] MediaPipe 33 랜드마크 → 의류 앵커 좌표 변환 함수 구현
- [ ] 어깨(11,12), 허리(23,24), 무릎(25,26) 앵커 추출 확인
- [ ] 화면 좌표 ↔ 픽셀 좌표 변환 정상 확인

#### 5-3. TPS 워핑 구현

- [ ] TPS 알고리즘 구현 (또는 라이브러리 적용)
- [ ] 의류 이미지 → 신체 앵커에 맞춰 워핑 기본 동작 확인
- [ ] 고정 자세에서 의류 정합 시각적 확인

#### 5-4. 스케일 매핑

- [ ] `shoulder_width_cm` → 의류 가로 스케일 매핑
- [ ] `torso_length_cm` → 의류 세로 스케일 매핑
- [ ] 다른 체형(ref_height 변경) 시 의류 크기 자동 조정 확인

#### 5-5. 사이즈 추천 UI

- [ ] 측정값 → S/M/L 판정 로직 구현
- [ ] 추천 사이즈 텍스트 UI 표시 확인
- [ ] 측정값 변경 시 추천 사이즈 자동 업데이트 확인

#### 5-6. 의류 에셋 준비

- [ ] 테스트용 의류 이미지 1벌 준비 (정면 촬영, 마네킹 또는 납작한 상태)
- [ ] 배경 제거 PNG 생성
- [ ] 앵커 포인트 JSON 메타 작성
- [ ] `webcam-baseline/assets/garments/` 저장 확인

#### 5-7. 통합 검증

- [ ] Front 캡처 → 측정 → AR 오버레이 end-to-end 동작 확인
- [ ] 렌더링 30fps 이상 유지 확인
- [ ] 의류 1벌 이상 정상 오버레이 시각적 확인

---

## 현재 스프린트 — Track S (2026-03-09 — 오프라인 사전 검증)

> **[오프라인 모드 계획]** RPi4 + 웹캠 보유, HC-SR04/MPU6050/점퍼선 미도착.
> Mock 모드로 소프트웨어 스택 선제 검증하여 센서 도착 시 즉시 실제 연동 가능한 상태 확보.
>
> **[전원 경고]** 9V 배터리 → RPi4 직결 **절대 금지** (5V 초과 → 보드 손상).
> 스마트폰 충전기(5V 2A+) + USB-C 케이블 사용 권장.

### Phase S-1. RPi4 부팅 + OS 검증

- [ ] **S1-1** 전원 확보: 5V USB-C 전원 연결 (스마트폰 충전기 or USB 보조배터리)
- [ ] **S1-2** RPi4 부팅 확인 (전원 LED 적색 점등, 활동 LED 녹색 깜빡임)
- [ ] **S1-3** SSH 접속 성공: `ssh pi@raspberrypi.local` 또는 IP로 접속
- [ ] **S1-4** OS 확인: `cat /etc/os-release` → Raspberry Pi OS 64-bit
- [ ] **S1-5** Python3 버전 확인: `python3 --version` → 3.11+
- [ ] **S1-6** 필수 패키지 설치: `pip3 install fastapi uvicorn[standard] requests`

```
판정: S1-1~S1-6 전체 PASS → Phase S-2 진행
```

### Phase S-2. USB 웹캠 인식 + 프레임 캡처

- [ ] **S2-1** 웹캠 디바이스 확인: `ls /dev/video*` → `/dev/video0` 존재
- [ ] **S2-2** OpenCV 프레임 캡처 테스트: `Capture: True, Shape: (720, 1280, 3)`
- [ ] **S2-3** 해상도/FPS 확인: 720p 이상, FPS ≥ 15

```
판정: S2-1~S2-3 전체 PASS → Phase S-3 진행
      웹캠 미인식 → USB 포트 변경, 전원 확인, 외부 전원 허브 시도
```

### Phase S-3. sensor_server.py Mock 모드 전체 테스트

- [ ] **S3-1** Mock 기본 모드 서버 기동: `python3 scripts/sensor_server.py --mock --port 8001`
- [ ] **S3-2** Health 확인: `curl /health` → `{"status":"ok","sensor_status":"OK","tilt_status":"OK"}`
- [ ] **S3-3** Distance 확인: `curl /sensor/distance` → `distance_mm ≈ 1500, status=OK`
- [ ] **S3-4** Tilt 확인 (0°): `curl /sensor/tilt` → `{"tilt_deg":0.0,"status":"OK"}`
- [ ] **S3-5** Mock 틸트 5°: `--mock-tilt-deg 5.0` → distance_mm ≈ 1494, tilt_deg=5.0
- [ ] **S3-6** Mock 틸트 20°: `--mock-tilt-deg 20.0` → status=TILT_WARNING
- [ ] **S3-7** 연속 10회 폴링 안정성: 10회 모두 정상 응답

```
판정: S3-1~S3-7 전체 PASS → Phase S-4 진행
```

### Phase S-4. contract_api 서버 RPi4 실행

- [ ] **S4-1** FastAPI 서버 기동: `python3 -m uvicorn contract_api.main:app --host 0.0.0.0 --port 8000`
- [ ] **S4-2** API 호출 테스트: `POST /api/v1/contracts/body-scale/measure` → 200 OK
- [ ] **S4-3** pytest 실행: `python3 -m pytest contract_api/tests -q` → 50 passed

```
판정: S4-1~S4-3 전체 PASS → Phase S-5 진행
```

### Phase S-5. 네트워크 통합 (노트북 → RPi4)

- [ ] **S5-1** RPi4 IP 확인: `hostname -I` → ___.___.___.___ 기록
- [ ] **S5-2** 센서 서버 + API 서버 동시 기동 (RPi4)
- [ ] **S5-3** 노트북에서 센서 API: `curl http://<RPi4_IP>:8001/sensor/distance` → 정상 응답
- [ ] **S5-4** 노트북에서 틸트 API: `curl http://<RPi4_IP>:8001/sensor/tilt` → 정상 응답
- [ ] **S5-5** 노트북에서 측정 API: `curl http://<RPi4_IP>:8000/health` → 정상 응답

```
판정: S5-1~S5-5 전체 PASS → Phase S-6 진행
```

### Phase S-6. RPi4 성능 프로파일링

- [ ] **S6-1** CPU/메모리 확인: `top -bn1 | head -20` → CPU < 80%
- [ ] **S6-2** 온도 확인: `vcgencmd measure_temp` → < 70°C
- [ ] **S6-3** 부하 테스트: 100회 연속 API 호출 후 온도/CPU 재확인 → 정상 범위

```
판정: S6-1~S6-3 전체 PASS → 오프라인 인프라 사전 검증 완료
      센서 도착 시 실제 GPIO 배선 후 즉시 연동 가능
```

### Track S 결과 기록

```
날짜: ____-__-__
전원: _______________ (충전기 모델/출력)
RPi4: Model B ___GB / OS: ___________
웹캠: _______________ (모델명)

Phase S-1 부팅/OS:    [ ] PASS  [ ] FAIL (항목: ___)
Phase S-2 웹캠:       [ ] PASS  [ ] FAIL (항목: ___)
Phase S-3 Mock 센서:  [ ] PASS  [ ] FAIL (항목: ___)
Phase S-4 API 서버:   [ ] PASS  [ ] FAIL (항목: ___)
Phase S-5 네트워크:   [ ] PASS  [ ] FAIL (항목: ___)
Phase S-6 성능:       [ ] PASS  [ ] FAIL (항목: ___)

비고:
```

---

## Go Gate (AR 2D MVP 착수 조건)

- [x] P0 실기 검증 완료
- [x] `accuracy_grade` 리팩토링 완료 (50 passed)
- [x] Depth Anything ONNX 통합 + 비동기 전환 완료
- [x] `foot_y_ratio` clamp 수정 완료
- [x] 캡처 루프 안정성 개선 완료 (timestamp, stableFrames, foot)
- [x] E2E API 호출 검증 완료
- [x] 정책 회귀 5항목 통과
- [x] 폐기 문서 아카이브 완료
- [ ] **감도 파라미터 튜닝 완료 (성공률 ≥80%)**
- [ ] **GT 벤치마크 리포트 (최소 6세트)**
- [ ] **Standard 등급 달성 또는 보정 방향 확정**
- [ ] **1-step 전환 Go/No-Go 판정**

---

## 보류 항목 (센서 + 점퍼선 도착 후 재개)

> 아래 항목은 HC-SR04 센서, MPU6050 IMU, 점퍼선/브레드보드 도착 시 재개한다.
> RPi4 인프라 + Mock 소프트웨어 검증은 Track S 사전 검증으로 선제 완료 가능.

### Track S 실제 GPIO 연동 — 센서/부품 도착 후

- [ ] HC-SR04 배선 (전압분배기 포함, `docs/sensor-station-wiring-test-guide.md` 참조)
- [ ] MPU6050 I2C 배선 (Pin 1/3/5/9)
- [ ] `i2cdetect -y 1` → 0x68 확인
- [ ] sensor_server.py 실제 GPIO 모드 기동
- [ ] 틸트 캘리브레이션 실측 확인 (MPU6050 실제 데이터)
- [ ] 거리 측정 ±20mm 이내 확인 (hcsr04_benchmark.py)
- [ ] cos(θ) 보정 실측 검증 (5° 기울기 → 거리 오차 보정 확인)
- [ ] 센서 스테이션 구성 A (RPi4 프로토타입)
- [ ] Premium 등급(±1cm) 달성 확인

---

## 백로그 (온라인 모드 AR 고도화)

### AR 2D 고도화

- [ ] 실시간 포즈 추종 (자세 변화 시 의류 자연스러운 추종)
- [ ] 멀티 의류 지원 및 전환 UI
- [ ] 사이즈 추천 고도화 (브랜드별 사이즈 차트)

### AR 2.5D (온라인)

- [ ] Depth Anything depth map 기반 깊이감/그림자
- [ ] 바디 실루엣 기반 의류 마스킹 개선 (MediaPipe segmentation)

### Phase 4~5 (장기)

- [ ] SMPL-X 바디 모델 통합
- [ ] TRELLIS.2 3D 의류 생성 PoC
- [ ] Neural Cloth Simulation (UNIC)
- [ ] 멀티레이어 충돌 처리 (GNN)

---

## 폐기 확인 (완료)

- [x] SwiftTry 연동 항목 전체 폐기 (plan.md 반영)
- [x] DWPose + SAM2 폐기
- [x] R1~R4 폴백/rembg 캐시 폐기
- [x] `strict_1pct` → `accuracy_grade` 전환 실행 완료
- [x] 정확도 목표 절대 오차 기반 전환 완료
- [x] 폐기 기획 문서 아카이브 이동 완료 (`docs/archive/deprecated-2026-03-05/`)
