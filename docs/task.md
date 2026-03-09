# 다음 작업 계획서 — 이중 트랙 스프린트 (2026-03-09)

> **[이중 트랙 운영]**
> - **Track W (온라인)**: 브라우저 웹캠 + Depth Anything ONNX 기반 온라인 측정 파이프라인 완성 (최우선)
> - **Track S (오프라인 사전 검증)**: RPi4 + 웹캠 보유 확인 → 센서(HC-SR04, MPU6050) 미도착이지만
>   RPi4 인프라 + Mock 센서 서버를 선제 테스트하여 센서 도착 즉시 실제 연동 가능하도록 준비
>
> **[하드웨어 현황]**
> - 보유: RPi4, USB 웹캠, 9V 배터리, USB to C 케이블
> - 미보유: HC-SR04 초음파 센서, MPU6050 IMU, 점퍼선/브레드보드, 별도 파워 서플라이
>
> **[전원 주의]**
> **9V 배터리로 RPi4 직접 전원 공급은 절대 불가** (RPi4는 5V 3A, 9V 인가 시 보드 손상).
> 아래 대안 중 하나로 전원 확보 필요.

---

## 0) 현재 상태 요약 (2026-03-09)

### 완료 항목

- `accuracy_grade` 3등급 리팩토링 (premium/standard/estimate), 50 pytest passed
- Depth Anything V2 Metric Indoor Small ONNX 통합
  - `ensureOrtLoaded()` → `ensureDepthSession()` → `preprocessFrameForDepth()` → `extractBodyDepthFromMap()`
  - 비동기 전환 완료 (WASM ~8.9초, non-blocking), 기하 보정 계수 적용 (shoulder×3.0, waist×7.0)
  - Depth 세션 프리로드: 카메라 초기화 시 `ensureDepthSession()` 백그라운드 호출
- 캡처 루프 안정성 개선 3건
  - timestamp 가드 +1ms, `stableFrames` 점진 감소(−3), `BOTTOM_BAND_RATIO` 0.08→0.15
- E2E API 호출 검증 (status=pass, accuracy_grade: standard, 200 OK)
- 정책 회귀 5항목 통과 (원본 저장 0건, TTL, SCHEMA_MISMATCH, 로그 버전, 회귀 테스트)
- `foot_y_ratio > 1` clamp 수정 (SCHEMA_MISMATCH 방지)
- `service.py` 버그 수정 2건 (side_alignment None 접근, accuracy_grade_met 단일 소스)
- `scripts/gt_benchmark.py` 완성 (premium/standard/estimate 등급, `--grade` 인자)
- AR 오버레이 사전 조사 (`docs/ar-overlay-research.md`)
- 문서 통합 (`plans/` 삭제, `docs/` 단일 정규 위치)

### 미완료 — 이번 스프린트 대상

**Track W (온라인)**

| 순서 | 작업 | 의존성 | 예상 소요 |
|------|------|--------|-----------|
| W-1 | Depth ONNX 브라우저 실기 검증 | — | 1~2시간 |
| W-2 | 감도 파라미터 튜닝 (성공률 ≥80%) | — | 1~2시간 |
| W-3 | GT 벤치마크 실행 | W-1~2 | 6세트 실행 완료 — CONDITIONAL PASS (docs/ljy_gt.md) |
| W-4 | 1-step 전환 Go/No-Go | W-3 결과 | NO-GO 확정 — 정면 depth body thickness 물리적 한계 |
| W-5 | AR 2D 오버레이 MVP | Go Gate 통과 후 | 3~5일 |
| W-6 | 세그멘테이션 마스크 통합 | — | 완료 |
| W-7 | 실루엣 너비 기반 측정 교체 | W-6 | 완료 |
| W-8 | BMI 보정 계수 재캘리브레이션 | W-7 | 완료 |
| W-8b | 실루엣 화면 시각화 (오버레이+측정선+스켈레톤간소화) | W-6 | 완료 |
| W-8c | 수식 검증 + 상수 캘리브레이션 (Phase 2D) | W-8 | 완료 |
| W-9 | GT 재벤치마크 (수정 상수 기반 6세트) | W-8c | 실기 필요 |

**Track S (오프라인 사전 검증 — RPi4 + 웹캠)**

| 순서 | 작업 | 의존성 | 예상 소요 |
|------|------|--------|-----------|
| S-1 | RPi4 전원 확보 + 부팅 검증 | 5V USB 전원 필요 | 30분 |
| S-2 | USB 웹캠 인식 + 프레임 캡처 | S-1 | 30분 |
| S-3 | sensor_server.py Mock 모드 전체 테스트 | S-1 | 1시간 |
| S-4 | contract_api 서버 RPi4 실행 + pytest | S-1 | 1시간 |
| S-5 | 네트워크 통합 (노트북 → RPi4) | S-1~4 | 1시간 |
| S-6 | RPi4 성능 프로파일링 | S-1~5 | 30분 |

---

## 1) 스프린트 명칭

`온라인 전용 모드 완성 스프린트 — Track W (웹캠 + Depth Anything ONNX)`

---

## 2) 온라인 전용 모드 아키텍처

```
[Track W — 온라인 전용 측정 파이프라인]

브라우저 웹캠 (Chrome/Edge Desktop, 720p/1080p)
  │
  ▼
MediaPipe BlazePose (33 키포인트, 30fps+)
  │
  ▼
품질 게이트 (kpMin=0.6, motionMax=0.015, luma 60~200, blur≥80)
  │
  ▼
정렬 게이트 (head≤40%, foot≥85%, body_span≥50%, N=15 안정 프레임)
  │
  ├─ [2-step 유지 시] ──▶ 측면 캡처 → 측면 정렬 게이트
  │
  ▼
Depth Anything V2 Small ONNX (비동기 백그라운드, WASM 폴백)
  - 입력: RGB 프레임 [1,3,518,518]
  - 출력: depth map [1,518,518] → shoulder_depth_cm, waist_depth_cm
  │
  ▼
FastAPI 계약 API (POST /api/v1/body-scale/webcam-measure)
  - accuracy_grade: standard (핵심 ±2cm, 둘레 ±3.5cm)
  - 응답: 어깨/허리 너비·둘레, 기장, 인심, confidence
  │
  ▼
결과 표시 UI (측정값 + accuracy_grade_met + 사이즈 추천)
  │
  ▼
[다음 단계] AR 2D 오버레이 (의류 가상 피팅)
```

---

## 3) 작업 상세 (In Scope — 온라인 전용)

### Step 1. Depth ONNX 브라우저 실기 검증

**목적**: 비동기 전환 이후 실제 브라우저 환경에서 Depth 파이프라인 정상 동작 확인

#### 서버 기동 명령

```bash
# 백엔드 (프로젝트 루트에서)
python -m uvicorn contract_api.main:app --host 0.0.0.0 --port 8000 --reload

# 프론트엔드
cd webcam-baseline && npx serve .
```

#### 검증 항목

| 항목 | 판정 기준 |
|------|-----------|
| ONNX 세션 로드 | 콘솔에 `session load failed` 없음 |
| depth_source 확인 | Network 탭 `depth_meta.depth_source = "depth_anything_onnx"` |
| shoulder_depth_cm | 양수, 15~35cm 범위 |
| waist_depth_cm | 양수, 18~35cm 범위 |
| 비교 로그 | 콘솔 `[Depth] Model vs fixed-ratio comparison` 출력 |
| Latency (2회차+) | ≤500ms → PASS, 500~1500ms → MARGINAL, >1500ms → NO-GO |

---

### Step 2. 감도 파라미터 튜닝

**목적**: Depth 모델 동작 환경에서 캡처 성공률 ≥80% 확보

#### 현재 파라미터 (app.js)

| 파라미터 | 현재값 | 관대화 후보값 | 역할 |
|---------|--------|-------------|------|
| `kpMin` | `0.6` | `0.5` | 정면 KP 신뢰도 하한 |
| `kpMinSide` | `0.3` | 유지 | 측면 KP 신뢰도 하한 |
| `motionMax` | `0.015` | `0.02` | 허용 최대 모션 |
| `stableWindow` | `10` | `8` | 게이트 통과 안정 프레임 |
| `BODY_SPAN_MIN` | `0.50` | `0.40` | 전신 최소 비율 |
| `ALIGN_STABLE_N` | `15` | `10` | 정렬 안정 프레임 |
| `minTrackingConfidence` | `0.65` | `0.55` | standard 등급 트래킹 하한 |
| `minGuideScore` | `70` | `60` | standard 등급 가이드 점수 하한 |

#### 튜닝 전략

```
1. 현재 설정으로 5회 연속 측정 → 성공/실패 기록
2. 실패율 >20% 시 단계적 조정:
   kpMin → motionMax → stableWindow → BODY_SPAN_MIN 순
3. 조정 후 5회 재측정 → 성공률 ≥80% 달성 확인
4. 최종 파라미터 값 checklist.md에 기록
```

---

### Step 3. GT 벤치마크 실행 (온라인 모드 전용)

**목적**: 웹캠 단독 측정의 실측 정확도 확인, Standard 등급(±2cm) 달성 여부 판정

#### 측정 환경 조건

- 카메라: 노트북 웹캠 또는 USB 웹캠 (720p 이상)
- 조도: 밝은 실내 (형광등/자연광)
- 거리: 카메라에서 약 3m
- 카메라 높이: 약 1.2m (전신 비율 head≤40%, foot≥85% 확보)

#### 측정 항목

```
줄자 실측 (GT): 키, 어깨 너비, 허리 너비, 상의 기장, 인심
                (선택) 어깨 둘레, 허리 둘레
시스템 측정: 동일 항목 API 응답값 + depth_meta
```

#### 목표 규모

- 목표: 5명 × 3회 = 15세트 (Standard 유의 표본)
- 최소: 2명 × 3회 = 6세트 (최소 분석 가능 규모)

#### MAE 산출 명령

```bash
# 샘플 데이터 형식 확인
python scripts/gt_benchmark.py --sample

# 측정 데이터로 Standard 등급 판정
python scripts/gt_benchmark.py data.json --grade standard

# 결과 JSON 저장
python scripts/gt_benchmark.py data.json --grade standard --output results.json
```

#### Standard 등급 기준

| 항목 | 기준 |
|------|------|
| 키 MAE | ≤ 1.0cm |
| 어깨 너비 MAE | ≤ 2.0cm |
| 허리 너비 MAE | ≤ 2.0cm |
| 상의 기장 MAE | ≤ 2.0cm |
| 인심 MAE | ≤ 2.0cm |
| 어깨 둘레 MAE | ≤ 3.5cm |
| 허리 둘레 MAE | ≤ 3.5cm |

#### Step 3 결과 (2026-03-09)
- GT 6세트 실행 완료 (LJY, standard_indoor)
- 너비: 어깨 -17%, 허리 -54% — keypoint 구조적 과소추정 확인
- 둘레: -35~62% — 너비 과소 + depth 부재로 붕괴
- 길이: 재현성 우수 (CV <1~3%), 고정 보정 가능
- 판정: CONDITIONAL PASS — 길이 OK, 너비/둘레 구조적 개선 필요

---

### Step 4. 1-step 전환 Go/No-Go 판단

**목적**: GT 결과 기반으로 측면 캡처 단계 제거 가능 여부 결정

#### 판단 기준

| 조건 | 판정 |
|------|------|
| depth 둘레 MAE < 고정 ratio 둘레 MAE (전 항목) | **GO** — 1-step 전환 착수 |
| 그 외 | **NO-GO** — 2-step 유지, depth 보조로만 활용 |

#### GO 시 구현 범위

```
app.js:
- captureStep "side" 상태 제거 (L2771, L3340-3390, L4429-4451 영역)
- updateCaptureStepUI() → "STEP 1/1" 표시
- isSideStep 분기 및 side 관련 임계값 제거
- API 페이로드 alignment_side 처리 (optional 또는 빈 객체)

service.py:
- alignment_side nullable 처리 + 1-step 호환 로직
```

#### NO-GO 시 처리

```
- 2-step 구조 유지
- depth_meta는 side alignment 대체 보조 신호로만 활용
- 추후 GT 표본 확대 후 재판정 가능
```

#### Step 4 판정: NO-GO (2026-03-09)
- depth body thickness: shoulder 2.79~17.64cm, waist 2.27~4.83cm (불안정)
- latency: 6370~6588ms (budget 1500ms 초과)
- 정면 depth map 물리적 한계 확인
- 2-step(front+side) 유지, depth는 카메라 거리 추정 보조로만 활용

---

### Step 5. AR 2D 오버레이 MVP

**목적**: 측정 완료 후 의류 가상 피팅 기능 최초 구현

**착수 조건**: Step 1~4 Go Gate 통과 후

#### 구현 범위

**1. 렌더링 엔진**
- Three.js + Canvas 2D 오버레이 (WebGL 가속)
- `webcam-baseline/ar-overlay.js` 신규 파일로 분리

**2. 앵커 매핑 테이블** (MediaPipe 33 → 의류 앵커)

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

**3. TPS 워핑 (Thin Plate Spline)**
- 소스 앵커: 의류 이미지 내 고정 포인트
- 타겟 앵커: MediaPipe 랜드마크 → 화면 좌표 변환
- 워핑 후 신체 위에 의류 이미지 합성

**4. 스케일 매핑**
```
의류 가로 스케일 = shoulder_width_cm / 의류_기준_어깨폭_cm
의류 세로 스케일 = torso_length_cm   / 의류_기준_기장_cm
```

**5. 사이즈 추천 로직** (측정값 → S/M/L)
```
어깨 너비: XS<35, S<38, M<41, L<44, XL≥44 (cm)
가슴 둘레: XS<82, S<88, M<94, L<100, XL≥100 (cm)
허리 둘레: XS<68, S<73, M<78, L<83, XL≥83 (cm)
```

**6. 의류 에셋 파이프라인**
- 의류 정면 사진 → 배경 제거(rembg 또는 remove.bg API)
- PNG 저장 + 앵커 포인트 JSON 메타 생성
- 로컬 `webcam-baseline/assets/garments/` 에 저장

#### 완료 기준

| 항목 | 기준 |
|------|------|
| 기본 오버레이 | 고정 자세에서 의류 이미지가 신체에 자연스럽게 정합 |
| 스케일 자동 조정 | 다른 체형(측정값 변경) 시 의류 크기 자동 변환 |
| 렌더링 성능 | 30fps 이상 유지 |
| 사이즈 추천 | S/M/L 추천 텍스트 UI 표시 |

---

### 체표면 실루엣 기반 측정 개선 스프린트 (2026-03-09)

> GT 벤치마크 결과 keypoint 기반 너비 측정의 구조적 한계 확인.
> 세그멘테이션 마스크 실루엣으로 체표면 경계를 직접 측정하여 개선.

| Task | 작업 | 상태 |
|------|------|------|
| W-6 | PoseLandmarker 세그멘테이션 마스크 활성화 + 실루엣 너비 추출 함수 | 완료 |
| W-7 | 실루엣 너비 기반 너비/둘레 측정 교체 (프론트+백엔드) | 완료 |
| W-8 | BMI 보정 계수 재캘리브레이션 (silhouette factor k=0.85~0.92) | 완료 |
| W-9 | GT 재벤치마크 (실루엣 기반 6세트 재측정) | 실기 필요 |

#### 구현 완료 항목 (코드)
- `webcam-baseline/app.js`: `outputSegmentationMasks`, 마스크 추출, `extractSilhouetteWidthAtY()`, `extractAllSilhouetteWidths()`, 캡처 파이프라인 연결, 페이로드 빌더, 사진 모드
- `webcam-baseline/app.js`: 실루엣 마스크 오버레이 (OffscreenCanvas, emerald 20%), 측정 밴드 수평선, 스켈레톤 간소화
- `webcam-baseline/app.js`: `pushMetricLog()`에 실루엣 메트릭 9개 필드 추가
- `contract_api/contracts.py`: `silhouette_shoulder_px`, `silhouette_waist_px`, `silhouette_chest_px`, `silhouette_hip_px`, `silhouette_mask_available`
- `contract_api/service.py`: 실루엣 우선 너비 로직, `bmi_circumference_factor_silhouette()`, `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS_SILHOUETTE`
- `contract_api/service.py`: depth ratio 교정 (shoulder 0.60, waist 0.71 / sil shoulder 0.58, waist 0.65)
- `contract_api/service.py`: `_lerp_bmi_factor()` 연속 선형 보간, `DEFAULT_BMI_CIRCUMFERENCE_FACTOR` 0.88
- `contract_api/tests/test_webcam_body_scale.py`: 실루엣 테스트 9건 + 상수 변경 반영 (총 59 passed)
- `scripts/analyze_silhouette_log.mjs`: 런타임 로그 실루엣 메트릭 분석 스크립트

---

## 4) Track S — 오프라인 사전 검증 (RPi4 + 웹캠, 센서 없음)

> **[오프라인 모드 계획]**
> 센서(HC-SR04, MPU6050)와 점퍼선이 미도착이므로 실제 GPIO 센서 테스트는 불가.
> 그러나 RPi4 + USB 웹캠은 보유하고 있으므로, **인프라 검증 + Mock 소프트웨어 테스트**를
> 선제 수행하여 센서 도착 즉시 실제 연동할 수 있는 상태를 만든다.

### 4-0. 전원 확보 방안

> **경고: 9V 배터리 → RPi4 USB-C 직결은 절대 금지 (보드 손상)**

| 방안 | 가용 여부 | 설명 |
|------|----------|------|
| **스마트폰 충전기 (5V 2A+)** + USB-C 케이블 | **권장 — 가장 현실적** | 대부분의 스마트폰 충전기가 5V 2~3A 출력. RPi4 공식 요구(5V 3A)보다 약간 낮을 수 있으나 경부하(센서 없이 웹캠만) 테스트에는 충분 |
| 노트북 USB-A/C 포트 + USB-C 케이블 | **가능 (제한적)** | USB 3.0 포트 기준 0.9A. 저전압 경고(⚡) 발생 가능. 웹캠 연결 시 전력 부족 우려 → 웹캠을 별도 전원 USB 허브에 연결하면 완화 |
| USB 보조 배터리 (5V 2A+) | **권장** | 이동식 전원, 2A 이상 출력 확인 필요 |
| 9V 배터리 + 스텝다운 레귤레이터 (LM7805) | 추가 부품 필요 | 9V→5V 변환. 레귤레이터, 방열판, 커패시터 필요. 출력 전류 1A 한계 → RPi4에는 부적절 |

**결론: 스마트폰 충전기(5V 2A+) + USB-C 케이블 조합이 가장 현실적.**
9V 배터리는 RPi4 전원으로 사용 불가.

### 4-1. Phase S-1: RPi4 부팅 + OS 검증

**목적**: RPi4 하드웨어 정상 동작 + 소프트웨어 스택 확인

```bash
# SSH 접속 (모니터 없이)
ssh pi@raspberrypi.local
# 또는 IP로 접속: ssh pi@<RPi4_IP>

# OS 확인
cat /etc/os-release
uname -m   # aarch64 (64-bit) 확인

# Python 확인
python3 --version   # 3.11+ 권장
pip3 --version

# 필수 패키지 설치
pip3 install fastapi uvicorn[standard] requests
```

**판정**: SSH 접속 성공 + Python3 동작 → PASS

### 4-2. Phase S-2: USB 웹캠 인식 + 프레임 캡처

**목적**: RPi4에서 USB 웹캠 정상 인식 및 프레임 획득 확인

```bash
# 웹캠 디바이스 확인
ls /dev/video*
# 기대: /dev/video0

# OpenCV 프레임 캡처 테스트
python3 -c "
import cv2
cap = cv2.VideoCapture(0)
ret, frame = cap.read()
print(f'Capture: {ret}, Shape: {frame.shape if ret else \"N/A\"}')
cap.release()
"
# 기대: Capture: True, Shape: (720, 1280, 3)

# 해상도/FPS 확인
python3 -c "
import cv2
cap = cv2.VideoCapture(0)
w = cap.get(cv2.CAP_PROP_FRAME_WIDTH)
h = cap.get(cv2.CAP_PROP_FRAME_HEIGHT)
fps = cap.get(cv2.CAP_PROP_FPS)
print(f'Resolution: {int(w)}x{int(h)}, FPS: {fps}')
cap.release()
"
```

**판정**: /dev/video0 존재 + 프레임 캡처 True + 720p 이상 → PASS

### 4-3. Phase S-3: sensor_server.py Mock 모드 전체 테스트

**목적**: 센서 없이 Mock 모드로 소프트웨어 스택 전체 검증 (틸트 보정 포함)

```bash
# 프로젝트 전송 (개발 PC → RPi4)
scp -r scripts/ contract_api/ pi@raspberrypi.local:~/sensor-station/

# RPi4에서 실행
ssh pi@raspberrypi.local
cd ~/sensor-station
```

#### S-3a. Mock 기본 모드 (틸트 0°)

```bash
python3 scripts/sensor_server.py --mock --port 8001

# 다른 터미널에서:
curl http://localhost:8001/health
# 기대: {"status":"ok","sensor_status":"OK","tilt_status":"OK"}

curl http://localhost:8001/sensor/distance
# 기대: {"ts_ms":...,"distance_mm":~1500,"quality":1.0,"status":"OK"}

curl http://localhost:8001/sensor/tilt
# 기대: {"tilt_deg":0.0,"status":"OK"}
```

#### S-3b. Mock 틸트 5° (cos(θ) 보정 확인)

```bash
python3 scripts/sensor_server.py --mock --mock-tilt-deg 5.0 --port 8001

curl http://localhost:8001/sensor/distance
# 기대: distance_mm ≈ 1494 (1500 × cos(5°) = 1494.3)

curl http://localhost:8001/sensor/tilt
# 기대: {"tilt_deg":5.0,"status":"OK"}
```

#### S-3c. Mock 틸트 20° (TILT_WARNING 확인)

```bash
python3 scripts/sensor_server.py --mock --mock-tilt-deg 20.0 --port 8001

curl http://localhost:8001/sensor/distance
# 기대: status="TILT_WARNING", distance_mm ≈ 1410

curl http://localhost:8001/sensor/tilt
# 기대: {"tilt_deg":20.0,"status":"TILT_WARNING"}
```

#### S-3d. 연속 폴링 안정성 (10회)

```bash
for i in $(seq 1 10); do
  curl -s http://localhost:8001/sensor/distance | python3 -c \
    "import sys,json; d=json.load(sys.stdin); print(f'{i:>2}: {d[\"distance_mm\"]}mm  q={d[\"quality\"]}  s={d[\"status\"]}')"
  sleep 0.12
done
# 기대: 10회 모두 정상 응답, status=OK
```

**판정**: S-3a~d 전체 정상 응답 → PASS

### 4-4. Phase S-4: contract_api 서버 RPi4 실행

**목적**: 신체 측정 API 서버가 RPi4에서 정상 기동되는지 확인

```bash
cd ~/sensor-station

# FastAPI 서버 기동
python3 -m uvicorn contract_api.main:app --host 0.0.0.0 --port 8000

# 다른 터미널에서 API 테스트
curl -X POST http://localhost:8000/api/v1/contracts/body-scale/measure \
  -H "Content-Type: application/json" \
  -d '{
    "contract_version": "v1",
    "sensor_state": {
      "ts_ms": 1234567890,
      "distance_mm": 1500,
      "quality": 1.0,
      "status": "OK"
    },
    "alignment_front": {
      "head_y_ratio": 0.25,
      "foot_y_ratio": 0.95,
      "body_span_ratio": 0.55,
      "pixel_height_px": 530,
      "shoulder_width_px": 180,
      "waist_width_px": 140,
      "stable_pass_count": 15,
      "ref_height_cm": 175
    }
  }'
# 기대: 200 OK + 측정 결과

# pytest 실행 (RPi4에서)
pip3 install pytest pydantic
python3 -m pytest contract_api/tests -q
# 기대: 50 passed
```

**판정**: API 200 OK + pytest 50 passed → PASS

### 4-5. Phase S-5: 네트워크 통합 (노트북 → RPi4)

**목적**: 매장 배치 시나리오 사전 검증 — 노트북 브라우저에서 RPi4 서버로 접속

```bash
# RPi4에서 두 서버 동시 기동
python3 scripts/sensor_server.py --mock --port 8001 &
python3 -m uvicorn contract_api.main:app --host 0.0.0.0 --port 8000 &

# RPi4 IP 확인
hostname -I
# 예: 192.168.1.100
```

```bash
# 노트북에서 RPi4로 API 호출
curl http://<RPi4_IP>:8001/sensor/distance
curl http://<RPi4_IP>:8001/sensor/tilt
curl http://<RPi4_IP>:8000/health
```

**판정**: 노트북에서 RPi4 엔드포인트 정상 응답 → PASS

### 4-6. Phase S-6: RPi4 성능 프로파일링

**목적**: 센서 서버 + API 서버 동시 구동 시 RPi4 리소스 여유 확인

```bash
# CPU/메모리 확인
top -bn1 | head -20

# CPU 온도
vcgencmd measure_temp
# 기대: <70°C (정상), >80°C → 방열 필요

# 센서 폴링 10Hz + API 동시 부하
python3 scripts/sensor_server.py --mock --port 8001 &
for i in $(seq 1 100); do
  curl -s http://localhost:8001/sensor/distance > /dev/null
done
echo "100 requests done"
vcgencmd measure_temp
```

**판정**: CPU <80%, 온도 <70°C, 100회 요청 정상 → PASS

---

## 5) 비범위 (Out of Scope — 센서/부품 도착 전)

| 항목 | 이유 |
|------|------|
| HC-SR04 실제 GPIO 연동 | 센서 + 점퍼선 미도착 |
| MPU6050 실제 I2C 연동 | IMU + 점퍼선 미도착 |
| 전압분배기 배선 (ECHO 5V→3.3V) | 저항 + 브레드보드 미확보 |
| Premium 등급 (±1cm) 실측 | 센서 기반 — 보류 |
| Depth Anything Base/Large on RPi4 | ONNX Runtime ARM 호환 확인 후 |
| SMPL-X 바디 모델 | Phase 4 — AR MVP 이후 |
| TRELLIS.2 3D 의류 생성 | Phase 4+ — 이후 |
| Neural Cloth Simulation | Phase 5 — 이후 |

---

## 6) 작업 순서 및 의존성

```
Step 1: Depth ONNX 실기 검증 ─────────────────────────────────────┐
        └─ WASM 로드 확인, depth_source, latency 기록              │
                                                                   ▼
Step 2: 감도 파라미터 튜닝 ─────────────────────────────────────────┐
        └─ 5회 측정 → 실패율 분석 → 파라미터 조정 → 재측정          │
           성공률 ≥80% 달성 확인                                    │
                                                                   ▼
Step 3: GT 벤치마크 실행 ───────────────────────────────────────────┐
        └─ 줄자 실측 + 시스템 측정 + MAE 리포트 생성                │
           최소 6세트, 목표 15세트                                  │
                                                                   ▼
Step 4: 1-step 전환 Go/No-Go ───────────────────────────────────────┐
        └─ depth MAE vs 고정 ratio MAE 비교                         │
           GO: 1-step 코드 전환                                     │
           NO-GO: 2-step 유지 + 근거 문서화                        │
                                                                   ▼
Step 5: AR 2D 오버레이 MVP ──────────────────────────────── (Go Gate 통과 후)
        └─ Three.js 렌더링 + TPS 워핑 + 사이즈 추천 UI
           병행 가능: 에셋 파이프라인 준비 (Step 1~4 진행 중에 착수)
```

---

## 7) 완료 기준 (DoD)

| 항목 | 트랙 | 기준 |
|------|------|------|
| Depth ONNX 실기 | W | `depth_source = "depth_anything_onnx"`, 양수 depth값 확인, latency 판정 기록 |
| 감도 파라미터 | W | 5회 연속 측정 성공률 ≥80% + 최종 파라미터 값 문서화 |
| GT 벤치마크 | W | 최소 6세트 MAE 리포트 생성, Standard 등급 판정 완료 |
| 1-step 판정 | W | Go/No-Go 결과 + 판정 근거 checklist.md에 기록 |
| AR MVP | W | 의류 1벌 이상 실시간 오버레이 + 30fps + 사이즈 추천 UI |
| RPi4 인프라 | S | RPi4 부팅 + 웹캠 + Mock 센서 서버 + API 서버 정상 동작 |
| Mock 틸트 보정 | S | --mock-tilt-deg 0°/5°/20° 정상 응답 + cos(θ) 보정 확인 |
| 네트워크 통합 | S | 노트북 → RPi4 API 호출 정상 |

---

## 8) Go Gate (AR 2D MVP 착수 조건)

- [x] P0 실기 검증 완료
- [x] `accuracy_grade` 리팩토링 완료 (50 passed)
- [x] Depth Anything ONNX 코드 통합 + 비동기 전환 완료
- [x] `foot_y_ratio` clamp 수정 완료
- [x] 캡처 루프 안정성 개선 완료 (timestamp, stableFrames, foot)
- [x] E2E API 호출 검증 완료
- [x] 정책 회귀 5항목 통과
- [x] 폐기 문서 아카이브 완료
- [ ] **Depth ONNX 실기 검증 완료 (latency 판정 기록)**
- [ ] **감도 파라미터 튜닝 완료 (성공률 ≥80%)**
- [ ] **GT 벤치마크 리포트 (최소 6세트)**
- [ ] **Standard 등급 달성 또는 보정 방향 확정**
- [ ] **1-step 전환 Go/No-Go 판정**

---

## 9) AR 2D MVP 이후 로드맵

### AR 고도화 (온라인, 센서 불필요)

- [ ] AR 2.5D: Depth Anything depth map 기반 깊이감/그림자 추가
- [ ] 실시간 포즈 추종: pose-dependent 워핑 (자세 변화 시 의류 자연스러운 추종)
- [ ] 멀티 의류 지원 (여러 의류 전환)
- [ ] 사이즈 추천 UI 고도화 (브랜드별 사이즈 차트 연동)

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

## 10) 주요 파일 위치

| 파일 | 역할 |
|------|------|
| `webcam-baseline/app.js` | 프론트엔드 전체 (캡처, 게이트, Depth, API 호출) |
| `contract_api/contracts.py` | Pydantic 스키마 계약 |
| `contract_api/service.py` | 신체 측정 로직 |
| `contract_api/main.py` | FastAPI 엔드포인트 |
| `scripts/gt_benchmark.py` | MAE 산출 스크립트 (`--grade` 지원) |
| `docs/ar-overlay-research.md` | AR 오버레이 기술 사전 조사 |
| `scripts/sensor_server.py` | 센서 HTTP 서버 (HC-SR04 + MPU6050 틸트 보정) |
| `scripts/hcsr04_benchmark.py` | HC-SR04 벤치마크 |
| `docs/sensor-station-wiring-test-guide.md` | 센서 스테이션 배선도 + 테스트 가이드 |
| `docs/history.md` | 작업 이력 전체 |
