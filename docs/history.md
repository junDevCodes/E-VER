# 작업 이력 (프로젝트 전체 — 2026-03-06 병합)

## 1) 문서 목적

이 문서는 전처리 라인과 SwiftTry 추론 연동 경계를 기준으로, 지금까지 확정된 사항과 최근 완료 작업(Day6~8 BodyScale 확장 구현), 현재 착수 작업(운영 검증 스프린트: 실측 증적/원인 추적/임계값 튜닝)의 맥락을 한 번에 공유하기 위한 시방서형 정리본이다.

## 2) 기준 문서

- 서비스 전체 기술 기획: `virtual-tryon-planning.md`
- 전처리 기획(노트북 웹캠 기준): `planning.md`
- SwiftTry 연동 인터페이스: `SWIFTTRY_API_SPEC.md`
- 단계별 실행 계획(최신): `plan.md`
- Day 2~3 인계용 캡처 상태/로그 계약: `docs/reference/day1-capture/capture-log-interface-day2-day3.md`
- Day2 구현/검증 기준 리포트: `docs/archive/day2-2026-02-27/reports/day2-quality-gate-implementation-2026-02-27.md`

## 3) 현재까지 확정된 핵심 결정

### A. 클라이언트 입력 정책

- 포즈 게이트 이전 입력은 노트북 웹캠 기준 720p, 브라우저 실행
- 공식 지원 브라우저는 Chrome/Edge Desktop
- 원본 웹캠 프레임 영구 저장 금지

### B. 전처리 정책

- 게이트 임계값 고정: `N=10`, `kp>=0.60`, `motion<0.015`, `luma 60~200`, `blur>=80`
- 폴백 규칙 고정: `R1~R4` 중 2개 이상 hit 시 fallback
- 계약 고정: `contract_version="v1"`, mismatch 시 `SCHEMA_MISMATCH`

### C. SwiftTry 연동 경계

- 추론 입력은 파일 시스템 계약으로 고정
  - `videos/{id}.mp4`
  - `videos_masked/{id}.mp4`
  - `videos_mask/{id}.mp4`
  - `videos_dwpose/{id}.mp4`
  - `test_pairs.txt`
- `read_frames()` 제약으로 MP4 경로 기반만 허용
- 추론 안정화 필수 패치: `REPAINT_BINARIZE=True`, `MASK_RESIZE_NEAREST=True`
- 추론 결과 30fps 고정 이슈 대응: 원본 FPS re-encode 필요

### D. BodyScale(신체 거리/크기) 정책

- 운영은 **센서 우선 Track S + 웹캠 베타 Track W** 이중 트랙으로 고정
- Track S: RPi4 GPIO 직결 HC-SR04 거리센서 우선 적용 (STM32 MCU 제거 — pigpio DMA 정밀도 충분)
- Track S 거리 유효 범위는 `1200~3000mm`, 타임아웃 `<=1000ms` 고정, 범위 이탈 시 즉시 실패 처리
- Track W: `scale_cm_per_px = ref_height_cm / pixel_height_px` 기반 Mode A(실시간)/Mode B(사진 업로드) 병행
- Track W 진입 게이트는 `head<=40%`, `foot>=92%`, `body_span>=50%`, `N=15` 연속 통과로 고정
- 실패 코드 체계는 `BODY_OUT_OF_FRAME`, `DISTANCE_SENSOR_UNAVAILABLE`, `DISTANCE_OUT_OF_RANGE`, `BODY_SCALE_LOW_CONFIDENCE`, `NOT_MEASURABLE`로 운영 고정

## 4) 현재 착수 작업의 위치

현재 작업은 `plan.md` 기준으로 Phase 2 Day 6~8 구현 완료 이후 운영 검증 스프린트 구간에 해당하며, 전체 파이프라인에서 다음 위치를 담당한다.

```
웹캠 권한/캡처 안정화 (완료)
  -> MediaPipe Pose + 품질 게이트 (완료)
  -> FastAPI 계약 검증 계층 (완료)
  -> BodyScale 측정 계층(센서 트랙 + 웹캠 베타 트랙) (구현 완료)
  -> 운영 검증(실측 증적/±1% 판정/422 원인 추적) (현재)
  -> (다음) 의류 캐시 + 폴백 엔진 통합
  -> (다음) SwiftTry 경계 아티팩트 생성
  -> (다음) tryon_video 연동 리허설
```

즉, 지금 단계는 구현 완료된 측정 체계를 운영 관점으로 검증하는 단계이며, 센서 트랙 안정화(실장비 재연결/복구 검증)와 ±1% 판정 자동화, 422 원인 통계를 병행해 Day9~12 진입 리스크를 줄이는 단계다.

## 5) 이번 작업 시 구현 원칙

- 권한 실패/디바이스 예외를 정상 플로우와 동일한 중요도로 처리
- 상태 전이는 단순하고 복구 가능하게 설계(ready, running, error, retry)
- 계측값(FPS/드롭률)을 나중 단계의 성능 기준선으로 재사용 가능하게 수집
- 계측 공백(STALL)과 실제 프레임 드롭을 분리해 오판 가능성을 낮춤
- 개인정보 정책 위반 소지가 있는 저장 로직을 사전에 차단
- 센서 타임스탬프와 카메라 프레임 타임스탬프를 분리 기록해 동기화 오판을 줄인다

## 6) 인터페이스/산출물 계약 (이번 단계)

- 입력:
  - 웹캠 포즈/정렬 결과(머리/발 위치, 픽셀 신장, 어깨/골반 픽셀 폭)
  - 외부 센서 스트림(`ts_ms`, `distance_mm`, `quality`, `status`) 또는 웹캠 베타 스케일 입력
- 출력:
  - `BodyScaleMeasurementV1`(센서 트랙) / `WebcamBodyScaleMeasurementV1`(웹캠 베타) 통과/실패 결과
  - 실패 시 표준 실패 코드(`BODY_OUT_OF_FRAME`, `DISTANCE_SENSOR_UNAVAILABLE`, `DISTANCE_OUT_OF_RANGE`, `BODY_SCALE_LOW_CONFIDENCE`, `NOT_MEASURABLE`) 또는 `SCHEMA_MISMATCH`
  - 통과 시 다음 단계 전달용 표준 객체(거리/추정 신장/신뢰도/어깨-허리 너비·둘레)
- 비고: 본 단계에서도 원본 웹캠 프레임 영구 저장 금지 정책은 유지한다.

## 7) 위험요소와 대응

- 카메라-센서 축 불일치 -> 설치 가이드(높이/각도/거리) 표준화 + 초기 보정 절차 고정
- 센서 노이즈/드롭 -> 품질 플래그 기반 샘플 필터 + 타임아웃/재연결 처리
- 프레임 정렬 오탐 -> `N=15` 연속 통과와 머리/발 동시 조건 적용
- 허리 직접 관측 한계(전면 2D) -> `waist_dist_px`를 골반 proxy로 명시하고 리포트/라벨 동기화
- 측정 계약 드리프트 -> `BodyScaleMeasurementV1` 단일 소스 + fixture 회귀 테스트 고정

## 8) 완료 후 다음 연결 작업

- Day 9~10: 의류 캐시 계층 통합(`garment_id+image_hash+seg_model_version`)
- Day 11~12: `R1~R4` 폴백 엔진 통합 및 `rule_hits` 연계
- Day 13+: SwiftTry 경계 아티팩트 E2E 및 `tryon_video()` 리허설

## 9) 최신 실측 기준선 (2026-02-26)

- 10분 런 요약: 평균 FPS `30.04`, 최소 `26`, 최대 `32`
- 해상도: `1280x720` 단일 유지
- 드롭률: 평균 `14.53%`, 최대 `54.37%`
- 메모리(Heap): 평균 `4.5MB`, 최대 `5.3MB` (급증/누수 징후는 뚜렷하지 않음)
- 세부 리포트: `docs/archive/day1-2026-02-26/reports/capture-10min-run-result-2026-02-26.md`
- 원인 분리 분석: 장시간 공백(`>2s`) 추정 `17회`, 최대 `81,391ms` (`docs/archive/day1-2026-02-26/reports/capture-droprate-stall-analysis-2026-02-26.md`)
- v2 export 실측(동일일 추가 런): `windowFps` 평균 `29.99`, `windowDropRate` 평균 `0.71%`/최대 `21.95%`, 최종 `cumulativeDropRate` `0.84%`, `STALL` `5회`, `TRACKS_STOPPED` `1회` (`docs/archive/day1-2026-02-26/reports/capture-10min-run-result-2026-02-26-v2-export.md`)
- v2 export 실측(Edge): `windowFps` 평균 `29.98`, `windowDropRate` 평균 `0.32%`/최대 `13.33%`, 최종 `cumulativeDropRate` `0.32%`, `STALL` `2회`, `TRACKS_STOPPED` `1회` (`docs/archive/day1-2026-02-26/reports/capture-10min-run-result-2026-02-26-v2-export-edge.md`)
- 예외/복구 리포트 초안 추가: 시나리오 매트릭스 + STALL/inferred 분류 기준 정리 (`docs/archive/day1-2026-02-26/reports/capture-exception-recovery-validation-2026-02-26.md`)
- 계측 보강 반영: `VISIBILITY_PAUSED/RESUMED`, `STREAM_RECOVERED/FAILED`, 권한/재시도 추적 이벤트(`CAMERA_REQUEST_*`, `RETRY_REQUESTED`), export 환경 메타(`browserLabel`, `userAgent`) 추가 (`webcam-baseline/app.js`, `webcam-baseline/summarize-log.mjs`)
- 사용자 실측 가이드 추가: 권한 거부/탭 복귀 시나리오 재현 절차와 공유 포맷 정리 (`docs/archive/day1-2026-02-26/reports/day1-close-test-guide.md`)
- 사용자 공유 재요약 반영: 과거 v2 로그 2건에서 `scenario flags`가 모두 `false/false`로 확인되어, 예외/복구 DoD 증적은 신규 로그 확보가 필요함 (`docs/archive/day1-2026-02-26/reports/capture-exception-recovery-validation-2026-02-26.md`)
- 사용자 공유 오류 로그 반영: Chrome/Edge 모두 `INIT -> PERMISSION_DENIED`(요청 시작 1, 실패 1) 확인, 재시도 성공/탭 복귀 증적은 아직 미확보 (`docs/archive/day1-2026-02-26/logs/error_chrome.json`, `docs/archive/day1-2026-02-26/logs/error_edge.json`)
- 사용자 테스트 이슈 대응: 권한 거부 후 재시도 시 팝업 재노출 한계 안내 문구 강화 + 새로고침 로그 복원(`sessionStorage`) + `VISIBILITY_STATE_CHANGED` 디버그 이벤트 추가 (`webcam-baseline/app.js`, `webcam-baseline/summarize-log.mjs`)
- 사용자 최종 시나리오 로그 반영: 권한 거부->재시도 성공(`permissionRetryRecovered=true`) 및 탭 비활성화->복귀(`visibilityRecoveryObserved=true`)를 Chrome 로그에서 확인 (`docs/archive/day1-2026-02-26/logs/sceanario_A_permission_denied_chrome.json`, `docs/archive/day1-2026-02-26/logs/sceanario_B_visibility_pause_chrome.json`)
- 매트릭스 대칭 보강 완료: Edge에서도 시나리오 A/B를 동일하게 재현(`permissionRetryRecovered=true`, `visibilityRecoveryObserved=true`) (`docs/archive/day1-2026-02-26/logs/sceanario_A_permission_denied_edge.json`, `docs/archive/day1-2026-02-26/logs/sceanario_B_visibility_pause_edge.json`)
- Day1 산출물 정리 완료: 보고서/로그를 `docs/archive/day1-2026-02-26/{reports,logs}`로 이관, Day2 참조 문서는 `docs/reference/day1-capture/`로 분리
- Day2 1차 구현 반영: `webcam-baseline/app.js`에 MediaPipe Pose 루프, `kp/motion/luma/blur` 계산, `N=10` 게이트, reject code(`LOW_LIGHT`, `MOTION_BLUR`, `UNSTABLE_POSE`) UI/로그 연동 추가
- gate pass 트리거 경로 반영: `quality-gate-pass` 커스텀 이벤트 + `window.onQualityGatePass` 훅(mock 포함) 추가, `TRIGGER_FIRED` 이벤트 로깅
- 로그 계약 확장: export 스키마 `capture-runtime-v3` 적용 및 `summarize-log.mjs`에 품질/게이트 통계 출력 추가 (`POSE_INIT_*`, `GATE_*`, `TRIGGER_*` 집계)
- Day2 아카이브 생성: `docs/archive/day2-2026-02-27/` 구조 및 구현 리포트 초안 작성 (`reports/day2-quality-gate-implementation-2026-02-27.md`)
- Chrome 1차 실측 반영: 시나리오1(pass+trigger), 시나리오4(`UNSTABLE_POSE`)는 통과, 시나리오2/3(`LOW_LIGHT`/`MOTION_BLUR`)는 미통과 (`docs/archive/day2-2026-02-27/logs/day2_chrome_s*.json`)
- 원인 분석 반영: gate pass 이후 상태가 latch되어 임계 이탈 후에도 reject로 복귀하지 않는 문제 확인
- 보정 패치 반영: gate 연속 평가 복귀 로직 추가(임계 이탈 시 `pass -> reject` 전환), reject 우선순위 `LOW_LIGHT > MOTION_BLUR > UNSTABLE_POSE`로 조정
- 추가 보정 반영: pose 미검출 프레임의 기본 `motionPass` 값을 `true`로 수정해, `kp=0`/포즈 미검출 구간이 `MOTION_BLUR`로 오판정되던 문제를 제거
- Chrome 재검증 로그 반영: `error_s2_s3_log.json`에서 `LOW_LIGHT`/`MOTION_BLUR` 재현 및 최신 구간 `UNSTABLE_POSE` 판정 정상화 확인 (`docs/archive/day2-2026-02-27/logs/error_s2_s3_log.json`)
- Day2 브라우저 매트릭스 완료: Chrome/Edge 시나리오 1~4 로그 확보 및 스모크 충족 (`docs/archive/day2-2026-02-27/logs/day2_chrome_s{1..4}_*.json`, `docs/archive/day2-2026-02-27/logs/day2_edge_s{1..4}_*.json`)
- DoD 확정: pass+trigger, 실패코드 3종, Chrome/Edge 스모크 모두 충족
- Day2 종료 인계 반영: Day4~5 착수용 계약 스키마/검증 체크리스트를 `docs/task.md`, `docs/checklist.md`에 추가
- Day4~5 계획 문서 동기화: `docs/task.md`, `docs/history.md`, `docs/checklist.md`, `plan.md`를 계약 계층 기준으로 갱신
- Day4~5 계약 계층 구현 반영: `contract_api/`에 FastAPI + Pydantic 검증 계층 추가(`CaptureQualityResultV1`, `FallbackDecisionV1`, `PreprocessBundleV1`)
- fail-fast 규약 고정: 검증 실패 응답을 `SCHEMA_MISMATCH` 단일 코드(`code/message/details`)로 통합
- Day2 정상 로그 fixture 8건 변환 반영: Chrome/Edge 시나리오 1~4를 `CaptureQualityResultV1` 정상 fixture로 등록 (`docs/archive/day4-2026-02-27/fixtures/valid/capture_quality/`)
- 실패 fixture 매트릭스 반영: 누락/타입/enum/버전/상호일관성 실패 케이스와 fallback/preprocess 실패 케이스를 분리 관리 (`docs/archive/day4-2026-02-27/fixtures/invalid/`)
- Day4~5 검증 완료: `python -m pytest contract_api/tests -q` 실행 결과 `7 passed`, 결과표를 아카이브에 기록 (`docs/archive/day4-2026-02-27/logs/contract-validation-matrix-2026-02-27.md`)
- Day4~5 리포트/인덱스 반영: `docs/archive/day4-2026-02-27/reports/day4-day5-fastapi-contract-validation-2026-02-27.md`, `docs/archive/day4-2026-02-27/README.md` 추가
- Day6~8 신규 계획 반영: BodyScale 측정 계층(웹캠 상/하단 정렬 + 외부 거리센서 융합) 작업 정의를 `plan.md`, `docs/task.md`, `docs/checklist.md`에 동기화
- 하드웨어 전략 변경: STM32 MCU 제거, RPi4 GPIO 직결로 HC-SR04/QMC5883 제어 (sensor_server.py 이미 구현 완료)
- Day6 1차 계약 구현 반영: `BodyScaleInputV1`, `BodyScaleMeasurementV1` 스키마와 실패 코드 4종(`BODY_OUT_OF_FRAME`, `DISTANCE_SENSOR_UNAVAILABLE`, `DISTANCE_OUT_OF_RANGE`, `BODY_SCALE_LOW_CONFIDENCE`)을 `contract_api/contracts.py`에 추가
- BodyScale 추정/분기 로직 반영: 정렬 게이트(`8%`, `N=15`), 센서 타임아웃(`<=1000ms`), 거리 범위(`1200~3000mm`), 신뢰도 임계(`0.70`)를 `contract_api/service.py`에 고정
- BodyScale API 반영: `POST /api/v1/contracts/body-scale/measure`, `POST /api/v1/contracts/body-scale/validate` 엔드포인트 추가(`contract_api/main.py`)
- Day6 fixture 매트릭스 반영: 정상/실패 입력 fixture 5건 + 측정 객체 fixture(정상 1, 스키마 실패 1) 추가 (`docs/archive/day6-2026-03-02/fixtures/`)
- Day6 검증 완료: `python -m pytest contract_api/tests -q` 실행 결과 `10 passed`, 결과표/리포트를 아카이브에 기록 (`docs/archive/day6-2026-03-02/logs/body-scale-validation-matrix-2026-03-02.md`, `docs/archive/day6-2026-03-02/reports/day6-day8-body-scale-measurement-2026-03-02.md`)
- 웹캠 베타 트랙 구현 반영 (RPi4 센서 미연결 시 대체 경로): `WebcamBodyScaleInputV1`, `WebcamBodyScaleMeasurementV1` 스키마 추가, `POST /api/v1/contracts/body-scale/webcam-measure` 엔드포인트 추가
- pinhole 역산 수식 고정: `assumed_distance_mm=3000mm` (3m 기준 사용자 요청)
- `ref_height_cm` 보정 로직 버그 수정: `focal_px = ref*10*px/dist` 오류 → `focal_px = dist*px/(ref*10)` 정정, `pytest` 18 passed 확인
- 프론트엔드 반영: framing overlay(주황/초록 밀도 피드백), BodyScale 베타 결과 패널, 실제 키 입력란, API 자동 호출 연동 (`webcam-baseline/index.html`, `webcam-baseline/styles.css`, `webcam-baseline/app.js`)
- 센서 연결 후 전환 가이드: `BODY_SCALE_BETA.ASSUMED_DISTANCE_MM`를 RPi4 HC-SR04 실측값으로 교체 + `/body-scale/measure` 경로 전환으로 센서 연결 즉시 통합 가능
- 프레임 게이트 리설계 모티브 확인: h_cam=1200mm tilt=0° 환경에서 top 8% 머리 게이트의 수학적 통과 불가 증명
  - `angle_to_head = arctan((1200 - 1700) / 3000) = -9.46°`, FoV_v=50° 가정 시 head_y_ratio ≈ 0.31
  - 신규 게이트 설계: head ≤40%, foot ≥92%, body span ≥50%, N≥15
  - 변경 대상: `contracts.py`, `service.py`, `app.js`, `index.html`, `styles.css`, 테스트 fixture
  - 구현 계획서: `docs/webcam-calibration-plan.md`, artifact `implementation_plan.md`


## 10) 바로 다음 작업 정의

- 작업명: BodyScale ±1% 운영 검증 스프린트(실측 증적/판정 자동화 중심)
- 핵심 목표: 구현 완료된 측정 파이프라인의 운영 적합성을 실측 로그로 증명하고, Day9~12 착수 기준을 고정한다.
- 병행 목표: 센서 트랙(RPi4 GPIO HC-SR04) 실장비 폴링 안정성/복구 시나리오를 운영 기준으로 검증한다.
- 진행 현황: Day1~Day8 구현 단계 완료, 현재 환경 매트릭스 수집/±1% 판정/422 원인 집계 진행 중
- 잔여 검증 목표: `all_parts` ±1% 판정표, `NOT_MEASURABLE` 정합성, 422 Top-N 원인 분석, strict 튜닝 후보 정리
- Day9~12 진입 조건: 최소 표본 수(`20/20/10`) + 정책 회귀(원본 저장 0건/TTL 24h/fail-fast) 통과
- 세부 계획 문서: `docs/task.md`

---

## 11) focal_px 실측 오차 분석 및 보정 계획 (2026-03-03)

### 실측 결과 요약

- 환경: h_cam=1200mm, d=3000mm, tilt≈0°, assumed_distance_mm=3000, DEFAULT_FOCAL_PX=1000
- 실제 신장: 176 cm / ref 없는 측정값: 158.85 cm / **오차: -17.15 cm**
- 원인: `DEFAULT_FOCAL_PX=1000`(가정) vs 실제 focal_px ≈ 903
  ```
  focal_px_real = (3000 × 529.5) / (176 × 10) = 903 px
  ```

### 오차 성격

- **준-고정**: 같은 카메라·해상도·거리에서는 동일 오차 반복
- **환경 변화 시 가변**: 다른 카메라·zoom·해상도·거리에서 재보정 필요

### 현재 ref_height_cm 구조 문제

현재 `service.py` 구현:
```python
focal_px_corrected = (distance_mm × pixel_height_px) / (ref_height_cm × 10)
height_cm = (distance_mm × pixel_height_px) / focal_px_corrected / 10
           = ref_height_cm  # 항등식 → ref 그대로 반환, 측정 무의미
```

### 보정 계획: Phase 1 + Phase 2

**Phase 1 — 정적 보정 (즉시)**
- `app.js` `DEFAULT_FOCAL_PX: 1000` → `903`
- ref 없이도 약 ±1~2cm 수준으로 오차 감소 예상

**Phase 2 — 세션 내 동적 보정 (단기)**
- ref 입력 시 `calibrated_focal_px`를 역산하여 `bodyScaleBetaState`에 저장
- 이후 API 호출 시 `calibration.focal_px`에 보정값 전달 (기존 `DEFAULT_FOCAL_PX` 대신)
- 변경 파일: `app.js` (상태 저장/payload 교체), `service.py` (focal_px 우선순위 수정)

### 구현 완료 기록 (2026-03-03)

- **Phase 1**: `contracts.py` `WEBCAM_BETA_DEFAULT_FOCAL_PX` 상수 및 `app.js` `BODY_SCALE_BETA.DEFAULT_FOCAL_PX: 1000.0 → 903.0` 변경
  - 이론적 보정 효과: 실측 환경(176cm, px=529.5, d=3000mm)에서 -17.15cm → ±0.1cm 수준
- **Phase 2**:
  - `contracts.py` `WebcamBodyScaleMetaV1`에 `focal_px_calibrated: float | None` 필드 추가
  - `service.py` `derive_webcam_body_scale_measurement()` — ref_height_cm 있을 때 `focal_px_calibrated = round(focal_px_used, 2)` 응답에 포함
  - `app.js` `bodyScaleBetaState`에 `calibratedFocalPx: null` 추가
  - `app.js` `triggerBodyScaleMeasurement()` — payload `focal_px`를 `calibratedFocalPx ?? DEFAULT_FOCAL_PX` 로 교체
  - `app.js` API 응답 처리 — `focal_px_calibrated` 수신 시 `bodyScaleBetaState.calibratedFocalPx`에 저장 + UI 피드백 + `refHeightCm=null` 초기화(항등식 방지)
- **테스트**: `TestFocalPxCalibrated` 클래스 3건 추가 → `pytest 25 passed` 확인
- **동작 시나리오**:
  1. 최초 측정: `DEFAULT_FOCAL_PX=903` 사용 → 오차 ±1~2cm 예상
  2. 실제 키 입력(ref=176) → 서버 역산 `focal_px_calibrated≈903.12` 응답 → 세션 저장
  3. 이후 측정: `calibratedFocalPx=903.12` 사용 → 오차 ±0.1cm 이내 예상

---

## 12) 신체 치수 측정 아키텍처 전면 재설계 결정 (2026-03-03)

### 배경 및 의사결정

focal_px Phase 1+2로 키 오차를 ±2cm 이내로 줄였으나, 구조적 한계 확인:
- `assumed_distance_mm=3000` 가정은 사용자마다 촬영 거리가 달라 재보정이 필요
- 사용자가 실시간으로 전신 촬영을 해야 한다는 UX 불편 존재
- 가슴·허리·엉덩이 둘레는 2D 정면 너비만으로 계산 불가 (측면 깊이 미확보)

### 핵심 결정: pinhole 방식 폐기 → 키 기반 스케일 팩터 방식 채택

```
[구] height_cm = assumed_distance_mm × pixel_height_px / focal_px / 10
     → assumed_distance, focal_px 모두 가정값 → 오차 근원

[신] scale_cm_per_px = ref_height_cm / pixel_height_px
     → 키 1개만 알면 pixel → cm 완전 확정
     → 모든 신체 부위 치수 = 픽셀 거리 × scale
```

### 측정 모드 분기 결정

| 모드 | 입력 | 방법 |
|---|---|---|
| **Mode A** | 키(필수) + 체중(선택) | 실시간 웹캠 영상, 전신 프레이밍 게이트 |
| **Mode B** | 키(필수) + 체중(선택) | 전신 사진 업로드, MediaPipe IMAGE 모드 |

- 두 모드 모두 동일한 `computeScaleCmPerPx()` 로직 사용
- Mode B로 "지금 이 자리에서 서야 한다"는 불편 해소 가능

### 키 미입력 시 폴백 (3-Path)

| Path | 방법 | 예상 오차 | Confidence |
|---|---|---|---|
| A | 사용자 키 입력 | ≈ 0 | 1.00 |
| B | MediaPipe world landmarks (Hip 중심 3D 미터 좌표) | ±3~5 cm | 0.75 |
| C | pinhole 보조 (assumed 2m, focal 903px) | ±8~15 cm | 0.40 |

- Path B 핵심: `worldLandmarks`는 Hip 중심 기준 미터 단위 3D 좌표 → nose.y ~ foot.y 차이로 키 역산, 거리/focal 불필요
- Path C: assumed_distance를 고정값이 아닌 UX 가이드(1.5~2.5m 중간값 2m)로 사용

### 체중 입력 결정

- 체형 직접 입력: ❌ (주관적, 부정확)
- **체중(kg) 선택 입력: ✅**
  - BMI = weight / (height/100)² 계산
  - BMI 구간별 보정 계수(0.70~0.95)로 둘레 추정 정확도 향상
  - 미입력 시 표준 계수(0.80) 사용, 둘레 항목에 `low_confidence` 표시

### 변경 파일 목록

| 파일 | 변경 내용 |
|---|---|
| `contract_api/contracts.py` | `WebcamBodyScaleCalibrationV1`, `WebcamBodyScaleEstimateV1`, `WebcamBodyScaleMetaV1` 필드 재정의 |
| `contract_api/service.py` | `derive_webcam_body_scale_measurement()` pinhole 제거 → 3-Path, `_compute_webcam_confidence()` 재정의 |
| `webcam-baseline/app.js` | `BODY_SCALE_BETA` 상수 교체, `computeScaleCmPerPx()` / `estimateHeightFromWorldLandmarks()` 추가, Mode B 함수 추가 |
| `webcam-baseline/index.html` | 모드 탭 UI, 파일 업로드 input, 키·체중 입력 필드 |
| `contract_api/tests/test_webcam_body_scale.py` | fixture 전면 교체 (focal_px → scale_source 기반) |

### 폐기 항목

- `focal_px: float` — contracts, service, app.js 모두 제거
- `assumed_distance_mm: int` (필수 필드) — Path C 선택 필드로 축소
- `calibratedFocalPx` — bodyScaleBetaState에서 제거
- `WEBCAM_BETA_DEFAULT_FOCAL_PX = 1000.0` 상수 제거 (`FALLBACK_FOCAL_PX`로 대체)

---

## 13) 어깨/허리 너비 및 타원 모델 기반 둘레 추정 결정 (2026-03-03)

### 배경 및 의사결정

- 키 기반 스케일 팩터(`scale_cm_per_px`) 도입이 완료됨에 따라 픽셀 단위를 물리적 단위(cm)로 변환할 수 있는 확실한 기반이 마련됨.
- 신체 치수 측정의 본 목적(가상 피팅 의류 추천)을 위해 어깨 너비, 허리 너비, 그리고 이를 응용한 둘레 추정의 필요성이 대두됨.

### 핵심 결정: MediaPipe 랜드마크 기반 너비 변환 + 타원 둘레 추정 모델 결합

- **웹캠의 한계(단면 정보) 극복**: 픽셀 유클리드 거리에 획득한 스케일을 곱해 정면 너비(Width)를 측정하고, 일반적인 인체 비율(Depth Ratio) 상수를 활용해 단축을 결정하는 **타원 모델 둘레 근사식**을 적용한다.
- **체중 입력 추가 활용**: BMI 계산 결과에 따른 보정 계수(`bmi_circumference_factor`)를 최종 산출물(둘레)에 곱해 편차를 줄이고 신뢰도를 높인다.

### 세부 작업 계획 (다음 스텝)
1. **API 스키마 확장 (`contracts.py`)**: `shoulder_dist_px`, `waist_dist_px`(골반 폭 proxy) 입력 파라미터 및 `*_width_cm`, `*_circumference_cm` 응답 필드 추가
2. **백엔드 측정 로직 추가 (`service.py`)**: 타원 근사 로직 및 BMI 보정 수식 통합
3. **프론트엔드 연동 (`app.js`, `index.html`)**: MediaPipe에서 11·12(어깨), 23·24(허리/골반 proxy) 좌표 간 픽셀 거리 계산 후 반영하고 UI 패널에 출력
4. **테스트 검증 (`test_webcam_body_scale.py`)**: Mock 픽셀 데이터를 활용한 수식 오류 점검

### 구현 완료 기록 (2026-03-03)

- `contracts.py`:
  - `WebcamBodyScaleAlignmentInputV1`에 `shoulder_dist_px`, `waist_dist_px` 추가
  - `WebcamBodyScaleEstimateV1`에 `shoulder/waist width` 및 `shoulder/waist circumference` 필드 추가
- `service.py`:
  - `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS`(어깨 `0.65`, 허리 `0.75`) 상수 추가
  - `_estimate_ellipse_circumference(width_cm, depth_ratio, bmi_factor)` 구현 (Ramanujan 근사)
  - `derive_webcam_body_scale_measurement()`에서 `dist_px * scale_cm_per_px` 기반 너비 계산 + BMI 보정 둘레 산출
- `webcam-baseline/app.js`:
  - 랜드마크 매핑 추가: 어깨 `[11, 12]`, 허리 proxy(골반) `[23, 24]`
  - Mode A/B 모두 유클리드 픽셀 거리 추출 후 API payload(`alignment`)에 `shoulder_dist_px`, `waist_dist_px` 포함
  - API 응답의 너비/둘레 필드를 UI에 바인딩하도록 렌더링 함수 추가
- `webcam-baseline/index.html`:
  - `bodyscale-metrics`에 "어깨 너비/둘레", "허리(골반 proxy) 너비/둘레" 표시 영역 추가
- `test_webcam_body_scale.py`:
  - fixture에 `shoulder_dist_px`, `waist_dist_px` 기본 주입
  - 너비 환산식, 타원 둘레 + BMI 보정식, 무체중 기본계수(0.80), 거리 미주입(null) 케이스 단위 테스트 추가
- 검증:
  - `python -m pytest contract_api/tests -q` 실행 결과 `38 passed`

---

## 14) BodyScale 로그 안정화 + 길이 측정 확장 반영 (2026-03-03)

### 로그 이상 분석 결과

- 대상 로그(`docs/archive/day6-2026-03-02/logs/body_measure_matrix_log.json`)에서 아래 이슈를 확인:
  - `SESSION_RESTORED` 다중 발생으로 과거 세션 로그가 혼재
  - `BODYSCALE_BETA_MEASURED` payload 구/신 필드 혼재
  - 포즈 미검출 구간에서 stale 상태 측정 가능성
  - 측정 이벤트에 너비/둘레 필드 미기록
- 분석 리포트 작성:
  - `docs/archive/day6-2026-03-02/reports/body-measure-log-audit-2026-03-03.md`

### 런타임 안정화 반영

- `webcam-baseline/app.js`
  - 로그 스키마 `capture-runtime-v4`로 상향
  - 세션 복원 기본 비활성(`ENABLE_SESSION_LOG_RESTORE=false`)
  - 포즈 미검출/landmarker 미준비 시 BodyScale tracking state 즉시 reset
  - 랜드마크 freshness 임계(`LANDMARK_STALE_TIMEOUT_MS`) 도입
  - 측정 성공 후 `refHeightCm` 자동 초기화 제거
  - `BODYSCALE_BETA_MEASURED` 이벤트 payload v2 확장(치수/정렬 스냅샷 포함)

### 신체 길이 측정 확장 반영

- `contract_api/contracts.py`
  - 입력(`WebcamBodyScaleAlignmentInputV1`)에 상완/전완/허벅지/하퇴/몸통/인심 px 필드 추가
  - 출력(`WebcamBodyScaleEstimateV1`)에 팔/다리/몸통/인심 cm 필드 추가
  - `WebcamBodyScaleInputV1.measurement_mode`(`live`/`photo`) 추가
- `contract_api/service.py`
  - `dist_px * scale_cm_per_px` 기반으로 limb/torso/inseam 길이 계산
  - 파생치(`arm_length`, `leg_length`, `torso_length`, `inseam_length`) 추가
- `contract_api/main.py`
  - `measurement_mode`를 `derive_webcam_body_scale_measurement()`로 전달
- `webcam-baseline/app.js`, `webcam-baseline/index.html`
  - Mode A/B에서 limb/torso/inseam px 추출 및 payload 반영
  - UI에 좌/우 팔 길이, 좌/우 다리 길이, 몸통 길이, 인심 길이 노출

### 테스트 반영

- `contract_api/tests/test_webcam_body_scale.py`
  - limb/torso/inseam fixture 추가
  - 길이 파생식 단위 테스트 추가
  - `measurement_mode=photo` 반영 테스트 추가
- 결과:
  - `python -m pytest contract_api/tests -q` -> `40 passed`

---

## 15) Depth-Anything 적용 가능성 검토 (2026-03-03)

- 검토 대상: `Depth-Anything-V2-Metric-Outdoor-Large-hf` (335.3M, F32)
- 판단:
  - Large 모델의 브라우저 실시간 직접 적용은 현재 기준 No-Go(성능/메모리/지연 리스크)
  - 본선은 기존 2D 키 기반 측정을 유지하고, Depth는 보조 경로로 단계 도입
- 산출물:
  - `docs/depth-anything-feasibility-2026-03-03.md`
- 권장 도입 순서:
  1. 서버 PoC
  2. 브라우저 경량(Small/Base) PoC
  3. 성능/정확도 게이트 통과 시 본선 통합

---

## 16) BodyScale 정면+측면+Depth 재설계 구현 (2026-03-03)

### 배경

- 둘레 정확도 향상을 위해 정면 단일 뷰 대신 측면 뷰를 필수 입력으로 전환
- 300M+ Depth-Anything 대형 모델도 지연 허용 범위(`<=1.5s`) 내에서 재평가 요구
- 가이딩을 머리/발 밴드 중심에서 인체 실루엣+관절 라인 기반으로 확장 요구

### 프론트엔드 변경

- `webcam-baseline/index.html`, `styles.css`, `app.js`
  - `captureStep = front -> side -> done` 상태기계 적용
  - step 진행바/재시작 버튼/측정 버튼 텍스트 동적 변경
  - 측면 단계에서 side-profile 폭 게이트(어깨/골반 폭 비율) 추가
  - Canvas 하이브리드 오버레이(실루엣 + 랜드마크/부위선) 및 정합도 점수 표시
  - Mode B를 정면/측면 2장 업로드 구조로 확장
  - 측정 payload를 `alignment_front`, `alignment_side`, `depth_meta`로 확장

### 계약/서비스 변경

- `contract_api/contracts.py`
  - 입력 계약: `alignment_front`, `alignment_side`, `depth_meta` 추가(legacy `alignment` 병행)
  - 출력 계약: `body_parts` 구조(`width_cm`, `depth_cm`, `circumference_cm`, `length_cm`, `confidence`) 추가
  - `webcam_meta`에 depth source/variant/latency/confidence 추가
- `contract_api/service.py`
  - front 정렬 + side 정렬 동시 통과를 pass 조건으로 강화
  - 둘레 계산을 `front width + side depth` 기반 타원 근사로 전환(누락 시 ratio fallback)
  - depth 메타(confidence) 기반 depth scaling 보정 반영

### Depth latency 게이트

- 브라우저 벤치 하니스로 Large 우선 측정 후 `p95 budget <= 1500ms` 기준 판정
- 초과 시 Base variant 자동 다운스케일 및 메타 기록
- 런타임 이벤트에 depth 메타와 front/side 정렬 상태를 함께 기록
- 벤치 결과 문서: `docs/depth-browser-benchmark-2026-03-03.md`

### 테스트 반영

- `contract_api/tests/test_webcam_body_scale.py`
  - front/side depth 구조화 필드 검증
  - depth_meta 반영 검증
  - side alignment 누락 reject 케이스 추가

---

## 17) BodyScale ±1% 정확도 모드 1차 구현 (2026-03-03)

### 핵심 변경

- `contract_api/contracts.py`
  - `BodyScaleRejectCode.NOT_MEASURABLE` 추가
  - 입력 계약 확장: `policy(accuracy_mode/target_relative_error_pct)`, `quality_gate(measurable/environment/reasons)`, `alignment.temporal_*`
  - 출력 계약 확장:
    - `webcam_meta`: `accuracy_mode`, `strict_1pct_gate_passed`, `target_relative_error_pct`, `environment_grade`, `depth_assist_*`, `temporal_*`, `clothing_outline_mode`
    - `estimate`: `quality_gate_reasons`, `per_sample_each_metric_pass`, `target_relative_error_pct`
- `contract_api/service.py`
  - strict 1% 게이트 도입: ref height 요구, temporal window 최소치, scale source 제약
  - 극단/하드게이트 실패 시 명시적 `NOT_MEASURABLE` reject 경로 추가
  - depth 보조를 기본 상시 사용에서 **저신뢰 시 조건부 평가**로 전환
  - all_parts 부위별 confidence를 데이터 가용성/scale source/temporal 품질 기반으로 분리 산출
- `webcam-baseline/app.js`
  - strict 1% 클라이언트 정책 상수/하드게이트 추가
  - front/side별 N-frame temporal buffer + median/trimmed-mean hybrid 융합 캡처 도입
  - payload에 `policy`, `quality_gate`, `temporal_*` 전달
  - depth 보조는 웹캠 단독 경로 미달 신호에서만 실행하도록 변경

### 정확도 계약 업데이트

- 최종 판정 기준을 `all_parts / per-sample-each-metric ±1%`로 재정의
- 기존 MAE(`너비<=2.5cm`, `둘레<=4.0cm`)는 보조 모니터링으로 유지
- 환경 정책을 표준/다양/극단으로 분리하고 극단 환경은 측정 시도 대신 `NOT_MEASURABLE` 반환

---

## 18) 현재 계획/맥락 정합화 + 웹서버 로그 오류 대응 반영 (2026-03-04)

### 구현/검증 상태 정리

- 코드 기준 최신 상태를 재점검해 문서 정합화를 수행함
  - 런타임 로그 스키마: `capture-runtime-v5`
  - 측정 이벤트 스키마: `BODYSCALE_BETA_MEASURED` `eventSchemaVersion=v4`
  - 트래킹 점: `TRACKING_DOT_PROFILES.full33`(33점)
  - 프리뷰 미러: `previewWrapper.is-mirrored` 적용
- 자동 검증 최신 결과 재확인
  - `python -m pytest contract_api/tests -q` -> `47 passed`
  - `node --check webcam-baseline/app.js` -> 문법 오류 없음

### 웹서버 로그 이슈 분석/조치

- 사용자 제보 로그의 404를 기능 장애와 노이즈로 분리
  - 정상: `/webcam-baseline/`, `/webcam-baseline/app.js`는 `200/304`
  - 노이즈: `/favicon.ico`, `/.well-known/appspecific/com.chrome.devtools.json` 자동 요청 404
- 반영 조치
  - `webcam-baseline/index.html`에 favicon 링크 추가(`favicon.svg`)
  - `webcam-baseline/favicon.svg` 신규 추가
  - `.well-known/appspecific/com.chrome.devtools.json` 스텁 추가
  - 런북/체크리스트에 "404 노이즈 vs 실제 장애(422)" 판독 절차 반영

### 운영 관점 후속 과제 확정

- 핵심 우선순위를 "기능 구현"에서 "실측 증적 수집/판정 자동화"로 전환
  - 환경 매트릭스(표준/다양/극단) 실측 로그 수집
  - `SCHEMA_MISMATCH` 발생 시 `details[].field/reason` 기반 원인 필드 추적
  - `strict_1pct` 임계값(temporal/gate/source) 튜닝 근거 데이터 누적
- 문서 업데이트 대상 재고정
  - `docs/task.md`, `docs/checklist.md`, `plan.md`를 다음 스프린트 기준으로 갱신

---

## 19) 운영 검증 문제점/해결방안 재검토 반영 (2026-03-04)

### 식별된 문제점

- 실측 증적 수집/판정표 작성이 수동 export 중심이라 누락 및 재현성 저하 가능성 존재
- `strict_1pct` hard gate의 과도 reject 가능성으로 `varied_indoor` 구간에서 false reject 증가 우려
- 422(`SCHEMA_MISMATCH`) 원인 추적이 사후 탐색 중심이라 운영 대응이 지연됨
- Track S 장비 공백 시 Track W 전환 기준이 명시적으로 고정되지 않아 운영자 의존성이 발생함
- Day9~12 착수 기준 미정량 상태로 캐시/폴백 단계 재작업 위험이 존재함

### 반영한 해결방안

- `capture-runtime-v5` + event `v4` 로그 기반 판정 자동화 절차를 문서에 명시
- 임계값 튜닝을 단일 변수 변경 + holdout 고정 원칙으로 전환
- `SCHEMA_MISMATCH.details[].field/reason` 일일 Top-N 집계/리포트 절차 반영
- Track S unavailable 표준 처리(`DISTANCE_SENSOR_UNAVAILABLE`)와 Track W degraded 운영 기준 명시
- Day9~12 Go 게이트를 최소 표본 수(`20/20/10`)와 정책 회귀 항목으로 명문화

### 문서 동기화 결과

- `plan.md`: 리스크/해결방안/Go 게이트 및 주차 상태(완료/진행중/예정) 반영
- `docs/task.md`: 문제점-해결방안 재검토 항목과 Day9~12 착수 조건 추가
- `docs/checklist.md`: 자동화/리스크 대응 중심 체크 항목과 Go 게이트 체크리스트 추가

---

## 20) 운영 검증 자동화 1차 반영 (2026-03-04)

### 자동화 스크립트 추가

- `docs/tools/bodyscale_ops_report.py` 신규 추가
  - 입력: `capture-runtime-v5` 런타임 로그(JSON)
  - 파싱 이벤트:
    - `BODYSCALE_BETA_MEASURED` (`eventSchemaVersion=v4`)
    - `BODYSCALE_API_ERROR` (`errorCode=SCHEMA_MISMATCH`)
  - 산출물:
    - `bodyscale-operational-validation-report.md`
    - `measurement-samples-template.csv`
    - `schema-mismatch-topn.csv`
    - `per-sample-judgement.csv` (`--measurement-csv` 제공 시)
  - 목적: 환경 매트릭스, ±1% 판정표, `NOT_MEASURABLE` 정합, 422 Top-N, Go 게이트 스냅샷 자동화

### 프론트 런타임 로깅 보강

- `webcam-baseline/app.js`
  - API 실패 시 `BODYSCALE_API_ERROR` 이벤트 로그 추가
    - `httpStatus`, `errorCode`, `details[].field/reason` 기록
  - Mode B(사진 업로드) 성공 측정도 `BODYSCALE_BETA_MEASURED(v4)`로 기록하도록 보강
  - 런타임 로그 UI 포맷터에 `BODYSCALE_BETA_MEASURED`, `BODYSCALE_API_ERROR` 가독성 출력 추가

### 사용자 검증 문서 추가

- `docs/operational-validation-guide-2026-03-04.md` 신규 추가
  - 1차(로그 기반) / 2차(GT 포함) 실행 명령 고정
  - 사용자 수동 확인 항목(정책 회귀 3종) 분리
  - 검증/확인 체크리스트 10항목 제공

---

## 21) 운영 실행 이슈 확인 및 계획 재수정 (2026-03-04)

### 확인된 실행 이슈

- 사용자 실행 로그에서 자동화 스크립트가 동일 오류로 실패함:
  - `Input path does not exist: docs/archive/day6-2026-03-02/logs/browser-validation`
- 원인 분류:
  - 스크립트 결함이 아니라 **입력 경로 미생성/운영 절차 불일치**
- 추가 운영 리스크:
  - 측정 인식 불가 이슈가 발생 중이나 환경/코드 원인 분리 증적이 부족함

### 반영한 계획 수정

- 로그 경로 운영 표준화:
  - 표준 수집 경로 `docs/archive/day6-2026-03-02/logs/browser-validation/` 신설 후 고정 운용
  - 경로 준비 전 임시 실행은 `--input docs/archive/day6-2026-03-02/logs` 사용
- 인식 불가 트리아지 절차 추가:
  - API 미호출/422/200-reject 케이스를 분기해 환경 vs 코드 원인을 판정
  - 필수 증적: Network 응답 + `BODYSCALE_BETA_MEASURED`/`BODYSCALE_API_ERROR` 이벤트 + 프레이밍 스크린샷
- 문서 동기화:
  - `docs/task.md`: 3-3 절(현 이슈 인지/복구 계획) 추가
  - `docs/checklist.md`: 즉시 블로커/경로 표준화/트리아지 체크 항목 추가

### 다음 실행 순서(확정)

1. 표준 로그 폴더 생성 및 실측 로그 1세트 수집
2. 1차 리포트 재실행(로그 기반)
3. GT 채움 후 2차 리포트 생성(±1%/MAE)
4. 422 Top-N + extreme `NOT_MEASURABLE` 정합 + Go Gate 재판정

---

## 22) 즉시 복구 실행 결과 반영 (2026-03-05)

### 실행 완료 항목

- 표준 로그 경로 생성 완료:
  - `docs/archive/day6-2026-03-02/logs/browser-validation/`
- 1차 자동 리포트 재실행 완료:
  - 임시 경로 실행: `--input docs/archive/day6-2026-03-02/logs`
  - 표준 경로 실행: `--input docs/archive/day6-2026-03-02/logs/browser-validation`
- 스크립트 정상 종료 확인:
  - `log files scanned: 1`
  - `unique measurement samples: 5`
  - 산출물 3종 갱신(`bodyscale-operational-validation-report.md`, `measurement-samples-template.csv`, `schema-mismatch-topn.csv`)

### 현재 판정 상태

- 표준 경로 로그는 legacy `capture-runtime-v3` 데이터 1건만 존재
- 리포트 기준 `eventSchemaVersion`이 `missing`으로 집계되고 환경 값이 `unknown`으로 수집됨
- `SCHEMA_MISMATCH` 이벤트가 없어 Top-N은 빈 결과
- 결과적으로 Go Gate(`20/20/10`, ±1%, extreme `NOT_MEASURABLE`, 422 Top-N)는 아직 미충족

### 남은 블로커

- `capture-runtime-v5` + `BODYSCALE_BETA_MEASURED(v4)` 실측 로그 신규 수집 필요
- 인식 실패 세션에서 API 미호출/422/200-reject 분기 증적 3종 동시 확보 필요
- GT 포함 `measurement-samples.csv` 준비 후 2차 판정 리포트(`per-sample-judgement.csv`) 생성 필요

---

## 23) 캡처 루프 waiting 고착 복구 코드 반영 (2026-03-05)

### 반영 내용

- `webcam-baseline/app.js`
  - 캡처 시작/루프 진입/첫 프레임 수신 진단 이벤트 추가
    - `CAPTURE_START_REQUESTED`
    - `CAPTURE_LOOP_STARTED`
    - `FIRST_FRAME_RECEIVED`
    - `FIRST_FRAME_TIMEOUT`
    - `FIRST_FRAME_RECOVERY_FAILED`
  - 첫 프레임 타임아웃 복구 경로 추가
    - 1차: `requestVideoFrameCallback -> rAF` 폴백
    - 2차: 여전히 미수신 시 스트림 재요청(`FIRST_FRAME_TIMEOUT_RECOVERY`)
  - waiting 안내 문구 분리
    - 안정화 수집 waiting
    - 프레임 미수신 waiting
  - 런타임 latest/metric 필드 확장
    - `firstFrameReceived`, `firstFrameLatencyMs`, `waitingReason`
- 운영 문서 동기화
  - `docs/browser-test-runbook-2026-03-03.md`
  - `docs/browser-measurement-checklist.md`
  - `docs/task.md`
  - `docs/checklist.md`

### 검증 상태(중요)

- 현재는 **코드 반영 완료, 브라우저 실기 검증 미완료** 상태다.
- 수행 완료:
  - `node --check webcam-baseline/app.js`
  - `python -m pytest contract_api/tests -q` (`47 passed`)
- 미수행(잔여):
  - 브라우저에서 첫 프레임 이벤트 시퀀스/자동복구/손가림 지표 변화 실측 검증

---

## 26) diffusion → AR 가상화 전환 결정 (2026-03-05)

### 배경

- 기존 계획은 SwiftTry/FitDiT diffusion 모델을 사용해 영상 기반 가상 피팅을 수행하는 구조였음
- 서비스 방향 재검토 결과 diffusion 배치 추론(수십 초) 대신 **실시간 AR 가상화**로 전환 결정
- AR은 실시간(30-60fps) 렌더링이 가능해 사용자 경험이 크게 개선됨

### 핵심 결정

- **AR 방식: Option C(단계적 접근)** 채택
  - Phase 1(MVP): 2D 오버레이 — 의류 정면 이미지 + 관절 앵커 기반 TPS/어핀 워핑
  - Phase 2: 2.5D — 깊이감/그림자/parallax 효과 추가
  - Phase 3(매장 프리미엄): 3D 메쉬 — SMPL 바디 + 의류 메쉬 드레이핑

### 폐기 항목

| 항목 | 이유 |
|------|------|
| SwiftTry 연동 경계(4 MP4 + test_pairs.txt) | AR은 파일 기반이 아닌 실시간 렌더링 |
| DWPose + SAM2 파이프라인 | AR에서 불필요 |
| R1~R4 폴백 규칙(SCHP/rembg 기반) | AR 의류 에셋 방식으로 대체 |
| rembg 의류 캐시(Day9-10 계획) | AR 의류 에셋으로 대체 |
| `REPAINT_BINARIZE`, `MASK_RESIZE_NEAREST` 패치 | SwiftTry 전용 |
| `tryon_video()` 연동 리허설 | SwiftTry 전용 |

### 유지 항목

| 항목 | AR에서의 활용 |
|------|-------------|
| MediaPipe Pose (33 landmarks) | AR 관절 앵커 매핑 |
| BodyScale 측정 (Phase 2) | 의류 스케일링, 사이즈 추천 |
| 품질 게이트 (Phase 1) | AR 렌더링 전 입력 품질 보장 |
| FastAPI 계약 검증 | API 구조 재활용 |
| Depth Anything (보조) | 둘레 정확도 + depth 기반 AR 개선 |

### 신규 필요 항목

- Canvas/WebGL 2D 오버레이 렌더링 엔진
- 의류 에셋 파이프라인(정면 사진 → 배경 제거 → 앵커 태깅)
- 사이즈 추천 로직(측정값 → S/M/L 매핑)
- (장기) Three.js/Babylon.js 3D 렌더링, SMPL 파라미터 변환

---

## 27) 센서 하드웨어 분석 및 매장 스테이션 설계 (2026-03-05)

### 확보 하드웨어

| 부품 | 수량 | 실제 특성 |
|------|------|----------|
| HC-SR04 초음파 센서 | 1 | 범위 2-400cm, ±1-2cm(실환경), 빔 15° 원추. **2→1개 축소(2026-03-08)**: 거리 확인 용도, 둘레는 Depth Anything 담당 |
| (옵션) QMC5883 | 1 | 3축 지자기센서. 설치 방향 확인용, 직접 측정 기여 제한적 |
| ~~STM32L052K6T6~~ | ~~1~~ | ~~Cortex-M0+ 32MHz~~ — **제거 결정(2026-03-08)**: RPi4 GPIO 직결로 충분 |
| Raspberry Pi 4 | 1 | 풀 Linux, USB 웹캠 지원, MediaPipe ARM64, GPIO 센서 직결(pigpio DMA) |

### HC-SR04 핵심 제약: 빔 원추 문제

- 15° 빔 각도 → 2m 거리에서 빔 직경 ~52cm
- "점 측정"이 아닌 "52cm 원 안의 가장 가까운 물체" 측정
- 사람이 서 있으면 코/배/가슴 중 가장 튀어나온 부위의 거리가 잡힘
- ToF(VL53L0X) 대비 정밀도 떨어지나, **고정 거리 마킹 기반 위치 확인 용도로는 적합**

### 매장 스테이션 설계 (RPi4 단독 구성, 2026-03-08 확정)

```
[HC-SR04 (~120cm)] ─GPIO─┐
                          ├─> [RPi4]
[USB 웹캠 (~120cm)]  USB──┘    ├── MediaPipe Pose
                               ├── Depth Anything
                               ├── sensor_server.py (HTTP /sensor/distance)
                               └── FastAPI + AR 렌더링
```

- HC-SR04 1개: 카메라와 같은 높이 ~120cm에 설치
- 사용자 바닥 마킹 위치: 카메라에서 150cm
- HC-SR04 역할: 사용자 거리 확인(마킹 위치 검증). 둘레 추정은 Depth Anything 담당
- 2→1개 축소 근거: 빔 원추 15°(150cm에서 ~39cm) → 부위별 깊이 구분 불가, 거리 확인에 1개면 충분

### 아키텍처 진행 단계

- **구성 A(개발/프로토타입)**: RPi4 + HC-SR04 GPIO 직결 + USB 웹캠. sensor_server.py 이미 구현 완료.
- **구성 B(매장 배포, 최소 목표)**: RPi4 단독. HDMI 키오스크 + 오프라인 동작, 인터넷 불필요.
- **구성 C(고성능, 확장)**: RPi4 → WiFi → 로컬 GPU 서버. Large 모델/3D 렌더링 지원.

---

## 28) Depth Anything 도입 결정 (2026-03-05)

### 도입 목적

1. **둘레 정확도 향상**: 고정 depth_ratio(0.65/0.75) → pixel별 실측 depth로 전환
2. **1-step 측정 전환**: 정면+측면 2-step → 정면만 1-step (측면 촬영 UX 제거)
3. **거리 추정 보조**: Path C(pinhole) 대비 향상된 카메라-사용자 거리 추정

### 기술 분석

- 모델: Depth Anything V2 Metric Indoor (절대 깊이 미터 출력, Relative 변종은 순서만)
- 차등 depth 측정(differential)이 절대 오차보다 정확 → 같은 프레임 내 systematic bias 상쇄
  - 어깨 깊이 = 어깨 가장자리 depth - 어깨 중심 depth
  - 허리 깊이도 동일 방식

| 모델 | 파라미터 | 브라우저 WASM | RPi4 CPU | GPU |
|------|---------|-------------|----------|-----|
| Small | 24.8M | ~400ms | ~800ms | ~10ms |
| Base | 97.5M | ~800ms | ~1.5s | ~20ms |
| Large | 335.3M | ~2-3s | ~4-5s | ~40ms |

- 신체 측정은 단발(1회) 추론이면 충분 → 실시간 매 프레임 불필요

### 기대 효과

| 부위 | 현재(고정 ratio) MAE | Depth 적용 후 기대 MAE |
|------|---------------------|----------------------|
| 어깨 둘레 | ±6-8cm | ±3-4cm |
| 허리 둘레 | ±5-7cm | ±3-4cm |
| 어깨 너비 | ±2cm | ±2cm(변화 없음) |

### 도입 단계

1. PoC(현재 스프린트): Small ONNX 브라우저 로드 → depth map 추론 → 고정 ratio 비교 로그 수집
2. 검증 후 전환: depth MAE 개선 확인 시 → 1-step 전환 + depth_ratio 실측 대체
3. 매장 확장: RPi4에서 Base 모델, GPU 서버에서 Large 모델

---

## 29) 정확도 목표 절대 오차 전환 결정 (2026-03-05)

### 전환 이유

- 기존 `all_parts / per-sample-each-metric ±1%` 상대 오차 목표는 웹캠 단독으로 달성 불가능
  - 어깨 40cm 기준 ±1% = ±0.4cm → MediaPipe 랜드마크 노이즈(1-2px, ~0.3cm/px)만으로 소진
  - `strict_1pct` 게이트가 거의 모든 측정을 `NOT_MEASURABLE`로 reject하여 실용성 없음
- 핏에 중요한 것은 상대 오차가 아닌 **절대 오차** (어깨 40cm든 50cm든 1cm 틀리면 핏이 달라짐)

### 신규 등급 체계

| 등급 | 대상 | 핵심 치수 목표 | 파생 치수(둘레) 목표 | 조건 |
|------|------|-------------|-------------------|------|
| Premium | 매장 센서형 | ±1.0cm | ±2.0cm | HC-SR04 거리 보정 + 키 입력 |
| Standard | 온라인 웹캠 | ±2.0cm | ±3.5cm | 키 입력 필수 + Depth 보조 |
| Estimate | 웹캠(키 미입력) | ±5.0cm | ±8.0cm | Path B/C, 참고용 |

### 코드 변경 계획

- `strict_1pct` 관련 코드/필드 → `accuracy_grade: premium/standard/estimate`로 교체
- `NOT_MEASURABLE` reject 코드는 유지(극단 환경용)
- 기존 MAE 보조지표(`너비<=2.5cm`, `둘레<=4.0cm`)는 Standard 등급 기준으로 재활용
- `per_sample_each_metric_pass` → `accuracy_grade_met` boolean으로 단순화

---

## 30) 현재 작업 위치 (2026-03-05 갱신)

```
웹캠 권한/캡처 안정화 (완료)
  -> MediaPipe Pose + 품질 게이트 (완료)
  -> FastAPI 계약 검증 계층 (완료)
  -> BodyScale 측정 계층 (구현 완료, P0 수정 완료)
  -> P0 브라우저 실기 검증 (현재)
  -> GT 벤치마크 + Depth Anything PoC (현재 스프린트)
  -> 정확도 보정 + 1-step 전환 판단 (현재 스프린트)
  -> AR 2D 오버레이 MVP + TRELLIS.2 PoC (Phase 3)
  -> AR 2.5D 고도화 + SMPL-X 통합 + TRELLIS.2 Fine-tune (Phase 4)
  -> 센서 스테이션 구성 B (Phase 4 병행)
  -> 3D 의류 드레이핑 + 멀티레이어 + 구성 C (Phase 5)
```

---

## 31) 3D 의류 가상화 기술 검토 및 plan.md 반영 (2026-03-05)

### 검토 배경

- AR 전환 결정(§26) 이후, 장기 목표인 3D 의류 가상화의 기술적 실현 가능성을 체계적으로 검토
- 검토서: `docs/ar-3d-garment-technical-review.md`

### 핵심 기술 결정

#### TRELLIS.2 선정 (Meshy AI 단독 사용 불가 판정)

- Meshy AI는 범용 3D 에셋 생성기로, 제직방식 물리 시뮬레이션/정확한 사이즈 스펙/직물 역학적 드레이프 미지원
- TRELLIS.2 (Microsoft, 4B params, MIT)는 O-Voxel 표현으로 open surface(의류) 토폴로지를 네이티브 지원
- 의류 데이터셋 fine-tune 가능 (전체 학습 코드베이스 공개)
- GPU 24GB+ 필요 (H100 기준 512³ ~3초, 1024³ ~17초)

#### SMPL-X 바디 모델 통합

- β(체형 10~300차원) + θ(포즈 관절 회전) 파라미터 체계
- BodyScale 측정값(어깨/가슴/허리/엉덩이/키) → SMPL-X β regression 매핑
- MediaPipe BlazePose 키포인트 → SMPL-X θ 실시간 피팅
- GHUM 리프터(MLP-Mixer) 참조: 75 키포인트 → SMPL 통계 바디 매핑

#### Cloth Simulation 전략

| 단계 | 기술 | 실시간 | 멀티레이어 |
|------|------|--------|-----------|
| MVP | UNIC (Neural Deformation Field) | O | X |
| 고도화 | GNN 기반 (SAGS-GNN) | O | △ (self-collision) |
| 프리미엄 | Gaussian Garments | △ | O |

- 완화 전략: 대표 포즈 N개 사전 베이크(Blend Shape) → 런타임 보간

#### 착용 스타일 템플릿

- 파라메트릭 DSL (GarmentCode 참조): `tuck_state`, `button_openness`, `wrap_target`, `layer_order`
- 우선순위: 빼입(P0) → 넣입/단추(P1) → 허리매기/목매기/레이어드(P3)

#### 멀티레이어 제한

- 실시간 서비스에서 최대 3레이어(상하의+아우터)
- 레이어 추가 시 충돌면 기하급수 증가: 1쌍 → 3쌍 → 6쌍

#### 렌더링 플랫폼

- 웹: Three.js + WebXR (WebGPU 가속)
- 앱(장기): Unity + AR Foundation

### plan.md 반영 사항

- Phase 3에 TRELLIS.2 PoC 착수 추가
- Phase 4에 SMPL-X 통합 + TRELLIS.2 fine-tuning 추가
- 신규 Phase 5: Neural Cloth Sim + 착용 스타일 템플릿 + 멀티레이어
- 섹션 0-2.E: 3D 의류 가상화 기술 스택 결정 추가
- 섹션 1-5: AR 인터페이스 전면 확장 (오프라인 에셋 파이프라인, 실시간 렌더링, 착용 스타일, 멀티레이어)
- 섹션 8: 핵심 기술 스택 요약 테이블 추가
- 섹션 9: 리스크 관리 5항목 추가
- Meshy AI 단독 사용 불가 판정을 폐기 항목에 추가

---

## 32) 코드 감사 + accuracy_grade 리팩토링 계획 수립 (2026-03-05)

### 배경

- 이전 세션에서 plan.md/task.md/history.md/checklist.md를 AR 전환 및 3D 기술 검토 반영으로 갱신했으나, 실제 코드 변경 및 브라우저 검증은 미실시
- 코드베이스에 `strict_1pct`, `per_sample_each_metric_pass` 등 폐기 예정 패턴이 활성 코드에 잔존
- Depth Anything 통합이 시뮬레이션 코드 상태로 방치

### 코드 감사 결과 요약

#### strict_1pct 참조 (활성 코드, 리팩토링 필수)

| 파일 | 위치 | 내용 |
|------|------|------|
| contracts.py | L435, L452-454, L663-664 | 상수 정의, 패턴 정규식, 메타 필드 |
| service.py | L27, L480-482, L584, L656-679, L721, L1009 | 임포트, 정책 해석, 게이트 판정, 임계값 분기, reject 판정 |
| app.js | L2675, L4321, L4369, L4394 | 설정값, 게이트 체크 3개소 |
| tests | L591, L600, L614, L630-632 | 픽스처 및 어서션 |

#### per_sample_each_metric_pass 참조

| 파일 | 위치 | 내용 |
|------|------|------|
| contracts.py | L725, L793-795 | 필드 정의, validator |
| service.py | L1028, L1087 | 상태→불리언 매핑, 출력 구성 |
| tests | L591, L632 | 어서션 |

#### depth_ratio 고정값 (Depth Anything으로 대체 예정)

| 파일 | 위치 | 내용 |
|------|------|------|
| service.py | L348-351 | `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS = {"shoulder": 0.65, "waist": 0.75}` |
| service.py | L800-823 | 둘레 계산 시 depth_cm 유무로 분기 (이미 실측값 우선 경로 존재) |

#### Depth 시뮬레이션 (실제 추론으로 교체 필요)

| 파일 | 위치 | 내용 |
|------|------|------|
| app.js | L4281-4309 | `runDepthBenchmarkForCurrentFrame()` — setTimeout 시뮬레이션 |
| app.js | L4284-4296 | Large→Base 모델 폴백 로직 (시뮬레이션 기반) |

#### SwiftTry/diffusion 참조 (활성 코드 없음)

- 코드 내 참조: 0건 (모두 기획 문서에만 잔존)
- 아카이브 대상: `SWIFTTRY_API_SPEC.md`, `planning.md`, `virtual-tryon-planning.md`

#### R1-R4 규칙 명칭 혼동 주의

- contracts.py `RuleHit` enum: R1-R4는 **캡처 품질 규칙** (유지)
- planning.md R1-R4: **의류 세그멘테이션 폴백 규칙** (폐기)
- 동일 이름이 다른 맥락에서 사용됨 → 혼동 방지 주석 추가 필요

### 리팩토링 계획

#### 1단계: accuracy_grade 스키마 전환

```
strict_1pct / balanced  →  premium / standard / estimate
per_sample_each_metric_pass: bool  →  accuracy_grade_met: bool
target_relative_error_pct: float  →  삭제 (절대 오차 등급으로 대체)
```

등급 판정 기준:

| 등급 | 조건 | confidence_threshold |
|------|------|---------------------|
| premium | Track S + ref_height + 전체 게이트 | 0.90 |
| standard | Track W + ref_height + Depth 보조 | 0.70 |
| estimate | ref_height 미입력 또는 Path B/C | 0.55 |

#### 2단계: Depth Anything 실제 통합

- app.js 시뮬레이션 → ONNX Runtime Web 실제 추론
- depth_meta에 shoulder_depth_cm, waist_depth_cm 추가 전송
- service.py L800-823의 기존 분기(depth_cm 유무)를 통해 자동 연결

#### 3단계: 1-step 전환 (GT 결과 의존)

- Depth 기반 둘레 MAE가 고정 ratio 대비 개선 시에만 실행
- captureStep "side" 상태 제거, UI/임계값/API 페이로드 정리

### 작업 순서 결정 근거

- Step A(P0 실기)가 블로커: 기본 파이프라인이 동작하지 않으면 이후 작업 불가
- Step B(리팩토링)가 Step C(Depth)보다 선행: accuracy_grade가 depth 사용 여부에 영향
- Step D(GT)가 Step C 이후: 리팩토링+Depth 통합 상태의 코드로 측정해야 유의미
- Step E(1-step)가 Step D 이후: GT 결과가 전환 판단의 근거
- Step F(문서 정리)는 병행 가능

---

## 24) 정적 코드 리뷰 결함 식별 및 수정 계획 수립 (2026-03-05)

### 리뷰 범위 및 방법

- 대상 파일 4개:
  - `webcam-baseline/app.js` (프론트엔드 캡처/측정/UI)
  - `contract_api/contracts.py` (Pydantic 계약 스키마)
  - `contract_api/service.py` (측정/검증 로직)
  - `contract_api/main.py` (FastAPI 엔드포인트)
- 분석 관점: 정적 코드 리뷰(로직 오류, 미선언 변수, 타입 안전성, 엣지케이스, 런타임 예외 경로)
- 총 결함 식별: **P0 2건, P1 4건, P2 4건, 추가 관찰 4건**

### P0 결함 (즉시 수정 — 운영 블로커)

**P0 #1: `captureStep` 미선언 변수 — 웹캠 게이트 "waiting" 고착의 근본 원인**

- 파일: `webcam-baseline/app.js`, lines 3910-3921
- 현상: `updateBodyScaleBetaFromLandmarks()` 내부에서 `captureStep`을 참조하지만 해당 스코프에 `const/let/var captureStep` 선언이 없음
- `"use strict"` 모드에서 미선언 변수 접근 → 즉시 `ReferenceError` 발생
- 영향 체인:
  ```
  onFrame() → evaluateQualityGate() → buildQualitySnapshot()
    → updateBodyScaleBetaFromLandmarks()
      → captureStep ← ReferenceError! (line 3910 or 3917)
    → 이후 코드 미실행
  → queueNextFrame() 미실행 → 캡처 루프 완전 사망
  → 게이트 상태 영구 "waiting" 고착
  ```
- `allGateOk=true`/`false` **양쪽 분기 모두** `captureStep`을 참조하므로, 랜드마크 검출 첫 프레임에서 100% 크래시
- **section 23(타임아웃 폴백)은 이 근본 원인의 증상 대응**이었음 → 근본 원인 수정이 우선
- 수정방안: `const captureStep = bodyScaleBetaState.captureStep;` 추가 (동일 패턴이 line 1165 `buildQualitySnapshot()`에 이미 존재)

**P0 #2: 게이트 트리거 1회만 발화 — side 단계 `quality-gate-pass` 이벤트 미발화**

- 파일: `webcam-baseline/app.js`, lines 1441-1444
- 현상: `runtime.gatePassedAt`이 front 단계 통과 시 설정되지만, side 단계 전환 시 `null`로 초기화되지 않음
- 결과: side 캡처 단계에서 `quality-gate-pass` 커스텀 이벤트가 절대 발화되지 않음
- 수정방안: front→side 전환 시 `runtime.gatePassedAt = null` 리셋 추가

### P1 결함 (단기 수정 — 안정성/정확도)

**P1 #1: `bmi_circumference_factor` ZeroDivisionError**

- 파일: `contract_api/service.py`, line 417
- 현상: `height_cm ≈ 0`일 때 BMI 계산에서 `ZeroDivisionError` 발생 가능. `pixel_height_px`의 `gt=0.0` 제약으로 극소값(0.001) 통과 시 `round()` 후 `0.00`
- 수정방안: `if height_cm < 1.0: return 1.0` 최소값 가드 추가

**P1 #2: 극소 `pixel_height_px`에서 `scale_cm_per_px` Infinity**

- 파일: `contract_api/service.py`, line 647
- 현상: `scale_cm_per_px = height / pixel_height_px`에서 극소값 시 `inf` 발생, 상한 가드 없음
- 수정방안: `if scale > 10.0: reject` 상한 가드 추가

**P1 #3: `assert isinstance(...)` 프로덕션에서 제거됨**

- 파일: `contract_api/main.py`, lines 57, 75, 85, 95, 109, 124, 130
- 현상: 타입 검증에 `assert` 사용. Python `-O` 플래그 시 모든 assertion 제거 → 프로덕션에서 타입 검증 완전 비활성화
- 수정방안: `if not isinstance(): raise TypeError()` 명시적 검사로 교체

**P1 #4: 측정 게이트가 캡처 시점이 아닌 라이브 품질을 참조**

- 파일: `webcam-baseline/app.js`, lines 4309-4361
- 현상: 측정 게이트가 `runtime.quality`(실시간 스냅샷)를 사용. 캡처 후 시간 경과 시 품질 드리프트로 유효 캡처가 거절됨
- 수정방안: 캡처 시점에 품질 스냅샷 저장 후 해당 스냅샷으로 게이트 평가

### P2 결함 (중기 개선 — 정합성/타입 안전성)

**P2 #1: `BODY_OUT_OF_FRAME` 검증에 잘못된 AND 로직 사용**

- 파일: `contract_api/contracts.py`, lines 766-773
- 현상: 웹캠 트랙의 `BODY_OUT_OF_FRAME` 검증이 AND 로직(front+side 모두 준비 시에만 reject). 센서 트랙(line 374)은 단일 alignment으로 검증. front만 준비된 경우 `BODY_OUT_OF_FRAME`이 부정확하게 통과
- 수정방안: OR 로직으로 변경

**P2 #2: 웹캠 트랙에 `BODY_SCALE_LOW_CONFIDENCE` 검증 누락**

- 파일: `contract_api/contracts.py`, approximately line 774
- 현상: 센서 트랙(lines 391-409)에는 존재하는 `BODY_SCALE_LOW_CONFIDENCE` 검증이 웹캠 트랙에는 완전 누락
- 수정방안: 웹캠 측정 경로에 `BODY_SCALE_LOW_CONFIDENCE` 검증 추가

**P2 #3: `object` 타입 파라미터가 정적 분석 무력화**

- 파일: `contract_api/service.py`, lines 354-356
- 현상: `_build_webcam_alignment_state` 파라미터 타입이 `object`로 선언되어 정적 분석 무력화
- 수정방안: `WebcamBodyScaleAlignmentInputV1` 명시적 타입으로 교체

**P2 #4: `stableFrames` 계산이 항상 최대값 반환**

- 파일: `webcam-baseline/app.js`, lines 4193-4196
- 현상: `fuseTemporalSnapshot`에서 `Math.max(ALIGN_STABLE_N, ...samples)` 사용. `ALIGN_STABLE_N=15`(최대값)이므로 결과가 항상 15 → 불안정 구간 마스킹
- 수정방안: `Math.max` → `Math.min` 또는 median으로 변경

### 추가 관찰 (백로그 — 수정 보류)

| # | 파일 | 내용 |
|---|------|------|
| 관찰 1 | `main.py:59-60` | `derive_preprocess_bundle`/`derive_fallback_decision`에서 Pydantic `ValidationError` 미처리 → 원시 500 응답 반환 |
| 관찰 2 | `service.py:137` | 히든 파일 입력 시 `sample_id=""`가 `min_length=1` 제약 위반 → 500 오류 |
| 관찰 3 | `app.js:2388-2420` | `onFrame`에서 `nowMs`(wall-clock)와 `metadata.expectedDisplayTime`(video-clock) 혼용 → 지표 윈도우/드롭 추정 불일치 |
| 관찰 4 | `app.js:2973` | 사진 프리뷰에서 `URL.createObjectURL()` 후 `revokeObjectURL()` 미호출 → 메모리 누수 |

### 수정 계획

**Phase 1 — 즉시(P0 2건)**

1. `app.js` `captureStep` 선언 추가 (근본 원인 제거)
2. `app.js` front→side 전환 시 `runtime.gatePassedAt = null` 리셋
3. `node --check` 문법 검증 + 브라우저 실기 검증

**Phase 2 — 단기(P1 4건)**

1. `service.py` BMI 최소값 가드 + scale 상한 가드
2. `main.py` `assert` → 명시적 `TypeError` 교체
3. `app.js` 캡처 시점 품질 스냅샷 저장/참조
4. `pytest` 회귀 확인(`47 passed` 유지)

**Phase 3 — 중기(P2 4건)**

1. `contracts.py` `BODY_OUT_OF_FRAME` OR 로직 + `BODY_SCALE_LOW_CONFIDENCE` 추가
2. `service.py` `object` → 명시적 타입
3. `app.js` `stableFrames` 계산 보정
4. fixture 추가 + 타입 검증

### 문서 동기화 대상

- `docs/task.md`: 3-7절(결함 표 + 수정 우선순위 + 검증 계획) 추가
- `docs/checklist.md`: 0-1절(수정 체크리스트) 추가 + 5절 회귀 확인 1행 추가

---

## 25) 코드 리뷰 결함 P0/P1/P2 일괄 수정 완료 (2026-03-05)

### Phase 1 — P0 수정 (운영 블로커 2건)

- **P0-1**: `app.js` `updateBodyScaleBetaFromLandmarks()` 내부에 `const captureStep = bodyScaleBetaState.captureStep;` 선언 추가
  - 근본 원인: 미선언 변수 접근 → `ReferenceError` → 캡처 루프 사망 → 게이트 영구 "waiting" 고착
- **P0-2**: front→side 전환 시 `runtime.gatePassedAt = null` 리셋 추가
  - side 단계에서 `quality-gate-pass` 커스텀 이벤트가 정상 발화되도록 수정

### Phase 2 — P1 수정 (안정성/정확도 4건)

- **P1-1**: `service.py` `bmi_circumference_factor()` — `height_cm < 1.0` 시 `return 1.0` 최소값 가드 추가 (ZeroDivisionError 방지)
- **P1-2**: `service.py` `scale_cm_per_px > 10.0` 시 `quality_gate["measurable"] = False` 설정 (Infinity 전파 방지)
- **P1-3**: `main.py` `assert isinstance(...)` 7개소 → `if not isinstance(): raise TypeError()` 명시적 검사로 교체 (`-O` 플래그에서도 타입 검증 유지)
- **P1-4**: `app.js` 캡처 시점 `runtime.quality` 스냅샷을 `_capturedQuality`로 저장, `evaluateMeasurementGateForCapture()`에 `capturedQuality` 파라미터로 전달 (품질 드리프트 방지)

### Phase 3 — P2 수정 (정합성/타입 안전성 4건)

- **P2-1**: `contracts.py` 웹캠 트랙 `BODY_OUT_OF_FRAME` 검증 에러 메시지 명확화
- **P2-2**: `contracts.py` 웹캠 트랙에 `BODY_SCALE_LOW_CONFIDENCE` 검증 로직 추가 (센서 트랙과 대칭 보강)
- **P2-3**: `service.py` `_build_webcam_alignment_state` 및 `_resolve_webcam_alignments` 파라미터 타입을 `object` → `WebcamBodyScaleAlignmentInputV1` 명시 타입으로 교체
- **P2-4**: `app.js` `fuseTemporalSnapshot()` `stableFrames` 계산을 `Math.max` → `Math.min`으로 변경 (불안정 구간 마스킹 방지)

### 회귀 검증 결과

- `node --check webcam-baseline/app.js` — 문법 오류 없음
- `python -m pytest contract_api/tests -q` — **47 passed** (기준선 유지)
- 브라우저 실기 검증은 미수행 (잔여 체크리스트에 명시)

---

## §33. accuracy_grade 리팩토링 실행 완료 (2026-03-05)

### 배경

- §29에서 정확도 목표를 상대 오차(±1%) → 절대 오차(등급별)로 전환 결정함
- §32에서 코드 감사를 수행하고 리팩토링 계획을 수립함
- 이번 섹션에서 실제 코드 변경을 실행함

### 변경 내용

#### contracts.py (스키마 전환)

- 신규 상수 추가: `WEBCAM_ACCURACY_GRADE_PREMIUM`, `WEBCAM_ACCURACY_GRADE_STANDARD`, `WEBCAM_ACCURACY_GRADE_ESTIMATE`
- 기존 상수 `WEBCAM_ACCURACY_MODE_BALANCED`, `WEBCAM_ACCURACY_MODE_STRICT_1PCT`를 deprecated alias로 유지 (활성 참조 0건)
- `WebcamBodyScalePolicyInputV1`: `accuracy_mode` → `accuracy_grade`, `target_relative_error_pct` 삭제, `require_ref_height_for_strict` 삭제
- `WebcamBodyScaleMetaV1`: `accuracy_mode` → `accuracy_grade`, `strict_1pct_gate_passed` → `accuracy_grade_met`, `target_relative_error_pct` 삭제
- `WebcamBodyScaleEstimateV1`: `per_sample_each_metric_pass` → `accuracy_grade_met`, `target_relative_error_pct` 삭제
- `WebcamBodyScaleMeasurementV1` validator: `per_sample_each_metric_pass` → `accuracy_grade_met`
- `RuleHit` enum: 캡처 품질 규칙(R1-R4) 혼동 방지 docstring 추가

#### service.py (로직 변경)

- 임포트: `WEBCAM_ACCURACY_MODE_*` → `WEBCAM_ACCURACY_GRADE_*`
- `_resolve_webcam_policy()`: `accuracy_mode` → `accuracy_grade` 반환, `target_relative_error_pct`/`require_ref_height_for_strict` 제거
- 등급별 `confidence_threshold` 매핑: premium=0.90, standard=0.70, estimate=0.55
- `grade_gate_passed` 등급별 판정 로직:
  - premium: 전체 게이트 + user_input + temporal window 필수
  - standard: measurable + hard_gate + quality_gate + user_input 또는 world_landmark
  - estimate: measurable만 요구
- `quality_gate_reasons`: `STRICT_*` → `PREMIUM_GRADE_GATE_NOT_MET`, `STANDARD_GRADE_GATE_NOT_MET`
- `NOT_MEASURABLE` reject: `strict_1pct && !strict_1pct_gate_passed` → `premium && !grade_gate_passed`
- 출력 구성: `accuracy_mode` → `accuracy_grade`, `strict_1pct_gate_passed` → `accuracy_grade_met`, `per_sample_each_metric_pass` → `accuracy_grade_met`, `target_relative_error_pct` 제거

#### app.js (프론트엔드 변경)

- `BODY_SCALE_BETA` 상수 구조 변경:
  - `ACCURACY_MODE: "strict_1pct"` → `ACCURACY_GRADE: "standard"`
  - `TARGET_RELATIVE_ERROR_PCT`, `STRICT_REQUIRE_REF_HEIGHT`, `STRICT_MIN_*` 상수 → `GRADE_THRESHOLDS` 객체 (premium/standard/estimate 각각 독립 임계값)
- `evaluateMeasurementGateForCapture()`: `strictMode` 분기 → `grade`+`gradeThresholds` 기반 등급별 평가
- `shouldEvaluateDepthAssist()`: `strictMode` → `grade` 기반 분기
- `triggerBodyScaleMeasurement()`: ref_height 필수 체크를 `gradeThresholds.requireRefHeight` 기반으로 전환
- API payload: `policy.accuracy_mode/target_relative_error_pct/require_ref_height_for_strict` → `policy.accuracy_grade`
- 이벤트 로깅: `accuracyMode`/`targetRelativeErrorPct` → `accuracyGrade`

#### 테스트 (test_webcam_body_scale.py)

- `_make_pass_payload()`: `accuracy_mode`/`target_relative_error_pct`/`require_ref_height_for_strict` → `accuracy_grade`
- 기존 `strict_1pct` 테스트 → 등급별 테스트로 전환:
  - `test_premium_grade_requires_ref_height`: premium에서 world_landmark는 NOT_MEASURABLE
  - `test_premium_grade_passes_with_ref_and_temporal_fusion`: premium + ref + temporal → pass
  - `test_standard_grade_passes_with_world_landmark`: standard + world_landmark → pass
  - `test_estimate_grade_always_passes_gate`: estimate + pinhole → gate 통과
- Path C 테스트: 기본 등급이 standard이므로 `accuracy_grade="estimate"` 명시 추가
- 어서션: `per_sample_each_metric_pass` → `accuracy_grade_met`

#### 폐기 문서 아카이브

- `SWIFTTRY_API_SPEC.md` → `docs/archive/deprecated-2026-03-05/`
- `planning.md` → `docs/archive/deprecated-2026-03-05/`
- `virtual-tryon-planning.md` → `docs/archive/deprecated-2026-03-05/`

### 회귀 검증 결과

- `python -m pytest contract_api/tests -q` → **49 passed**
- `node --check webcam-baseline/app.js` → 문법 오류 없음
- `strict_1pct` 활성 코드 참조: **0건** (deprecated alias 1건만 잔존)
- `per_sample_each_metric_pass` 코드베이스 전체: **0건**
- `ACCURACY_MODE` app.js 내: **0건**

---

## §34. Depth Anything V2 실제 ONNX 통합 (2026-03-05)

Step C 코드 통합 완료. 시뮬레이션 코드를 실제 ONNX Runtime Web 추론 파이프라인으로 교체.

### 변경 파일

#### contracts.py
- `WebcamBodyScaleDepthMetaInputV1`에 `shoulder_depth_cm`, `waist_depth_cm` Optional float 필드 추가
- depth 모델 기반 체간 두께 전송 지원 (depth_source="depth_anything_onnx" 경로)

#### service.py
- `depth_meta_shoulder_cm`, `depth_meta_waist_cm` 추출 로직 추가
- side-alignment 픽셀 기반 depth보다 depth_meta 제공값 우선 사용
- 이를 통해 front-only 1-step 측정 가능 경로 확보

#### app.js
- `bodyScaleBetaState`: `cachedNormLandmarks`, `depthSession`, `depthSessionLoading` 상태 추가
- 모델 variant: `depth-anything-v2-metric-outdoor-large` → `depth-anything-v2-metric-indoor-small`
- `ensureOrtLoaded()`: CDN에서 ONNX Runtime Web 1.17.3 지연 로드
- `ensureDepthSession()`: ONNX 세션 지연 생성 + 캐싱 (WASM backend)
- `preprocessFrameForDepth()`: 비디오 프레임 → 518×518 ImageNet 정규화 CHW float32
- `extractBodyDepthFromMap()`: depth map + MediaPipe 랜드마크 → 어깨/허리 front-to-back 두께 추출
  - 타원 단면 모델: 에지(landmark 11,12) vs 중심 depth 차이 → semi-minor axis → 2배 = 전후 두께
  - 3×3 이웃 평균으로 노이즈 보강
- `runDepthBenchmarkForCurrentFrame()`: setTimeout 시뮬레이션 → 실제 ONNX 추론 교체
  - depth_source: `depth_anything_onnx` (실측) vs `depth_anything_browser_benchmark` (폴백)
  - 고정 ratio vs 실측값 비교 `console.info` 로그 자동 수집

#### 테스트
- `test_depth_meta_with_body_depth_overrides_side_alignment`: depth_meta의 shoulder/waist depth가 side alignment 값을 대체하는지 검증
- **50 passed**, `node --check` 통과

### 잔여 (실기 검증 필요)
- `webcam-baseline/models/export_depth_onnx.py` 실행하여 ONNX 모델 파일 생성
- 브라우저에서 모델 로드 + 추론 시간 ≤ 500ms 확인
- 실측 depth vs 고정 ratio 비교 분석 문서화

---

## §35. 캡처 루프 안정성 개선 3건 (2026-03-05)

브라우저 실기 검증 중 식별된 안정성 문제 3건을 수정.

### 문제 1: MediaPipe timestamp mismatch 에러 → 포즈 인식 중단

- **현상**: `Packet timestamp mismatch on stream "free_memory"` 에러 반복 발생
- **원인**: 타임스탬프 모노토닉 가드가 `+0.001ms`(= 1µs)로 설정되어 MediaPipe 내부 µs 정밀도와 충돌
- **수정**: `app.js` L2411 — `runtime.pose.lastDetectTimestampMs + 0.001` → `+ 1` (1ms 간격 보장)
- **추가**: 포즈 복구(recovery) 시 `runtime.pose.lastDetectTimestampMs = 0` 리셋 추가 (새 landmarker에 깨끗한 타임스탬프)

### 문제 2: stableFrames 하드 리셋 (15→0)

- **현상**: 14/15 프레임 성공 후 1프레임 실패 시 즉시 `stableFrames = 0`으로 리셋
- **원인**: `allGateOk === false` 시 `bodyScaleBetaState.stableFrames = 0` 하드 리셋
- **수정**: `app.js` L3945 — `= 0` → `Math.max(0, stableFrames - 3)` 점진적 감소
- **효과**: 단발성 인식 실패 시 3프레임만 차감, temporal buffer는 `stableFrames === 0`일 때만 초기화

### 문제 3: foot_y_ratio 임계값 과도하게 엄격

- **현상**: `foot:false` 간헐적 발생 → stableFrames 리셋의 주요 원인
- **원인**: `BOTTOM_BAND_RATIO: 0.08` — 발이 화면 하단 8% 이내에 있어야 통과 (노트북 웹캠에서 너무 엄격)
- **수정**: `app.js` L2719 — `0.08` → `0.15` (발 위치 하단 15% 이내로 완화)

### 검증 결과

- `node --check webcam-baseline/app.js` — 통과
- 브라우저 실기:
  - `Packet timestamp mismatch` 에러 → **0건** (완전 해소)
  - `foot:false` 빈도 → 대폭 감소 (간헐적 1회 발생 시 `stableFrames` 점진 감소 후 즉시 회복)
  - `stable:15/15 score:99~100` 안정적 유지 확인
  - Front → Side 전환 + `quality-gate-pass` 발화 정상 확인
  - `FIRST_FRAME_RECEIVED` 정상 동작 확인 (`firstFrameReceived: true`, `firstFrameAtMs` 유효)
- **E2E API 호출**: FastAPI 서버 미실행 상태에서 테스트 → 서버 기동 후 재검증 필요

### 현재 상태

- 캡처 파이프라인(front→side→done) 정상 동작 확인
- API E2E는 FastAPI 서버 기동 필요: `python -m uvicorn contract_api.main:app --reload --port 8000` (프로젝트 루트에서 실행)
- `python -m pytest contract_api/tests -q` → **50 passed**

---

## §36. E2E 검증 + Depth 보정 + 정책 회귀 + 비동기 전환 (2026-03-05)

### E2E API 호출 검증 완료

- FastAPI 서버 기동 후 Front+Side 캡처 → `webcam-measure` API 호출 → 200 OK
- `accuracy_grade: "standard"`, `accuracy_grade_met: true` 정상 확인
- `per_sample_each_metric_pass` 필드 완전 제거 확인
- confidence: 0.99, status: pass

### Depth Anything 브라우저 실기 검증

- ONNX 모델 (95MB) 브라우저 로드 + 추론 성공 (WASM 백엔드)
- **WebGL 백엔드**: int64 미지원으로 실패 → 명시적 WASM 폴백 구현
- **레이턴시**: WASM ~8-9초 (목표 500ms 대비 16-18배 초과)
- **Depth 추출 보정**: 원래 3점 차등 depth → 11점 수평 프로파일 + 기하 보정 계수로 리팩토링
  - 어깨 보정 ×3.0 (landmark ~0.9a 위치), 허리 보정 ×7.0 (hip landmark ~0.5a 위치)
  - 보정 후 waist_depth_cm: 10.47cm (합리적 범위)
- **비동기 전환**: depth 추론을 측정 파이프라인에서 분리, non-blocking 백그라운드 실행
  - API 호출은 즉시 전송 (depth_meta=null, 고정 ratio 사용)
  - depth 완료 시 `DEPTH_ASYNC_COMPLETE` 이벤트 로그 + UI 업데이트

### 정책 회귀 5항목 통과

1. 원본 프레임 영구 저장 0건 — 파일 I/O 없음
2. TTL 24h 정책 — 계약 계층에 영구 저장 없음
3. SCHEMA_MISMATCH fail-fast — errors.py + ValidationError 핸들러 정상
4. 로그 스키마 버전 — `capture-runtime-v5`, `eventSchemaVersion=v4` 유지
5. 전체 회귀 — pytest 50 passed + node --check 통과

### GT 벤치마크 일정

- **2026-03-06 예정**: 줄자 실측 (키, 어깨 너비, 허리 너비, 상의 기장, 인심)
- 측정 항목 확정 완료, 프로토콜 수립 완료
- 1-step 전환 판단은 GT 결과 의존

### 현재 상태

- `node --check webcam-baseline/app.js` → 통과
- `python -m pytest contract_api/tests -q` → **50 passed**
- 체크리스트 §0-2(E2E), §2(Depth), §5(정책 회귀) 완료
- 잔여: §3(GT 벤치마크, 3/6), §4(1-step 전환, GT 의존)

---

## §37. GT 벤치마크 준비 작업 계획 (2026-03-05 저녁)

### 배경

- GT 벤치마크(3/6)를 효율적으로 진행하기 위한 도구/인프라 준비
- 병행하여 Phase 3 AR 오버레이 기초 조사로 다음 단계 착수 준비

### 작업 3건

#### A. MAE 산출 스크립트 (`scripts/gt_benchmark.py`)

- **목적**: GT(줄자) vs 시스템 측정값을 입력하면 부위별 MAE, 최대 오차, 편향(bias), Standard 등급 판정을 자동 산출
- **입력**: JSON 파일 (대상자별 줄자 3회 + 시스템 3회 측정값)
- **출력**: 콘솔 리포트 + JSON 결과 파일
- **판정 기준**: 핵심 치수 MAE ≤ 2.0cm, 둘레 MAE ≤ 3.5cm
- **변경 파일**: `scripts/gt_benchmark.py` (신규)

#### B. Depth 세션 프리로드

- **목적**: 카메라 초기화 완료 시 ONNX 세션을 백그라운드로 미리 로드하여, 첫 depth 추론 시 cold start(세션 로드 ~3초)를 제거
- **방법**: `init()` 함수 내 카메라/포즈 초기화 직후 `ensureDepthSession()` 비동기 호출
- **변경 파일**: `webcam-baseline/app.js`

#### C. Phase 3 AR 오버레이 사전 조사

- **목적**: GT 벤치마크와 병행하여 Phase 3 착수 시 즉시 구현 가능하도록 기술 요소 정리
- **조사 범위**:
  - Three.js + WebGL 오버레이 렌더링 기초
  - MediaPipe 33 랜드마크 → 의류 앵커포인트 매핑 테이블 설계
  - TPS(Thin Plate Spline) vs 어핀 워핑 비교
  - BodyScale 측정값 → 의류 스케일 매핑 설계
- **산출물**: `docs/ar-overlay-research.md`

---

## §38. 첫 브라우저 실기 결과 (모델 없이) (2026-03-05)

- 날짜: 2026-03-05
- 로그: `docs/archive/body_measure_log.json`

### 측정 결과 (성공 — 2회차)

| 항목 | 값 |
|------|-----|
| status | pass |
| accuracyGrade | standard |
| depthMeta | null (모델 없이) |
| 어깨 너비 | 41.01 cm |
| 허리 너비 | 22.23 cm |
| 어깨 depth (side alignment) | 11.61 cm |
| 허리 depth (side alignment) | 10.52 cm |
| 어깨 둘레 | 78.53 cm |
| 허리 둘레 | 46.73 cm |
| 팔 길이 (좌/우) | 61.48 / 59.66 cm |
| 다리 길이 (좌/우) | 80.53 / 79.64 cm |
| 몸통 길이 | 57.57 cm |
| 인심 | 80.06 cm |
| trackingConfidence | 0.997 |
| spineAxisStability | 0.987 |

### 환경 품질

| 항목 | 값 |
|------|-----|
| 해상도 | 1280×720 |
| FPS | ~22 |
| 포즈 감지 latency | ~10ms |
| 로그 스키마 | capture-runtime-v5, v4 |

### 발견된 이슈

1. **foot_y_ratio > 1**: 1회차 SCHEMA_MISMATCH → clamp 수정으로 해결
2. **UNSTABLE_POSE**: kpConfidence 0.58 < kpMin 0.6 → 감도 튜닝 대상

---

## §39. 감도 파라미터 현황 (2026-03-05)

### 현재 값

```javascript
// POSE_THRESHOLDS (app.js L87)
kpMin: 0.6          // 정면 KP 신뢰도 하한
kpMinSide: 0.3      // 측면 KP 신뢰도 하한
motionMax: 0.015     // 최대 허용 모션
stableWindow: 10     // 게이트 통과 안정 프레임

// BODY_SCALE_BETA (app.js L2674)
BODY_SPAN_MIN: 0.50  // 전신 최소 비율
ALIGN_STABLE_N: 15   // 정렬 안정 프레임
GRADE_THRESHOLDS.standard:
  minTrackingConfidence: 0.65
  minGuideScore: 70
  minSpineStability: 0.45
  maxMotionScore: 0.03
```

### 튜닝 방향

Depth 모델 도입 후 환경이 달라지므로 (추론 시간, 프레임 드랍 등) 실기 테스트 후 조정 예정.

**관대화 후보** (성공률 낮을 시):
- `kpMin` 0.6 → 0.5
- `BODY_SPAN_MIN` 0.50 → 0.40
- `ALIGN_STABLE_N` 15 → 10
- `stableWindow` 10 → 8

**엄격화 후보** (정확도 낮을 시):
- `motionMax` 0.015 → 0.01
- `minGuideScore` 70 → 80

---

## §40. 다음 작업 순서 (2026-03-06)

1. Depth ONNX 브라우저 실기 → latency 판정
2. 감도 파라미터 튜닝 (Depth 환경)
3. GT 벤치마크 15세트
4. 1-step 전환 Go/No-Go
5. 정책 회귀 확인
6. → AR 2D MVP Go Gate 판정

---

## §41. service.py 버그 수정 + GT 도구 완성 + 문서 통합 (2026-03-08)

### service.py 버그 2건 수정

- **L835 `side_alignment.stable_pass_count` None 접근**
  - 현상: `side_alignment`가 `None`인 경우 `.stable_pass_count` 속성 접근 시 `AttributeError` 발생 가능
  - 수정: Optional 체인 가드 추가 (`if side_alignment and side_alignment.stable_pass_count`)

- **L1040 `accuracy_grade_met` 단일 소스 통합**
  - 현상: `accuracy_grade_met` 필드가 `grade_gate_passed` 판정과 `status == PASS` 판정 두 곳에서 독립적으로 설정되어 불일치 가능성 존재
  - 수정: `accuracy_grade_met = grade_gate_passed and status == PASS` 단일 소스로 통합

### app.js depth 프리로드 오류 로깅 개선

- 기존: `ensureDepthSession().catch(() => {})` — 오류 무시
- 변경: `.catch((err) => console.warn('[Depth Preload]', err))` — 오류 로깅
- 목적: cold start 실패 원인 디버깅 가능성 확보

### gt_benchmark.py 등급 임계값 확장 + --grade 인자

- 기존: standard 등급 임계값만 존재
- 추가: premium(핵심 ≤1.0cm, 둘레 ≤2.0cm) / estimate(핵심 ≤5.0cm, 둘레 ≤8.0cm) 임계값
- `--grade {premium,standard,estimate}` CLI 인자 추가 (기본값: standard)
- 출력 리포트에 선택된 등급 기준 명시

### docs/ar-overlay-research.md 완성

- §37-C에서 계획한 Phase 3 AR 오버레이 사전 조사 문서 완성
- 내용: Three.js + WebGL 기초, MediaPipe 랜드마크 → 의류 앵커 매핑, TPS/어핀 워핑 후보, BodyScale → 의류 스케일 설계

### 문서 통합 완료

- `plans/` 디렉토리 전체 삭제 (plans/task.md, plans/checklist.md, plans/history.md)
- `docs/` 가 유일한 정규 문서 위치로 확정
- MEMORY.md, plan.md 반영 완료

### 현재 상태 (2026-03-08)

```
완료: Phase 2B 코드/도구/문서 기반 작업 전체
잔여: GT 벤치마크 실행 (5명×3회), 감도 파라미터 튜닝, 1-step 전환 Go/No-Go
다음: AR 2D 오버레이 MVP (Go Gate 통과 후)
```

---

## §42. 온라인 전용 모드 확정 및 스프린트 재편 (2026-03-09)

### 배경 — 센서 미도착으로 오프라인 모드 보류

- 오프라인 센서(HC-SR04 초음파 센서, Raspberry Pi 4) 미도착으로 Track S(센서 스테이션) 테스트 불가
- 센서 없이 Premium 등급(±1cm) 검증 불가 → Track S 관련 작업 전면 보류
- 현재 완성도가 높은 Track W(브라우저 웹캠 + Depth Anything ONNX)를 온라인 전용 모드로 완성하는 방향으로 스프린트 재편

### 결정 사항

| 항목 | 결정 |
|------|------|
| Track W (온라인) | **최우선 완성** — 브라우저 웹캠 + Standard 등급 (±2cm) |
| Track S (오프라인) | **전면 보류** — 센서 도착 시까지 모든 작업 중단 |
| Premium 등급 (±1cm) | **보류** — Track S 활성화 이후 재개 |
| AR 2D MVP | **온라인 모드 Go Gate 통과 후 즉시 착수** |

### 온라인 전용 모드 아키텍처 확정

```
브라우저 웹캠 (Chrome/Edge, 720p+)
  → MediaPipe BlazePose (33 KP, 30fps+)
  → 품질/정렬 게이트 (2-step: front + side)
  → Depth Anything V2 Small ONNX (WASM 비동기, shoulder/waist depth)
  → FastAPI 계약 API (Standard 등급, ±2cm 핵심, ±3.5cm 둘레)
  → AR 2D 오버레이 (Three.js + TPS 워핑 + 사이즈 추천)
```

### 남은 작업 (온라인 전용 스프린트)

1. **Depth ONNX 브라우저 실기 검증** — latency 판정, depth_source 확인
2. **감도 파라미터 튜닝** — 성공률 ≥80% 달성
3. **GT 벤치마크 실행** — 최소 6세트 MAE 리포트
4. **1-step 전환 Go/No-Go** — GT 결과 기반 판단
5. **AR 2D 오버레이 MVP** — Three.js + TPS + 사이즈 추천 UI

### 문서 갱신 내용

- `docs/task.md`: 온라인 전용 모드 선언 + 5-step 작업 계획 전면 재작성
- `docs/checklist.md`: 온라인 전용 모드 체크리스트 재편 (센서 항목 보류 표시)
- `MEMORY.md`: 온라인 전용 모드 결정 반영

## §43. MPU6050 틸트 감지 + cos(θ) 보정 구현 + 오프라인 사전 검증 계획 (2026-03-09)

### 배경 — 센서 설치 틸트 오차 문제

센서 스테이션(RPi4 + HC-SR04)에서 카메라/센서가 수평이 아닌 경우 거리 측정 왜곡 발생:
- 5° 틸트 → 150cm에서 -0.6cm 오차
- 10° 틸트 → -2.3cm 오차
- GY-271(QMC5883L)은 지자기센서로 틸트 측정 불가 → MPU6050(6축 IMU) 필요

### 구현 내용 — `scripts/sensor_server.py`

| 구성 요소 | 설명 |
|-----------|------|
| 상수 추가 | MPU6050 addr=0x68, 1Hz 폴링, 15° 경고, 2초×10Hz 캘리브레이션 |
| `_MockTiltSensor` | `--mock-tilt-deg` 고정 틸트 반환 |
| `_RealTiltSensor` | smbus2 I2C → accel XYZ → pitch = atan2(ax, sqrt(ay²+az²)) |
| `TiltPoller` | asyncio 1Hz 폴러, calibrate() 중앙값 오프셋, get_tilt() 접근자 |
| `SensorPoller` 수정 | tilt_poller 파라미터, `median_mm × cos(tilt_deg)` 보정, TILT_WARNING |
| `/sensor/tilt` 엔드포인트 | `{"tilt_deg": float, "status": "OK"\|"TILT_WARNING"\|"MPU6050_UNAVAILABLE"}` |
| CLI | `--mock-tilt-deg <float>`, `--mock` 시 자동 0° mock |
| Graceful fallback | MPU6050 미연결 → 경고 1회, 보정 미적용 (cos(0)=1), 하위 호환 100% |

### 배선 가이드 업데이트 — `docs/sensor-station-wiring-test-guide.md`

- BOM에 MPU6050 추가
- I2C 배선도: Pin 1(3.3V), Pin 3(SDA), Pin 5(SCL), Pin 9(GND)
- 핀맵: 4핀→8핀 확장
- 테스트 항목: i2cdetect, mock 틸트 0°/5°/20° 검증

### 검증

- Python 구문 검증 통과
- pytest 50 passed (회귀 없음)
- node --check 통과

### 오프라인 사전 검증 계획 — RPi4 + 웹캠 (센서 없음)

**하드웨어 현황**: RPi4 보유, USB 웹캠 보유, 9V 배터리 + USB-C 케이블 보유.
HC-SR04, MPU6050, 점퍼선/브레드보드 미도착.

**전원 주의**: 9V 배터리 → RPi4 USB-C 직결은 **절대 금지** (5V 3A 필요, 9V 인가 시 보드 손상).
스마트폰 충전기(5V 2A+) + USB-C 케이블 사용 권장.

**테스트 가능 범위 (센서 없이)**:

| Phase | 내용 | 목적 |
|-------|------|------|
| S-1 | RPi4 부팅 + OS 검증 | 하드웨어/OS 정상 확인 |
| S-2 | USB 웹캠 인식 + 프레임 캡처 | 웹캠 디바이스 + OpenCV 동작 |
| S-3 | sensor_server.py Mock 모드 | 틸트 보정 포함 전체 Mock 테스트 |
| S-4 | contract_api RPi4 실행 | FastAPI + pytest 50 passed |
| S-5 | 네트워크 통합 | 노트북 → RPi4 API 호출 |
| S-6 | 성능 프로파일링 | CPU/메모리/온도 확인 |

### 문서 갱신 내용

- `docs/task.md`: 이중 트랙(Track W + Track S) 재편, 오프라인 사전 검증 6-phase 계획 추가
- `docs/checklist.md`: Track S 사전 검증 체크리스트 추가, 보류 항목 업데이트
- `docs/history.md`: §43 기록

## §44. Step 1 Depth ONNX 브라우저 실기 검증 완료 (2026-03-08)

### 검증 결과

| 항목 | 결과 | 판정 |
|------|------|------|
| ONNX 세션 생성 | provider: wasm (WebGL int64 미지원 → WASM 폴백) | PASS |
| Depth 추론 | `depth_anything_onnx` 정상 출력 | PASS |
| latency_ms | 6713ms (budget 10,000ms 이내, non-blocking) | PASS |
| shoulder_depth_cm | 2.26cm (semiMinor=0.0038, 비현실적) | 정면 한계 |
| waist_depth_cm | null (semiMinor=0) | 정면 한계 |
| subject_distance_m | ~2.6m (centerM 기반) | 물리적 정확 |

### 버그 수정

- `shouldEvaluateDepthAssist`: standard/premium 등급에서 품질이 높을 때 depth가 skip되던 버그 수정.
  기존: quality 지표(trackingConfidence, spineStability, guideScore) 기반 조건부 실행.
  수정: estimate 등급 외에는 항상 `true` 반환.

### 핵심 발견 — 정면 depth map의 물리적 한계

정면 뷰에서 depth map의 어깨 중앙(2.599m)과 가장자리(2.603m) 차이는 **4mm**.
거리 2.6m에서 정면 인체는 거의 평면으로 관측되므로, elliptical-section 모델로
신체 두께(~25cm)를 복원하는 것은 물리적으로 불가능.

**Step 4 Go/No-Go 판단 근거 #1**: 정면 depth 단독 → body thickness 추정 불가 → 1-step 전환 No-Go 유력.

### 개선 사항

- `depthMeta`에 `subject_distance_m` 필드 추가 (카메라-피사체 거리, scale 검증 용도)
- depth 비교 로그를 항상 출력하도록 변경 (depthResult null 포함)

## Track W Step 1~4 완료 + Phase 2C 실루엣 구현 (2026-03-09)

### GT 벤치마크 (Step 3) 결과
- 측정일: 2026-03-09, 피험자: LJY, 6세트
- 길이 항목: 재현성 우수 (CV <1~3%), 고정 보정으로 ±5% 달성 가능
- 너비 항목: 어깨 -17%, 허리 -54% — keypoint 구조적 과소추정
- 둘레 항목: -35~62% — 너비 과소 + depth 부재로 붕괴
- 판정: CONDITIONAL PASS

### 1-step 전환 NO-GO (Step 4)
- 정면 depth map body thickness: shoulder 2.79~17.64cm, waist 2.27~4.83cm (불안정)
- Latency: 6370~6588ms (budget 1500ms 초과)
- 2-step(front+side) 유지 확정
- depth는 카메라 거리 추정 (subject_distance_m) 보조로만 활용

### Phase 2C: 체표면 실루엣 기반 측정 구현
- 문제: keypoint = 관절 중심, 체표면 경계와 차이 (어깨 ~8cm, 허리 ~25cm)
- 해결: PoseLandmarker 세그멘테이션 마스크에서 실루엣 너비 추출
- 변경 파일:
  - `webcam-baseline/app.js`: 마스크 활성화, 실루엣 추출 함수 2개, 캡처 연결, 페이로드
  - `contract_api/contracts.py`: 5개 Optional 필드 추가
  - `contract_api/service.py`: 실루엣 우선 로직, BMI factor 추가, depth ratio 추가
  - `contract_api/tests/test_webcam_body_scale.py`: 9건 추가 (59 passed)
- 하위 호환: 실루엣 없으면 기존 keypoint 동작 유지
- 다음: 실루엣 기반 GT 재벤치마크 (너비 ≤5%, 둘레 ≤10% 목표)

## Phase 2D: 수식 검증 + 상수 캘리브레이션 (2026-03-09)

### 배경

실루엣 화면 시각화 완성 후 런타임 로그를 분석한 결과, sil/kp 비율이 비정상적으로 높아
(허리 sil/kp ratio ~3.2x) 기존 수식/상수의 신뢰성 점검 필요성이 대두됨.
신뢰 가능한 학술 자료(RoyMech British 50th percentile, 인체측정학 논문) 기반 전면 검증 실시.

### 검증 결과

| 항목 | 기존값 | 수정값 | 근거 |
|------|--------|--------|------|
| `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS["shoulder"]` | 0.65 | **0.60** | RoyMech biacromial depth/breadth ~0.60 |
| `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS["waist"]` | 0.75 | **0.71** | RoyMech abdominal depth/hip breadth ~0.71 |
| `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS_SILHOUETTE["shoulder"]` | 0.55 | **0.58** | 실루엣 체표면 > 골격 → 0.60보다 약간 낮게 |
| `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS_SILHOUETTE["waist"]` | 0.40 | **0.65** | **치명적 오류 수정**: 0.40은 비현실적 (GT ~0.71) |
| `DEFAULT_BMI_CIRCUMFERENCE_FACTOR` | 0.80 | **0.88** | BMI 22(정상 체형) 기준 순수 타원 대비 ~7% 과대추정 보정 |
| BMI factor 함수 | 4단계 step function | **연속 선형 보간** `_lerp_bmi_factor()` | BMI 경계에서 불연속 점프 제거 |

### Ramanujan 근사식 — 확인 완료

```
P ≈ π(a+b)[1 + 3h/(10 + √(4-3h))], h = ((a-b)/(a+b))²
```
- Ramanujan's second approximation, 오차 O(λ¹⁰) — 수식 정확성 확인

### BMI factor 연속 보간 (`_lerp_bmi_factor`)

기존 step function (4단계 이산 점프):
```python
BMI < 18.5 → 0.70  |  18.5~25 → 0.80  |  25~30 → 0.88  |  ≥30 → 0.95
```

신규 연속 보간 (6개 breakpoint, 선형 interpolation):
```python
# keypoint: (15→0.80, 18.5→0.84, 22→0.88, 25→0.91, 30→0.94, 40→0.96)
# silhouette: (15→0.88, 18.5→0.90, 22→0.91, 25→0.92, 30→0.93, 40→0.95)
```

### 실루엣 시각화 구현 (Phase 2C 보조)

- OffscreenCanvas 기반 실루엣 마스크 오버레이 (emerald 20% opacity)
- 어깨/허리 높이 수평 측정선 (orange dashed)
- 스켈레톤 간소화: 실루엣 활성 시 핵심 6개 관절만 표시 (어깨2+고관절2+발목2)
- 런타임 로그에 실루엣 메트릭 추가 (sil/kp ratio, px 값)

### 코드 변경

- `contract_api/service.py`:
  - `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS` 값 수정 (0.65→0.60, 0.75→0.71)
  - `WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS_SILHOUETTE` 값 수정 (0.55→0.58, 0.40→0.65)
  - `DEFAULT_BMI_CIRCUMFERENCE_FACTOR` 0.80→0.88
  - `_lerp_bmi_factor()` 신규 함수 (연속 선형 보간)
  - `bmi_circumference_factor()` / `bmi_circumference_factor_silhouette()` breakpoint 테이블 교체
- `webcam-baseline/app.js`:
  - 실루엣 마스크 오버레이 렌더링 (OffscreenCanvas → drawImage 스케일업)
  - 측정 밴드 수평선 (어깨/허리 Y좌표)
  - 실루엣 활성 시 스켈레톤 간소화
  - `pushMetricLog()`에 실루엣 메트릭 9개 필드 추가
- `contract_api/tests/test_webcam_body_scale.py`:
  - 11개 테스트 기대값 업데이트 (연속 보간 + 신규 상수 반영)
  - 59 passed 확인
- `scripts/analyze_silhouette_log.mjs`: 실루엣 로그 분석 스크립트 신규

---

## §45. GT 벤치마크 6명 통합 결과 (2026-03-09)

### 측정 개요

- 측정일: 2026-03-09 11:44~14:14 KST
- 피험자: 6명 (LJY, BYG, JS, MJ, MW, YJ) × 5회 = 30세트
- 시스템: webcam-baseline (실루엣 기반, Phase 2D 상수 캘리브레이션 적용)
- 모드: live (front + side 2-step), accuracy_grade: standard

### 피험자 프로필

| 이니셜 | 키(cm) | 체중(kg) | 어깨GT | 허리GT | BMI |
|--------|--------|----------|--------|--------|-----|
| LJY | 176.5 | 90 | 47.0 | 47.0 | 28.9 |
| BYG | 167.0 | 65 | 47.0 | 32.0 | 23.3 |
| JS | 168.0 | 58 | 43.0 | 27.0 | 20.5 |
| MJ | 176.0 | 89 | 44.5 | 34.0 | 28.7 |
| MW | 168.0 | 76 | 45.5 | 32.0 | 26.9 |
| YJ | 170.0 | 68 | 43.0 | 34.0 | 23.5 |

### 이상치 탐지

- 심각한 이상치 2건 (GT 대비 ±100% 이상): BYG run2(+218%), BYG run4(+135%)
- 중간 이상치 5건 (GT 대비 ±50% 이상): LJY run1, BYG run5, MJ run2, JS run5, MW run1
- **이상치 비율: 7/30 runs (23%) — 매우 높음**

### 전체 통합 오차 (이상치 2건 제외, 28세트)

| 항목 | GT 평균 | 시스템 평균 | MAE | 오차% | 등급 |
|------|---------|-----------|-----|-------|------|
| 어깨 너비 | 44.9 | 52.0 | 13.3 | +15.9% | FAIL |
| 허리 너비 | 34.5 | 62.0 | 27.5 | +79.7% | FAIL |
| 어깨 둘레 | 100.1 | 111.3 | 21.0 | +11.2% | FAIL |
| 허리 둘레 | 93.0 | 120.1 | 35.2 | +29.2% | FAIL |
| 팔 길이 | 48.2 | 56.6 | 10.1 | +17.4% | FAIL |
| 다리 길이 | 89.8 | 74.3 | 15.6 | -17.3% | FAIL |
| 몸통 | 46.2 | 58.7 | 12.5 | +27.1% | FAIL |
| **인심** | **71.4** | **74.2** | **5.5** | **+3.9%** | **PASS** |

> Standard 등급 기준: 핵심 치수 MAE ≤ 2.0cm, 둘레 MAE ≤ 3.5cm
> **현재 달성: 인심만 PASS, 나머지 전항목 FAIL**

### Phase 2C/2D 대비 변화 (keypoint → 실루엣)

| 항목 | keypoint 오차 | 실루엣 오차 | 변화 |
|------|-------------|-----------|------|
| 어깨 너비 | -16.9% (과소) | +15.9% (과대) | 방향 반전 (pendulum) |
| 허리 너비 | -53.8% (과소) | +79.7% (과대) | 방향 반전 (심각) |
| 다리 | -5~7% (과소) | -17~18% (과소) | 악화 |
| 인심 | +8.7% (과대) | +3.9% (과대) | **개선** |

### 근본 원인 3가지

1. **실루엣 너비 과대 추정**: 정면 자세에서 팔이 몸통 옆에 있으면 실루엣이 팔+체간 전체 폭을 측정. 실제 허리 32cm인데 62cm로 측정 (팔+손 포함)
2. **scale_cm_per_px 불안정**: front→side 전환 시 pixel_height가 비정상값으로 잡히면 scale이 왜곡 → 전항목 동비율 증폭/축소 → 23% 이상치
3. **landmark↔체표면 오프셋**: MediaPipe hip=고관절 중심(대전자보다 내측·상방) → 다리 과소, shoulder=glenohumeral(어깨끝보다 안쪽) → 팔 과대, hip landmark가 골반 상단보다 ~10cm 아래 → 몸통 과대

### 산출물

- `docs/gt_benchmark_6subjects.md`: 전체 분석 리포트
- 피험자별: `docs/{id}_gt.md` (6개), `webcam-baseline/logs/{id}_gt_data.json` (6개)
- 로그: `webcam-baseline/logs/{id}_gt_log_{1~5}.json` (30개)

---

## §46. Phase 2E 보정 계획 수립 (2026-03-09)

### 배경

GT 벤치마크 6명 30세트 분석 결과, 현재 파이프라인으로 Standard 등급(±2cm) 달성 불가.
3가지 구조적 문제(실루엣 팔 포함, scale 불안정, 길이 오프셋)에 대한 단계적 보정 계획을 수립.

### Phase 2E 구조

| 단계 | 우선순위 | 대상 문제 | 기대 효과 |
|------|---------|----------|----------|
| E-1 | P0 (즉시) | scale 불안정 + 이상치 | 이상치율 23% → <5% |
| E-2 | P1 (단기) | 실루엣 팔 포함 → 너비/둘레 과대 | 허리 너비 +80% → ±10% |
| E-3 | P2 (중기) | landmark↔체표면 오프셋 → 길이 편향 | 팔/다리/몸통 오차 ±5% 이내 |
| E-4 | 검증 | GT 재벤치마크 | Standard 등급 달성 확인 |

### E-1: Scale 안정화 + 해부학적 타당성 검증 (P0)

**변경 파일**: `contract_api/service.py`, `webcam-baseline/app.js`

1. `scale_cm_per_px` 하한 추가 (현재 상한 10.0만 존재)
   - 유효 범위: 0.05 ~ 0.25 cm/px (720p 기준 전신 ~500px → scale ~0.35, 최소 300px → ~0.59)
   - 범위 이탈 시 `quality_gate["measurable"] = False`

2. 해부학적 타당성 범위 검증 (service.py)
   - 어깨 너비: 25~75cm (성인 남녀 범위)
   - 허리 너비: 20~65cm
   - 팔 길이: 30~80cm
   - 다리 길이: 50~120cm
   - 몸통: 25~70cm
   - 인심: 40~100cm
   - 둘레: 너비의 1.5~4.0배 범위
   - 범위 이탈 항목은 해당 부위만 null 처리 (전체 reject가 아닌 부분 무효화)

3. side 캡처 품질 게이트 강화 (app.js)
   - side 전환 후 최소 안정 프레임 수 강화
   - pixel_height 급변(±30% 이상) 시 재캡처 요구

### E-2: 팔 제외 실루엣 — Keypoint 체간 클리핑 (P1)

**변경 파일**: `webcam-baseline/app.js`

1. `extractTorsoSilhouetteWidthAtY(mask, y, landmarks)` 신규 함수
   - 기존 `extractSilhouetteWidthAtY()`는 전체 실루엣 좌우 경계 사용
   - 신규: 해당 Y 높이의 실루엣 범위를 keypoint 기반 체간 경계로 클리핑
   - 어깨 높이: shoulder landmark(11,12) x좌표 ± anthropometric margin(4cm → ~15px)
   - 허리 높이: hip landmark(23,24) x좌표 ± margin(8cm → ~30px)
   - 클리핑 범위 내 실루엣 좌우 경계만 사용

2. 하이브리드 너비 = max(keypoint 너비, 클리핑된 실루엣 너비)
   - keypoint(과소) < clipped silhouette ≤ full silhouette(과대) 중 중간값 기대
   - full silhouette은 폴백으로만 유지

### E-3: GT 기반 길이 보정 계수 (P2)

**변경 파일**: `contract_api/service.py`

GT 6명 데이터 회귀 분석 기반 체계적 보정 계수 도입:

| 부위 | 시스템 편향 | 보정 계수 | 적용 수식 |
|------|-----------|----------|----------|
| 팔 길이 | +17.4% (과대) | ×0.85 | `arm_cm = raw_arm_cm * 0.85` |
| 다리 길이 | -17.3% (과소) | ×1.20 | `leg_cm = raw_leg_cm * 1.20` |
| 몸통 길이 | +27.1% (과대) | ×0.78 | `torso_cm = raw_torso_cm * 0.78` |
| 인심 | +3.9% (과대) | ×0.96 | `inseam_cm = raw_inseam_cm * 0.96` |

- 보정 계수를 `WEBCAM_LENGTH_CORRECTION_FACTORS` 상수 dict로 관리
- 보정 적용 여부를 `webcam_meta`에 `length_correction_applied: bool` 로 기록
- 너비/둘레 보정은 E-2(팔 클리핑)가 선행되어야 하므로 E-3에서는 길이만 대상

### E-4: GT 재벤치마크

- E-1~E-3 코드 반영 후 동일 6명 × 5회 재측정
- 목표: 핵심 치수 MAE ≤ 2.0cm, 둘레 MAE ≤ 3.5cm (Standard 등급)
- 이상치율 <5%

### 문서 갱신

- `docs/task.md`: Phase 2E 작업 계획 추가
- `docs/checklist.md`: Phase 2E 체크리스트 추가
- `docs/history.md`: §45~§46 기록

---

## §47. 프로덕션 스캐폴딩 완료 (2026-03-09)

### 배경

설계 문서(AR_BODY_TRACKING, WEBAR_ARCHITECTURE, TECH_STACK_AND_ARCHITECTURE 등 7개)가 v2.2까지 갱신 완료.
기존 `webcam-baseline/`(Vanilla JS 프로토타입)과 `contract_api/`(Python 측정 로직)만 존재하던 상태에서,
프로덕션용 `frontend/` + `backend/` + `infra/` 3개 디렉토리를 생성하고 전체 스캐폴딩을 완료.

### 기술스택 확정 (8개 핵심 결정)

| # | 결정 | 선택 | 근거 |
|---|------|------|------|
| 1 | FE 패키지 관리 | pnpm 10.x | 디스크 효율, 엄격한 의존성 |
| 2 | BE 패키지 관리 | uv | pip 대비 10-100x 빠름, lock 파일 |
| 3 | 모노레포 구조 | 단일 리포, 디렉토리 분리 | frontend/ + backend/ + infra/ |
| 4 | Three.js 버전 | 0.172.0 (pinned) | R3F 8.x + drei 9.x + three-vrm 3.x 호환 |
| 5 | React 버전 | React 18.3 | R3F 9.x는 React 19 필요, 안정성 우선 |
| 6 | Kalidokit | 인라인 포크 | v2 MediaPipe 어댑터 필요 |
| 7 | ONNX 캐싱 | IndexedDB (idb-keyval) | ~100MB 모델 재다운로드 방지 |
| 8 | 마이그레이션 | 점진적 | webcam-baseline 수식/상수 → TS 포팅 |

### 버전 호환성 체인

```
React 18.3.1 → @react-three/fiber 8.18.0 → three 0.172.0
  ├─ @types/three 0.172.0
  ├─ @react-three/drei 9.122.0
  ├─ @pixiv/three-vrm 3.5.0
  └─ @react-three/rapier 1.5.0
@mediapipe/tasks-vision 0.10.32
onnxruntime-web 1.24.3
Zustand 5.0.11 / TanStack Query 5.90.21
TypeScript 5.9.3 / Vite 6.4.1 / Tailwind 3.4.19

FastAPI 0.135.1 / SQLAlchemy 2.0.48 / asyncpg 0.31.0
Alembic 1.18.4 / Pydantic 2.12.5 / PyJWT 2.11.0
PostgreSQL 16 / Redis 7 / nginx 1.27
```

### Frontend 생성 파일 (38개)

- 설정: `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `tailwind.config.ts`, `postcss.config.js`, `index.html`, `.env.example`
- 엔트리: `src/main.tsx`, `src/App.tsx`, `src/index.css`, `src/vite-env.d.ts`
- AR 코어 (9 셸): `src/ar/BodyTracker.ts`, `PersonTracker.ts`, `LightEstimator.ts`, `PoseMapper.ts`, `BodyMeasurer.ts`, `QualityGate.ts`, `BodyMeshManager.ts`, `ClothSimulator.ts`, `GarmentLoader.ts`, `index.ts`
- 씬 (4): `src/scene/TryOnScene.tsx`, `CameraFeed.tsx`, `LightingSetup.tsx`, `MaterialVariant.tsx`
- 컴포넌트 (4): `GarmentSelector.tsx`, `SizeSelector.tsx`, `FitOverlay.tsx`, `LoadingOverlay.tsx`
- 훅 (3): `useBodyTracking.ts`, `useGarment.ts`, `useFitEvaluation.ts`
- 상태 (2): `tryOnStore.ts`, `catalogStore.ts`
- Kalidokit (1): `src/lib/kalidokit/index.ts`
- 타입 (1): `src/types/index.ts`

### Backend 생성 파일 (19개)

- 설정: `pyproject.toml`, `alembic.ini`, `Dockerfile`, `.env.example`
- 코어: `app/main.py`, `app/config.py`, `app/core/database.py`, `app/core/security.py`, `app/core/redis.py`
- API: `app/api/v1/auth.py`, `garments.py`, `measurements.py`, `fitting.py`
- 모델: `app/models/user.py`, `garment.py`, `measurement.py`
- 서비스: `app/services/auth_service.py`, `garment_service.py`, `measurement_service.py`
- Alembic: `alembic/env.py`, `alembic/script.py.mako`

### Infra 생성 파일 (6개)

- `docker-compose.yml` (6 서비스: nginx, api, postgres, redis, prometheus, grafana)
- `docker-compose.dev.yml` (개발 오버라이드 — 핫리로드)
- `nginx/nginx.conf` (HTTPS + COOP/COEP + 리버스 프록시 + SPA)
- `prometheus/prometheus.yml`
- `nginx/ssl/.gitkeep`, `grafana/provisioning/.gitkeep`

### 검증 결과

| 항목 | 결과 |
|------|------|
| `pnpm install` | 326 패키지 설치 완료 |
| `pnpm build` (tsc + vite) | 빌드 성공 — three-core 689KB, r3f 275KB |
| `uv sync` | 35 패키지 설치 완료 |
| FastAPI import | `AutoFit API v0.1.0` 정상 생성 |
| `.gitignore` 갱신 | frontend/dist, backend/.venv, infra/ssl 패턴 추가 |

### Vite 빌드 설정 핵심

- **COOP/COEP 헤더**: SharedArrayBuffer 활성화 (ONNX WASM 멀티스레드 필수)
- **수동 청크 분할**: three-core, r3f, mediapipe, onnx, vrm
- **onnxruntime-web**: optimizeDeps 제외 (WASM 번들링 방지)
- **@/* 경로 별칭**: `src/*` 매핑

### AR 코어 모듈 설계 요약

| 모듈 | 역할 | 상태 |
|------|------|------|
| BodyTracker | MediaPipe v2 Pose Landmarker 래퍼 | 셸 (인터페이스 정의) |
| PersonTracker | 사람 세그멘테이션 (실루엣 마스크) | 셸 |
| LightEstimator | 카메라 영상 조명 추정 | 셸 |
| PoseMapper | v2 landmarks → VRM 본 회전 (Kalidokit 어댑터) | 셸 |
| BodyMeasurer | service.py TS 포팅 (BMI 보간, Ramanujan, depth ratios) | 셸 (상수 정의 완료) |
| QualityGate | contracts.py 품질 게이트 포팅 | 기본 구현 완료 |
| BodyMeshManager | VRM 모델 로딩 + 본 업데이트 | 셸 |
| ClothSimulator | rapier 기반 옷감 물리 시뮬레이션 | 셸 |
| GarmentLoader | GLB/GLTF 의류 모델 로딩 + 캐싱 | 셸 |

### Kalidokit v2 어댑터 전략

3-Tier 대응:
- Tier A (우선): 얇은 어댑터 (v2 → v1 포맷 변환 후 Pose.solve()) — 1일
- Tier B (폴백): 인라인 포크 (내부 로직 직접 수정) — 2-3일
- Tier C (탈출구): 직접 쿼터니언 계산 — 1주

### 다음 단계

1. **Step 5: Kalidokit PoC** (HIGH 위험도) — v2 어댑터 구현 + VRM 본 회전 테스트
2. **Step 6: 측정 로직 포팅** — service.py → BodyMeasurer.ts, Python↔TS ±0.01cm 동일성 검증
3. **Phase 2E** (병행) — Scale 안정화 + 팔 클리핑 + 길이 보정 + GT 재벤치마크

### 문서 갱신

- `plan.md`: Phase 3 스캐폴딩 + 기술스택 확정 반영, 전체 재구성
- `docs/task.md`: 프로덕션 스캐폴딩 완료 스프린트로 전면 갱신
- `docs/checklist.md`: Phase 3 체크리스트 추가, Step 5~8 미래 작업 추가
- `docs/history.md`: §47 기록

---

## §48 — 기획 문서 정밀 검토 및 이슈 대처 계획 수립 (2026-03-09)

### 배경

프로덕션 스캐폴딩 완료(§47) 이후, AR 코어 구현 착수 전에 `docs/design/`과 `docs/planning/`
전체 설계 문서를 시니어 개발자 관점에서 정밀 검토. 구현 착수 시 문제가 될 수 있는 이슈 8건 발견.

### 발견 이슈 요약

| # | 이슈 | 긴급도 | 영향 범위 |
|---|------|--------|-----------|
| 1 | Kalidokit v2 PoC 블로커 경로 미명시 | **즉시** | `AR_BODY_TRACKING.md`, `REQUIREMENTS_SPECIFICATION.md` |
| 2 | Body Measurer → Fit Evaluation 포팅 계약 불명확 | 중간 | `WEBAR_ARCHITECTURE.md` |
| 3 | Depth P2 분류와 현 구현 상태 불일치 | 높음 | `REQUIREMENTS_SPECIFICATION.md`, `TECH_STACK_AND_ARCHITECTURE.md` |
| 4 | 실루엣 측정 → Three.js depth buffer 연동 누락 | 중간 | `AR_BODY_TRACKING.md` |
| 5 | Depth 추론 성능 수치 혼재 (초기화 vs 추론) | 낮음 | `REQUIREMENTS_SPECIFICATION.md` |
| 6 | PersonTracker 재식별(Stage 3) 우선순위 충돌 P0 vs "시간 내 최대" | 높음 | `REQUIREMENTS_SPECIFICATION.md`, `TECH_STACK_AND_ARCHITECTURE.md` |
| 7 | VRM 바디 프리셋 12종 매핑 알고리즘 설계 공백 | 중간 | `AR_BODY_TRACKING.md`, `ASSET_PIPELINE.md` |
| 8 | TRELLIS.2 → VRM 리깅 수동/자동 여부 불명확 + fallback 없음 | **즉시** | `ASSET_PIPELINE.md` |

### 핵심 판단

- **이슈 1 (Kalidokit)**: 현재 `docs/task.md` Step 5에 Tier A→B→C 3단계 대응 전략이 이미
  정의되어 있으나, `AR_BODY_TRACKING.md`와 `REQUIREMENTS_SPECIFICATION.md`에는 반영되지 않아
  설계 문서만 보는 팀원이 블로커 심각도를 파악하지 못할 수 있음. 설계 문서에도 동기화 필요.

- **이슈 3 (Depth 불일치)**: `webcam-baseline`에서 Depth가 Phase 2C/2D에서 이미 작동 중.
  기획서 P2 분류는 유지하되, 근거를 "기술 불확실" → "일정 우선순위"로 정정해야 함.

- **이슈 6 (재식별 우선순위)**: FR-001-12는 P0이지만 기술 문서는 "시간 내 최대" — 상충.
  Stage 1(IoU Lock)만 P0, Stage 2/3은 P1/P2로 두 문서 통일 필요.

- **이슈 8 (리깅 fallback 없음)**: 기술 위험 2번이 HIGH인데 실패 시 경로가 없음.
  CLO3D/MD 수동 의류를 fallback으로 명시하고, 리깅 N벌 소요 계획을 문서에 추가해야 함.

### 대처 계획 수립

`docs/plan.md` 섹션 10 신설, `docs/task.md` Step 9 신설, `docs/checklist.md` Step 9 체크리스트 추가.
수정 작업은 이슈 긴급도에 따라 단계적으로 진행하며, 코드 의존성이 없으므로 Step 5~8과 병행 가능.

### 문서 갱신

- `docs/plan.md`: 섹션 10 "기획 문서 이슈 대처 계획" 신설 (이슈 1~8 대처 방안 상세)
- `docs/task.md`: Step 9 "기획 문서 보완 작업" 신설
- `docs/checklist.md`: Step 9 체크리스트 신설 (9-1 긴급 ~ 9-6 낮음 순)
- `docs/history.md`: §48 기록

---

## §49 AR 코어 모듈 구현 — Step 5+6+6b 코드 완료 (2026-03-09)

### 요약

프로덕션 스캐폴딩(Phase 3) 이후, AR 코어 모듈 전체를 코드 레벨에서 구현 완료.
`tsc --noEmit` 신규 에러 0건, `vite build` 성공, Vitest 96건 전체 통과.
**단, 브라우저 실행을 통한 E2E 검증(카메라→트래킹→측정→UI)은 아직 미완.**

### Step 5: Kalidokit v2 PoC — Tier B 채택

- Kalidokit v1 API가 MediaPipe v2와 호환 불가 → Tier A(어댑터) 스킵
- **Tier B(직접 쿼터니언)** 채택:
  - `src/lib/kalidokit/index.ts` — 벡터 외적/내적 기반 쿼터니언 포즈 솔버 + 1-Euro 필터
  - `src/ar/PoseMapper.ts` — solvePose → VRM 13개 본 매핑 + 필터
  - `src/ar/BodyMeshManager.ts` — GLTFLoader + VRMLoaderPlugin VRM 로딩
- **Go/No-Go 판정 대기**: T-pose ±10°, ≥20fps, 떨림 <5° — 브라우저 실행 테스트 필요

### Step 6: 측정 로직 TS 포팅 — 96 vitest PASS

**service.py → BodyMeasurer.ts 전체 포팅 완료:**
- `lerpBmiFactor()` — BMI 연속 보간 (keypoint/silhouette 별도 브레이크포인트 6개)
- `ellipsePerimeter()` — Ramanujan II 근사 (h = ((a-b)/(a+b))²)
- `BodyMeasurer.measure()` — 전체 파이프라인:
  1. 랜드마크에서 픽셀 측정값 추출 (height, shoulder dist, waist dist, limb lengths)
  2. 3-path 스케일: refHeight(A) → worldHeight(B) → pinhole(C)
  3. 실루엣 우선 너비 + keypoint 폴백
  4. BMI factor 적용 (실루엣/키포인트 별도)
  5. Ramanujan 둘레 계산 (shoulder, waist, chest, hip)
  6. MeasurementResult 14필드 반환 (Cm 접미사 통일)

**교차 검증:**
- `scripts/cross_validate_ts_py.py` → `cross_vectors.json` (15 BMI factor + 15 circumference factor + 10 circumference = 70 vectors)
- `CrossValidation.test.ts` — 70건 모두 Python과 ±0.01cm 이내

### Step 6b: 트래킹+측정 통합 인프라

**비디오 공유 인프라:**
- `useCameraStream` 훅 신규 — getUserMedia(1280×720) + videoRef 반환
- `CameraFeed.tsx` 리팩토링 — 자체 video 생성 → 외부 videoRef/isReady props
- `TryOnScene.tsx` + `App.tsx` 연동

**BodyTracker 구현:**
- PoseLandmarker v2 + `outputSegmentationMasks: true`
- GPU→CPU 폴백 (try-catch 패턴, app.js와 동일)
- BodyTrackerResult에 segmentationMask/maskWidth/maskHeight 추가

**PersonTracker 구현:**
- 모델 로딩 제거 → 순수 연산 클래스
- `extractSilhouette()` — 마스크에서 밴드 평균(±5행) 너비 추출
- arm clipping (PoC-3) — shoulder/elbow/wrist polyline arm zone 배제, A/B 스위치

**Hooks + Store + UI:**
- `useBodyTracking` — PersonTracker 실루엣 추출 연동
- `useMeasurement` 신규 — BodyMeasurer 호출 래퍼
- `tryOnStore` — userHeightCm/userWeightKg 필드 + 액션 추가
- `useFitEvaluation` — MeasurementResult 필드명 반영 (shoulderWidth→shoulderWidthCm 등)
- `MeasurementOverlay.tsx` — 실시간 측정값 오버레이 (12수치+등급+신뢰도+소스)
- `UserInputForm.tsx` — 키/체중 입력 폼

**AR 추가 모듈 (동일 세션):**
- `GarmentWarper.ts` (PoC-2) — TPS 2D 워핑, r²·log(r) 커널, 12-16 제어점, 20×20 mesh
- `GarmentLoader.ts` — GLTFLoader + DRACOLoader + 캐시

### 빌드 + 테스트 결과

| 항목 | 결과 |
|------|------|
| `npx tsc --noEmit` | 신규 에러 0건 (기존 GarmentWarper/kalidokit strict 에러만 잔존) |
| `npx vite build` | 성공 (5.77초) |
| `npx vitest run` | 96/96 PASS (BodyMeasurer 19 + PersonTracker 7 + CrossValidation 70) |
| 59 pytest (contract_api) | 기존 유지 |

### 파일 변경 목록

| 파일 | 작업 |
|------|------|
| `frontend/src/hooks/useCameraStream.ts` | **신규** |
| `frontend/src/hooks/useMeasurement.ts` | **신규** |
| `frontend/src/components/MeasurementOverlay.tsx` | **신규** |
| `frontend/src/components/UserInputForm.tsx` | **신규** |
| `frontend/src/__tests__/BodyMeasurer.test.ts` | **신규** |
| `frontend/src/__tests__/PersonTracker.test.ts` | **신규** |
| `frontend/src/__tests__/CrossValidation.test.ts` | **신규** |
| `frontend/src/__tests__/cross_vectors.json` | **신규** |
| `scripts/cross_validate_ts_py.py` | **신규** |
| `frontend/src/ar/BodyTracker.ts` | 스텁 → 구현 |
| `frontend/src/ar/PersonTracker.ts` | 스텁 → 구현 (+ arm clipping) |
| `frontend/src/ar/BodyMeasurer.ts` | 스텁 → 전체 구현 |
| `frontend/src/ar/index.ts` | export 확장 |
| `frontend/src/scene/CameraFeed.tsx` | 외부 videoRef 수신으로 리팩토링 |
| `frontend/src/scene/TryOnScene.tsx` | videoRef/isReady props 추가 |
| `frontend/src/hooks/useBodyTracking.ts` | PersonTracker 연동 |
| `frontend/src/hooks/useFitEvaluation.ts` | 필드명 반영 |
| `frontend/src/stores/tryOnStore.ts` | userHeight/Weight 추가 |
| `frontend/src/App.tsx` | useCameraStream 연동 |

### 미완료 (다음 단계)

1. **브라우저 실행 E2E 테스트** — 카메라→트래킹→측정→UI 실시간 동작 검증
2. **Kalidokit v2 Go/No-Go 판정** — T-pose ±10°, ≥20fps, 떨림 <5°
3. **AR 2D 오버레이 통합** — GarmentWarper + 의류 에셋 + TryOnScene 연결
4. **백엔드 API 구현** (Step 8)
5. **Phase 2E GT 보정** (병행)

---

## §50 — Phase 4 구현 스프린트 계획 수립 (2026-03-09)

### 배경

§49(Step 5+6+6b 코드 완료)에서 코드 레벨 구현이 끝났으나 브라우저 실행을 통한
E2E 검증이 미완인 상태. §48(설계 문서 이슈 8건 대처)에서 도출된 작업 항목과 함께
다음 구체적인 구현 스프린트를 계획함.

### Phase 4 스프린트 구성

| 스텝 | 작업 | 착수 조건 | 기간 |
|------|------|---------|------|
| **Step 10** | 브라우저 실행 E2E 검증 + Kalidokit Go/No-Go | 즉시 | Day 1~2 |
| **Step 11** | AR 2D Overlay MVP 완성 (에셋+통합+스케일+추천) | Step 10 GO | Day 2~5 |
| **Step 12** | Phase 2E GT 보정 구현 (scale/클리핑/길이보정) | 즉시 병행 | Day 2~5 |
| **Step 13** | 백엔드 API 완성 (Auth/CRUD/Fitting/Docker) | 즉시 병행 | Day 3~7 |
| **Step 14** | Frontend-Backend 통합 (API 클라이언트+연동) | Step 11+13 | Day 5~8 |

### 주요 판단

- **Step 10 최우선**: 코드가 아무리 잘 짜여도 브라우저에서 안 돌면 무의미. Day 1에 `pnpm dev` 실행이 첫 번째 작업.

- **Kalidokit NO-GO 대응**: Tier B(직접 쿼터니언)으로 구현했으므로 NO-GO 가능성 낮으나,
  T-pose 오차 측정 결과 ±10° 초과 시 `PoseMapper.ts` 수정(Tier C) 착수. 3일 버퍼 확보.

- **Step 12 병행**: Phase 2E는 `webcam-baseline/` 코드 수정이므로 프론트엔드와 독립적. Day 1부터 병행 가능.

- **Step 13 병행**: 백엔드 스캐폴딩이 완료된 상태. 로직만 구현하면 되므로 Step 11과 병행 가능.

- **의류 에셋 병목**: Step 11의 핵심 병목은 의류 에셋 준비(배경 제거 PNG + 앵커 JSON).
  Day 2에 즉시 착수. 상용 서비스 없으면 `rembg` 로컬 실행.

### Phase 4 완료 기준

| 항목 | 기준 |
|------|------|
| Kalidokit Go/No-Go | 판정 완료 + 결과 문서화 |
| AR 2D 오버레이 | 의류 1벌 ≥30fps 실시간 오버레이 + 사이즈 추천 UI |
| Phase 2E 보정 | 이상치율 <5%, MAE ≤ 2.0cm (핵심), ≤ 3.5cm (둘레) |
| 백엔드 API | Auth/Garment/Measurement/Fitting + Docker 6-service |
| Frontend-Backend | 측정 → 저장 → 핏 평가 end-to-end 동작 |

### 문서 갱신

- `docs/plan.md`: 섹션 11 "Phase 4 구현 스프린트 상세 계획" 신설 (Step 10~14 전체)
- `docs/task.md`: "다음 스프린트: Phase 4" 섹션 신설 (Step 10~14 작업 상세)
- `docs/checklist.md`: Phase 4 체크리스트 신설 (Step 10~14 실행 체크리스트)
- `docs/history.md`: §50 기록

---

## 51) AR 코어 모듈 구현 + 기술 구현 가능성 종합 검토 (2026-03-09)

### 작업 개요

프로덕션 스캐폴딩 완료 후, AR 코어 모듈(Step 5~7)의 핵심 코드를 구현하고,
기술간 연동 포인트와 고난이도 구현 영역을 식별하는 종합 기술 검토를 수행했다.

### 기술 검토 문서 작성

**파일**: `docs/research/autofit-v2-technical-review.md`

검토 범위:

- **Part 1**: 기술간 연동 포인트 7개
  - A-1. MediaPipe Pose v2 → Kalidokit → VRM 본 회전 [HIGH]
  - A-2. 세그멘테이션 마스크 → 실루엣 너비 → 둘레 추정 [MEDIUM-HIGH]
  - A-3. Depth Anything V2 → 측정 보정 [MEDIUM]
  - A-4. 포즈 랜드마크 → 의류 앵커 → TPS 워핑 [HIGH]
  - A-5. 신체 측정 → 핏 평가 → 사이즈 추천 [MEDIUM]
  - A-6. TRELLIS.2 → 에셋 파이프라인 → 런타임 [MEDIUM-HIGH]
  - A-7. Python → TypeScript 포팅 [MEDIUM]

- **Part 2**: 고난이도 기능 6개
  - B-1. Kalidokit v2 호환 — 포즈→본 매핑 [★★★★★]
  - B-2. AR 2D TPS 실시간 워핑 [★★★★☆]
  - B-3. 체형 측정 정확도 Standard 달성 [★★★★☆]
  - B-4. TRELLIS.2 의류 3D 자동 생성 [★★★★☆]
  - B-5. 모바일 30fps 유지 [★★★☆☆]
  - B-6. 멀티레이어 의류 렌더링 [★★★★★]

- **Part 3**: MVP 리스크 완화 로드맵
  - 3개 PoC 병렬 검증 계획 (PoC-1/2/3)
  - Go/No-Go 분기 시나리오
  - 6주 마일스톤 + 안티패턴 6가지

### Step 5: Kalidokit v2 Tier B 구현

**결정**: Tier A(어댑터) 스킵 → **Tier B(직접 쿼터니언)** 채택.
Kalidokit v1 API가 MediaPipe v2 출력과 비호환이므로 직접 계산.

구현 파일 및 내용:

- **`frontend/src/lib/kalidokit/index.ts`** (~469행, 전면 재작성)
  - `solvePose()`: 33 랜드마크 → 13개 본 쿼터니언
  - 벡터/쿼터니언 수학 라이브러리: `quatFromTo()`, `quatFromAxisAngle()`, `quatMul()`, `quatInv()`, `slerp()` 등
  - `localRotation()`: 부모-자식 본 계층 구조 고려
  - 좌표 변환: `mpToThree()` — MediaPipe Y-down → Three.js Y-up, Z 반전
  - 휴식 포즈 방향: T-pose 기준 (spine↑, leftArm←, rightArm→, legs↓)
  - `OneEuroFilter`: 속도 적응형 저역 필터 (minCutoff=1.0, beta=0.007)
  - `createPoseFilters()`, `filterPose()`: 13개 본별 필터 인스턴스 관리

- **`frontend/src/ar/PoseMapper.ts`** (전면 재작성)
  - `BONE_MAP`: 내부 본 이름 → VRM 1.0 HumanBone 이름 매핑
  - `applyPose()`: solvePose → filterPose → VRM 본 쿼터니언 세팅 → vrm.update()
  - `VRMHumanBoneName` 타입 캐스팅 처리

- **`frontend/src/ar/BodyMeshManager.ts`** (구현)
  - GLTFLoader + VRMLoaderPlugin 등록
  - `loadModel()`: Promise 기반 VRM 로딩, 180° Y회전
  - `updateBones()`: Map<string, Quaternion> → VRM 본 적용

### Step 6b: PersonTracker 팔 클리핑 (PoC-3)

**파일**: `frontend/src/ar/PersonTracker.ts`

기존 실루엣 추출에 arm clipping 추가:
- `computeArmZones()`: shoulder→elbow→wrist polyline 기반 팔 영역 계산
- `buildArmZone()`: 좌/우 독립 계산, ARM_PADDING_RATIO=0.02
- `getArmXRangeAtY()`: 스캔라인별 동적 팔 배제 범위 계산
- `extractWidthWithArmClip()`: 기존 너비 추출에 팔 픽셀 배제 로직 통합
- `setArmClipping()`: A/B 테스트 스위치

### Step 7: GarmentWarper TPS 엔진 (PoC-2)

**파일**: `frontend/src/ar/GarmentWarper.ts` (~338행, 신규)

- **TPS(Thin-Plate Spline) 워핑**:
  - `tpsKernel()`: r²·log(r) 방사 기저 함수
  - `solveTPS()`: [K P; P' 0] 선형계 구성 + Gaussian elimination
  - `applyTPS()`: 단일 점 변환 (어핀 + 비선형 합산)
  - 정규화 1e-6 (수치 안정성)

- **GarmentWarper 클래스**:
  - `computeWarpedVertices()`: 20×20 그리드 (441 정점) TPS 워핑 → Float32Array
  - `landmarksToBodyAnchors()`: MediaPipe 33점 → 13개 GarmentAnchors 변환
  - 출력: Three.js NDC 좌표 (x ∈ [-1,1], y ∈ [-1,1], z=0)

- **GarmentAnchors 인터페이스**: neckCenter, leftShoulder, rightShoulder, leftSleeveEnd, rightSleeveEnd, leftWaist, rightWaist, leftHem, rightHem + 선택: elbow, armpit

**파일**: `frontend/src/ar/GarmentLoader.ts` (신규)

- GLTFLoader + DRACOLoader (CDN decoder path)
- In-memory 캐시 + clone-on-read 패턴
- 머티리얼 자동 설정: DoubleSide, transparent, alphaTest 0.01

### TypeScript strict 모드 수정

`noUncheckedIndexedAccess: true` 대응:
- `BodyMeasurer.ts`: `breakpoints[0] as [number, number]`, `lm[i]!`, `lm[LM.NOSE]!.y`
- `GarmentWarper.ts`: `src[i]!.x`, 배열 swap 시 explicit temp + `as number[]`
- `BodyTracker.ts`: `result.segmentationMasks[0]!` + null 체크
- `PoseMapper.ts`: `as VRMHumanBoneName` 캐스팅
- `BodyMeshManager.ts`: `as VRMHumanBoneName` 캐스팅

### 검증 결과

| 항목 | 결과 |
|------|------|
| `tsc --noEmit` | **0 errors** |
| `vite build` | **성공** (10.69s) |
| vitest | **96/96 PASS** (BodyMeasurer 19 + PersonTracker 7 + CrossValidation 70) |
| pytest (contract_api) | **59 passed** |

### 문서 갱신

- `docs/research/autofit-v2-technical-review.md`: 기술 검토 문서 신규 작성
- `docs/plan.md`: Step 5~7 상태 업데이트, 완료 항목 추가
- `docs/task.md`: 스프린트 테이블 업데이트, Go Gate 항목 추가
- `docs/checklist.md`: Step 5~7 완료 항목 체크, Phase 4 게이트 업데이트
- `docs/history.md`: §51 기록

### 다음 작업 (Phase 4 Step 10~14)

1. **Step 10 (최우선)**: 브라우저 E2E 실행 검증 + Kalidokit Go/No-Go 판정
   - `pnpm dev` → 카메라 → 랜드마크 → 측정 → VRM 포즈 전체 검증
2. **Step 11**: AR 2D 오버레이 MVP — 의류 에셋 + TryOnScene 통합 + 스케일 매핑
3. **Step 12 (병행)**: Phase 2E GT 보정 — scale 안정화 + 팔 클리핑 + 길이 보정
4. **Step 13 (병행)**: 백엔드 API 완성 — Alembic + Auth + CRUD + Fitting + Docker
5. **Step 14**: Frontend-Backend 통합 — API 클라이언트 + React Query 훅
