# 임베디드 비전 작업 계획서

## 1. 문서 목적

- 본 문서는 `docs/FINAL_PLANNING_DOCUMENT.md`, `docs/REQUIREMENTS_SPECIFICATION.md`, `docs/TECH_STACK_AND_ARCHITECTURE.md`, `docs/AR_BODY_TRACKING.md`, `docs/WEBAR_ARCHITECTURE.md`, `docs/API_SPECIFICATION.md`, `docs/HW/OFFLINE_SENSOR_STATION_PLAN.md`, `docs/MVP_PLANNING_FINAL.md`를 기준으로 **임베디드 비전 담당 범위만** 정리한 계획서다.
- 본 계획은 프로젝트 전체 계획이 아니라, `카메라 입력 -> Pose/Person Lock/QualityGate -> BodyMeasurement 산출 -> webcam 실측 데이터 전송`까지의 작업만 다룬다.
- webcam 실측 데이터가 계약 형식으로 안정적으로 전송되면, 다음 단계는 `HW Track S` 작업으로 넘긴다.

## 2. 범위 재정의

### 포함 범위

- Camera API 기반 웹캠 입력
- MediaPipe Pose Lite 기반 랜드마크 추출
- 1-Euro Filter, 오클루전 처리, QualityGate
- PersonLock, 다중 인원 대응, 역광 판정
- **정면 측정**: 기존 11개 필드 (너비/길이/둘레) 안정화
- **측면 포즈 캡처**: 사용자 회전 → 측면 실루엣에서 몸통 깊이(chest/waist/hip depth) 직접 측정
- **정면+측면 결합**: Ramanujan II 타원 근사로 둘레 정확도 ±1~2cm 달성
- 추가 필드: `chest/waist/hip_depth_cm`, `chest/waist/hip_width_cm`, `shoulder_slope_deg` (총 18+α)
- `BodyShapeProfile` 계산 및 출력 계약 고정
- `POST /api/v1/body-measurements` 전송 payload 구성 및 송신
- 전송 성공/실패 검증, HW handoff용 로그/fixture 정리
- **Stretch**: 팔 블러링 PoC (긴팔→반팔 피부색 블렌딩)

### 제외 범위

- Three.js 시착 렌더링
- PresetSelector, BodyMorph, GarmentAdjustment
- FitEvaluator, 사이즈 추천, 서비스 UI 오버레이
- 단, E1-04 검증 라우트(`/vision-bootstrap`)에서 랜드마크 상태를 확인하기 위한 skeleton debug overlay(on/off)는 포함한다.
- 백엔드 ORM/DB/API 구현 자체
- 상품/에셋 파이프라인
- 오프라인 센서 스테이션 구현 자체

## 3. 종료 조건

- 브라우저 webcam 경로에서 정면+측면 기반 **18+α 필드**와 `accuracy_grade`, `confidence_score`를 안정적으로 산출한다.
- 둘레 측정(가슴/허리/힙)은 정면+측면 타원 결합으로 **±1~2cm** 정확도를 달성한다.
- 측면 캡처 실패 시 정면only BMI 추정으로 fallback 동작한다.
- `session_id`가 주어졌을 때 `POST /api/v1/body-measurements`로 계약 형식 payload 전송이 성공한다.
- HW 팀이 재사용할 수 있도록 측정 계약, 품질 기준, 예시 payload, 실패 조건, 기준 로그가 정리된다.

## 4. 책임 경계 해석

- 임베디드 비전 1차 책임 범위는 `카메라 입력 -> Pose/Person Lock/QualityGate -> BodyMeasurement 산출`이다.
- 사이즈 추천/핏 평가 로직은 프론트엔드 담당이며, 비전 범위에 포함되지 않는다.
- 저장 API는 백엔드 소유지만, **전송 payload 구성과 송신 호출 지점까지는 임베디드 비전 통합 범위**로 본다. 간단한 경우 직접 구현 가능.
- `fitting_sessions` 생성과 `session_id` 발급은 비전 구현 범위가 아니며, 테스트 시에는 백엔드/모의 환경에서 제공받는다.

## 5. 개발 원칙

- **측정 정확도 최우선**: 이 작업의 1차 목표는 **신체 부위별 실제 cm 도출의 최대 정확도**다. 피팅 서비스에서 직접 사용되므로 오차를 최소화한다.
- **측면 포즈 도입**: 정면만으로는 몸통 깊이 측정이 불가능하므로, 카메라 1대 + 사용자 회전 방식으로 측면 포즈 캡처를 도입한다.
- **graceful fallback**: 측면 캡처 실패 시 정면only BMI 추정으로 동작. 자동 측정 실패 시 `user_input`(height_cm 필수)으로 최소 결과 제공.
- **debug overlay 절제**: MASK/WIDTH overlay는 `/vision-bootstrap` 검증용 dev 도구로만 유지하며, overlay off 상태에서는 관련 계산 비용도 제거한다.
- **camera raw non-upload**: 카메라 원본은 서버로 전송하지 않는다.
- **HW handoff 준비**: 이후 Track S가 같은 측정 계약을 재사용할 수 있어야 한다.

## 6. 문서 운영 규칙

- `plan.md`는 E 레벨 작업 전체 목록과 우선순위를 관리한다.
- `task.md`와 `checklist.md`는 **현재 착수하는 E 레벨 작업 1건만** 상세화한다.
- 현재 상세화 대상 작업은 `E3 웹캠 기반 신체 자동 측정 안정화 + 측면 포즈 도입`이다.
- 다음 E 작업으로 넘어가면 `task.md`와 `checklist.md`도 해당 작업 기준으로 갱신한다.

### 6-1. 실행/점검 협업 규칙 (실측 로그 루프)

- 에이전트는 점검 가이드를 항상 **동작 순서 기반(step-by-step)** 으로 제공한다.
- 사용자는 해당 순서대로 실측 후 이벤트 로그를 회신하고, 에이전트는 로그를 계약 필드 기준으로 판정한다.
- 이벤트 로그 최소 필드는 `event`, `ts`이며, 상태 전이 검증을 위해 `stateBefore`, `stateAfter`를 포함한다.
- E1-01/E1-02 점검 시 추가 필수 필드는 아래를 따른다.
  - 요청/재시도: `trigger`, `reason`
  - 해상도 협상: `attempt`, `requested`, `frameRate`, `errorCode`
  - 스트림 성공: `usingFallback`, `resolution`, `frameRate`, `gradeCap`
  - 실패: `errorCode`, `errorName`
  - 종료: `stoppedTrackCount`
- E1-04 skeleton overlay 점검 시 추가 필수 필드는 아래를 따른다.
  - 토글 이벤트: `overlayEnabled`, `trigger`, `stateBefore`, `stateAfter`
  - 렌더 요약: `renderedLandmarkCount`, `renderedSegmentCount`, `renderDurationMs`
  - 비활성 보장: `overlayCleared`, `renderSkippedWhenOff`
- E1-07 종료/재시작/복구 점검 시 추가 필수 필드는 아래를 따른다.
  - 복구 트리거: `reason`, `trigger`, `errorCode`, `errorName`
  - cleanup 시작: `loopStopReason`, `cleanupOrder`, `cleanupStepCount`
  - cleanup 완료: `stoppedTrackCount`, `poseSessionRestartPolicy`
  - 페이지 이탈: `event=PAGE_LEAVE_CLEANUP`, `stateBefore`, `stateAfter`
- E2 점검 시 추가 필수 필드는 아래를 따른다.
  - 해상도 판정: `gradeCap`, `passed`, `grade`, `reason`
  - 오클루전 판정: `severity`, `visibleCoreCount`, `requiredCoreCount`
  - 역광 판정: `severity`, `lumaRatio`, `foregroundLuma`, `backgroundLuma`
  - 프레이밍 판정: `reason`, `verticalCoverage`, `horizontalCenter`
  - 다중 인원 판정: `detectedCount`, `method`, `pauseSuggested`
  - 종합 verdict: `passed`, `grade`, `rejectReasons`, `warnings`, `confidence`
  - 게이트 상태: `gateState`, `stablePassCount`, `consecutiveRejectCount`, `userInputRecommended`
- 이후 E3~E6도 동일하게 "동작 순서 가이드 -> 실측 이벤트 로그 회신 -> 계약 필드 판정" 루프로 운영한다.

### 6-2. E1-06 완료 반영 (2026-03-14)

- E1-06(성능 계측 및 진단 정보 수집)는 `/vision-bootstrap` 실측 로그 기준으로 완료 판정했다.
- 완료 증적 로그:
  - `docs/logs/E1-06-FAIL-CAMERA.json`
  - `docs/logs/E1-06-FAIL-RETRY.json`
  - `docs/logs/E1-06-FAIL-INIT.json`
  - `docs/logs/E1-06-FAIL-WARMUP.json`
  - `docs/logs/E1-06-FAIL-FPS-DESKTOP.json`
  - `docs/logs/E1-06-FAIL-FPS-MOBILE.json`
  - `docs/logs/E1-06-FAIL-INFERENCE.json`
- 검증 요약:
  - F1 카메라 실패 전이, F2 재시도 집계, F3 `initDurationPass=false`, F4D/F4M FPS 기준 실패 판정, F5 warm-up 실패, F6 추론 실패 누적이 모두 재현됐다.
- 다음 우선순위는 E1-07(종료/재시작/예외 복구 처리) 실측 로그 검증이었다.

### 6-3. E1-07 완료 반영 (2026-03-14)

- `/vision-bootstrap`에 `SESSION_RECOVERY_TRIGGERED`, `SESSION_CLEANUP_STARTED`, `SESSION_CLEANUP_COMPLETED`, `PAGE_LEAVE_CLEANUP` 이벤트를 추가했다.
- cleanup 순서를 `STOP_INFERENCE_LOOP -> CLEAR_OVERLAY -> DISPOSE_POSE_SESSION -> STOP_CAMERA_STREAM`으로 고정했다.
- 재시작 정책을 `REINITIALIZE_ON_EACH_START`로 고정했고, TASK 로그 payload에 `sessionRecovery` 블록을 추가했다.
- 실측 증적 로그:
  - `docs/logs/E1-07-RECOVERY-LIVE.json`
  - `docs/logs/E1-07-RECOVERY-MEASURE.json`
  - `docs/logs/E1-07-RECOVERY-MEASURE-BEFORE-RETRY.json`
  - `docs/logs/E1-07-RECOVERY-MEASURE-AFTER-RETRY.json`
  - `docs/logs/E1-07-RECOVERY-LIVE-RECOVERY.json`
- 검증 요약:
  - 정상 종료 경로에서 `SESSION_CLEANUP_STARTED -> TRACKS_STOPPED -> SESSION_CLEANUP_COMPLETED`와 cleanup order/policy가 확인됐다.
  - 예외 복구 경로에서 `SESSION_RECOVERY_TRIGGERED(reason=CAMERA_STREAM_INACTIVE)`와 `CAMERA_REQUEST_FAILED(trigger=STREAM_INACTIVE)`가 확인됐다.
  - failed 이후 재시작 경로에서 `RETRY_REQUESTED`, `CAMERA_REQUEST_STARTED(trigger=RETRY_BUTTON)`이 확인됐다.
  - 페이지 이탈 경로에서 `PAGE_LEAVE_CLEANUP` 상태 전이가 확인됐다.
- 결론: E1-07은 코드/실측 기준 모두 완료다.

## 7. 기능 트랙

| 트랙 | 작업명 | 작업 설명 | 종료 조건 |
|------|------|----------|----------|
| E0 | 비전 계약 및 종료 지점 확정 | 임베디드 비전 책임 범위, 측정 필드, payload 형식, HW handoff 기준을 문서로 잠그는 작업 | 비전 범위와 HW handoff 기준이 문서로 고정됨 |
| E1 | 웹캠 초기화 및 포즈 랜드마크 루프 안정화 | Camera API로 스트림을 열고 MediaPipe Pose Lite 추론 루프, skeleton overlay on/off(검증용), 1-Euro Filter, FPS 계측을 안정화하는 작업 | 안정적인 랜드마크 루프, overlay 제어, FPS 계측 가능 |
| E2 | 실패 프레임 차단과 품질 게이트 구축 | 오클루전, 역광, 프레이밍, 다중 인원, 해상도 등 품질 실패 조건을 측정 전 단계에서 차단하고 해상도별 `accuracy_grade` 상한을 적용하는 작업 | 오염된 입력이 측정 단계로 넘어가지 않고 grade cap이 일관되게 적용됨 |
| E3 | 웹캠 기반 신체 자동 측정 안정화 + 측면 포즈 도입 | 정면 기반 기존 11개 필드 안정화 + 측면 포즈 캡처로 몸통 깊이 직접 측정 + 정면+측면 타원 결합으로 둘레 정확도 ±1~2cm 달성. 총 18+α 필드 산출. TS 전면 전환 포함. Stretch: 팔 블러링 PoC. | 18+α 필드 안정 산출, 둘레 ±1~2cm, 측면 fallback 동작, API 전송 성공 |
| E4 | 기준 사용자 유지와 체형 프로파일 출력 정리 | PersonLock과 `BodyShapeProfile` 계산 결과를 후속 파트/HW가 재사용 가능한 계약으로 정리하는 작업 | 후속 파이프라인과 HW가 같은 출력 계약 사용 가능 |
| E5 | measurement payload 구성과 API 전송 검증 | `session_id`를 받아 `POST /api/v1/body-measurements` payload를 만들고 전송 성공까지 확인하는 작업. E3에서 간단 구현 시 E5는 통합 검증만 수행. | 실측 데이터 전송 성공 및 응답 검증 |
| E6 | GT 로그 정리와 HW handoff 패키지 준비 | 예시 payload, 실패 조건, 품질 기준, 로그를 정리해 HW Track S가 바로 이어받을 수 있게 만드는 작업 | HW 작업 시작에 필요한 입력 패키지 완성 |

## 8. 핵심 계약

### BodyMeasurement (18+α)

#### 정면 기반 (기존 11개)

- `shoulder_width_cm` — 정면 실루엣
- `chest_circumference_cm` — 정면+측면 타원 (정면only: BMI 추정)
- `waist_circumference_cm` — 정면+측면 타원 (정면only: BMI 추정)
- `hip_circumference_cm` — 정면+측면 타원 (정면only: BMI 추정)
- `height_cm` — 사용자 입력 or 프레임 비율
- `arm_length_left_cm` — 키포인트 비율
- `arm_length_right_cm` — 키포인트 비율
- `inseam_left_cm` — 키포인트 비율
- `inseam_right_cm` — 키포인트 비율
- `torso_length_cm` — 키포인트 비율
- `neck_to_hip_cm` — 키포인트 비율

#### 측면/추가 필드 (신규 7개)

- `chest_depth_cm` — 측면 실루엣
- `waist_depth_cm` — 측면 실루엣
- `hip_depth_cm` — 측면 실루엣
- `shoulder_slope_deg` — 정면 키포인트 기울기
- `chest_width_cm` — 정면 실루엣 (둘레 산출 중간값)
- `waist_width_cm` — 정면 실루엣
- `hip_width_cm` — 정면 실루엣

#### 메타데이터

- `accuracy_grade`: `premium`(정면+측면) / `standard`(정면+BMI) / `estimate`(keypoint only)
- `confidence_score`: 프레임 안정성 기반 (0~0.99)
- `measurement_method`: `silhouette_bmi` / `silhouette_depth` / `keypoint` / `user_input`

### BodyShapeProfile

- `shoulder_slope: 'flat' | 'normal' | 'steep'`
- `torso_profile: 'shallow' | 'balanced' | 'deep'`
- `pelvis_profile: 'flat' | 'balanced' | 'prominent'`
- `posture_class: 'neutral' | 'rounded_shoulder' | 'sway_back'`

### Transmission Precondition

- `session_id`는 백엔드 또는 mock 환경에서 주어진다.
- 비전 쪽 책임은 `measurement_method`, 18개 측정치, `accuracy_grade`, `confidence_score`를 API 명세 형식으로 매핑해 전송하는 것까지다.
- `POST /api/v1/body-measurements` 실연동은 `인증된 세션 소유자` + `body_data_consent=true`가 선행 조건이다. 해당 조건이 충족되지 않으면 E5 통합 테스트는 mock 또는 동의된 세션으로만 진행한다.

### User Input Contract

- 자동 측정 불가 시 최소 입력:
  - 필수: `height_cm`
  - 선택: `weight_kg`
- `height_cm`만 있으면 BMI 기반 추정 둘레로 baseline result 생성 가능.

## 9. 주요 리스크와 대응

| 리스크 | 영향 | 대응 |
|------|------|------|
| 정면only 둘레 정확도 한계 | BMI 추정으로 ±3~5cm, 피팅 서비스 품질 저하 | 측면 포즈 캡처 도입으로 정면+측면 타원 결합, ±1~2cm 달성 |
| 측면 포즈 UX 마찰 | 사용자가 회전 거부/실패 시 측면 캡처 불가 | 정면only fallback 유지, 측면은 정확도 보강 옵션으로 안내 |
| 측면 판정 오탐 | 중간 각도를 측면으로 오인 시 depth 오류 | 3중 앙상블 (어깨 회전각 + visibility + nose-ear) 2/3 합의 |
| MASK/WIDTH 디버그 기능 확장 | 런타임 부하 증가, 복잡도 상승 | overlay를 dev 전용으로 격리하고 off 상태 계산 제거 |
| GT 없는 정확도 과대해석 | 등급 신뢰도 오해 | contract 등급과 실측 검증을 분리하고, GT 벤치마크 기반 상수 캘리브레이션 |
| 인증/동의 전제 누락 | E5 저장 검증 지연, 403 재작업 | `session_id` 외에 `auth + body_data_consent`를 전제 조건으로 명시 |

## 10. 완료 판정 기준

- 모바일 트래킹 경로에서 Lite 기준 `>= 30fps`, 데스크톱 트래킹 경로에서 Lite 기준 `>= 60fps`를 확인할 수 있다.
- `/vision-bootstrap`에서 skeleton overlay를 on/off 전환해도 추론 루프 상태(`running/paused/resumed/stopped`)가 깨지지 않는다.
- 정면 기반 11개 필드가 안정적으로 산출된다.
- 측면 포즈 캡처로 `chest/waist/hip_depth_cm`가 직접 측정된다.
- 정면+측면 타원 결합으로 둘레(가슴/허리/힙) 정확도가 **±1~2cm** 수준이다.
- 측면 캡처 실패/스킵 시 정면only BMI 추정으로 fallback 동작한다.
- `accuracy_grade` 분기: `premium`(정면+측면), `standard`(정면+BMI), `estimate`(keypoint only)
- 전 필드 completeness gate가 적용되어 부분 결과가 성공으로 저장되지 않는다.
- MASK/WIDTH overlay가 off일 때 관련 계산이 비활성화되어 측정 루프를 오염시키지 않는다.
- 해상도별 등급 상한이 적용된다.
  - `>= 1280x720`: `standard` 이상 가능
  - `640x480 ~ 1279x719`: `estimate` 상한
  - `< 640x480`: 측정 reject 후 `user_input` 유도
- 약한/강한 역광, 오클루전, 다중 인원 실패 조건이 명시적으로 차단됨
- `POST /api/v1/body-measurements` 2xx 전송 검증 완료
- 전송 payload가 API 문서와 필드명/타입/상한값까지 일치함
- HW handoff용 문서/로그/fixture 정리 완료
- 수동 실측 점검은 이벤트 로그 기반으로 재현 가능해야 하며, 각 시나리오의 상태 전이와 필수 payload 필드가 누락 없이 기록되어야 한다.

## 11. 현재 진행 상태 (2026-03-16)

- `E0`는 완료 상태를 유지한다.
- `E1`은 전체 완료 판정이다 (E1-01 ~ E1-07 모두 실측 로그 기반 완료).
- `E2`는 전체 완료 판정이다 (E2-00 ~ E2-07 모두 구현/테스트/실측 완료, unit test 157건 통과).
- E2 실측 로그 검증: GATE-A~G 중 5/7 시나리오 확인. 시나리오 E(다중 인원)는 코드/unit test 통과, 2인 환경 확보 시 추가 검증 예정.
- E3-03(측면 포즈 캡처) 코드 구현 + 코드 검증 완료 (2026-03-16).
  - 3중 앙상블 측면 감지기 (`side-pose-detector.ts`): 어깨 회전각 + visibility 비대칭 + nose-ear 겹침, 2/3 합의.
  - `MEASUREMENT_METHODS.silhouette_depth` 경로: 정면 너비 + 측면 깊이 → Ramanujan II 결합 둘레.
  - `ACCURACY_GRADES.premium` 등급: 정면+측면 데이터 결합 시 달성 가능.
  - `MeasurementResult` 18+α 필드 확장: chest/waist/hip depth + width + shoulder_slope_deg (7개 추가).
  - `QualityGate`에 premium 등급 추가, 해상도 >= 1280x720이면 premium 상한 허용.
  - 측면 depth 미가용 시 기존 silhouette_bmi fallback 자동 적용.
  - 472건 unit test 통과 (기존 437 + 신규 35), 빌드 통과.
  - 코드 검증: premium 등급 전파 경로, 부위별 개별 fallback, Ramanujan II 정합성, 확장 필드 정규화 10항목 확인.
  - 식별 이슈 J-1~J-6 (높음 없음, 중간 2개, 낮음 2개, 정보 2개). 전부 비차단.
- 다음 착수 대상: `E5 API 전송` 또는 `E3-B 확장 필드 안정화`.
- `task.md`와 `checklist.md`는 E3 기준으로 갱신 완료.

### E2 이월 이슈 (2026-03-15 코드 검증)

- E2 코드 상세 검증에서 아래 이슈를 식별했다. 전부 E3 측정 로직에 영향 없으므로 E3 착수를 차단하지 않는다.
- **H-1 (check-backlight mask 근사)**: `maskFresh=true`여도 실제 mask 픽셀 순회 없이 landmark bbox로 배경 luma를 근사한다. E3의 silhouette 너비 추출과는 별개 경로이며, 역광 게이트 기능 자체는 정상 동작(실측 16건 감지).
- **H-2 (userInputRecommended 1초 지연)**: VERDICT에서 즉시 리셋되지 않고 다음 TICK(최대 1초)에서 리셋된다. UI 표시 전용이며 측정 진입 조건(`verdict.passed`)에는 무관.
- **M-1 (passed/rejectReasons 정합성)**: `createQualityGateVerdict`의 public API에서 inconsistent 입력이 가능하나, 유일 호출자 `evaluateFrame`이 정합성을 보장.
- **M-2 (multi-person 히스테리시스 없음)**: detectedCount 1↔2 진동 가능하나, `stablePassCount >= 10` 요구로 측정 진입 전 10프레임 연속 안정이 보장됨. E4 PersonLock에서 debouncing 추가 예정.
- **M-3 (check-framing makeResult dead parameter)**: `reason` 인자가 반환값에 미사용. 기능 무관, 코드 정리 대상.
- **M-4 (TICK recommendedAction 덮어쓰기)**: TICK이 `promptUserInput`으로 이전 context를 덮어씀. UI 안내 전용, 측정 로직 무관.
- 개선 시점: H-1은 E3에서 mask 활용도 평가 후, M-2는 E4 PersonLock에서, 나머지는 코드 정리 시 함께 처리.

### E3 코드 검증 이슈 (I-1~I-5)

E3 측정 모듈 구현 후 아래 5개 이슈가 식별되었으며, E3 내에서 처리한다.

#### 높음 우선순위

- **I-1. user_input이 null 결과를 내는 legacy fallback** ✅ 해결 (2026-03-16)
  - `index.ts:80-98`에서 `createUserInputBaseline()` 호출하여 height_cm + BMI 기반 structured baseline result 생성
  - `constants.ts:155-167`에 `ANTHROPOMETRIC_RATIOS` 상수 정의, measure-body.test.ts I-1 전용 10건 통과

- **I-2. 전 필드 completeness gate 부재** ✅ 해결 (2026-03-16)
  - `constants.ts:139-147` CORE_FIELDS, `contracts.ts:232-248` validateCoreFields(), `index.ts:166-173` gate 호출
  - measure-body.test.ts I-2 전용 3건 통과, 전체 411건 회귀 없음

- **I-3. fallback 시 stale result 미정리** ✅ 해결 (2026-03-16)
  - `useVisionHarness.ts` 두 경로(QualityGate reject + measureBody userInputRequired)에서 `setMeasurementResult(null)` + `setMeasurementSmoothed(null)` + `setMeasurementStable(false)` + `setMeasurementSmoothingInfo(null)` + smoother 리셋 + `setMeasurementProvenance('user_only')` 적용
  - 빌드 통과, 412건 테스트 회귀 없음

#### 중간 우선순위

- **I-4. observability — 측정 지표 미반영**
  - task log에 `coreFieldStability` CV%, `fieldCompleteness`, `pathDistribution` 등이 없다.
  - **필요 수정:** task log에 측정 품질 지표 추가.

- **I-5. width 추출 single-row jitter** ✅ (2026-03-16 완료)
  - `extractSilhouetteBounds()`가 단일 row만 스캔해 프레임간 ±2~5px 튐.
  - **수정 완료:** `SILHOUETTE_MULTI_ROW_RADIUS=2` (±2 row, 총 5 row) multi-row median 방식. `scanRowBounds` 헬퍼 분리, left/right 각각 median 적용. 34건 테스트 통과, 전체 411건 회귀 없음.

### E3-03 코드 검증 이슈 (J-1~J-6)

E3-03 측면 포즈 캡처 코드 검증에서 아래 6개 이슈가 식별되었다. 전부 비차단이며 E3 측정 로직에 영향 없다.

#### 중간 우선순위

- **J-1. circumference.ts `widthPx` 파라미터명 혼동**
  - silhouette_depth 경로에서 `computeCircumference(frontWidthCm, 1.0, method, {depthCm})` 호출 시 widthPx가 실제로는 cm 단위.
  - 동작 정확. 코드 정리 시 파라미터명 개선 권장.

- **J-2. silhouette_depth 부위별 fallback 시 measurement_method 통일 기록**
  - 부위별 개별 fallback(depth null → silhouette_bmi) 시 최종 measurement_method는 silhouette_depth로 통일.
  - 부위별 실제 method 차이 미추적. observability 개선 시 per_part_method 검토.

#### 낮음 우선순위

- **J-3. detectSidePose frontalShoulderWidth 음수 가드 부재**
  - 음수 입력 시 shoulderRotation 오탐 가능. 정상 입력(normalized 좌표)에서 발생 불가. Math.abs 가드 권장.

- **J-4. check-resolution.ts JSDoc 주석 미갱신**
  - E3-03 이전 기준(standard >= 1280x720)으로 잔존. 실제 구현은 premium 반환으로 정확.

#### 정보

- **J-5. task.md 테스트 수 표기 불일치**
  - side-pose-detector "12건"(실제 11건), side-measurement "23건"(실제 24건). 전체 합계 35건/472건 정확.

- **J-6. SideDepthExtractionInput/SideDepthResult dead export**
  - side-pose-detector.ts에 선언만 있고 사용처 없음. harness 계약용이나 현재 미사용.

#### 수정 순서

```text
E3-00b (TS 전면 전환) ✅
  → E3-01 (I-1~I-3 수정 + 11필드 안정화) ✅
  → E3-02 (I-5 + 정확도 개선) ✅
  → E3-A02 (structured input / provenance 정리) ✅ 코드 검증 완료 (2026-03-16)
  → E3-A03 (MASK/WIDTH 비용 정리 + overlay off 최적화) ✅ 코드 검증 완료 (2026-03-16)
  → E3-A04 (I-4 + harness / 로그 검증) ✅ 코드 구현 완료 (2026-03-16), 실측 A~E 대기
  → E3-03 (측면 포즈 캡처) ✅ 코드 구현 + 코드 검증 완료 (2026-03-16)
  → E5 (API 전송) ← 현재
  → Stretch-A (팔 블러링 PoC)
```

### autofit/frontend TS 전환 결정 (2026-03-16)

- `TECH_STACK_AND_ARCHITECTURE.md` §2.7은 프로덕션 기준 `TypeScript (strict)`를 명시한다.
- `autofit/frontend/`는 E1~E3 검증 전용 하네스로 순수 JS + Next.js 14.2로 운영 중이었다.
- **결정: E3 잔여 로직 수정(I-1~I-5) 전에 TS 전면 전환을 선행한다.**
- 근거:
  - I-1~I-5가 계약 변경, 새 함수 추가, 리턴 타입 수정을 포함하므로, JS에서 수정 후 TS로 다시 포팅하면 같은 파일을 두 번 건드리게 된다.
  - 현재(변경 전) 코드가 가장 단순한 상태이므로 전환 비용이 최소다.
  - I-2(completeness gate), I-1(user_input result shape) 등은 타입 시스템이 직접 보호하는 영역이다.
- TS 전환 범위: `lib/vision/**`, `app/vision-bootstrap/**` 전체. `tsconfig.json` strict 모드, JSDoc → interface/type 승격, vitest TS 대응.

### 예비 검증 계획

- E2 시나리오 E(다중 인원) 실측은 2인 환경 확보 시 `docs/logs/E2-GATE-E.json`으로 추가 검증한다.
- 검증 절차: `/vision-bootstrap` LITE_MEASURE 모드에서 2인 프레임 진입 → `MULTI_PERSON_DETECTED` reject + `single_person_only` 확인, 3인 진입 시 `pauseSuggested=true` 확인.
- 해당 검증은 E3 진행과 독립적이며 가능 시점에 수행한다.
