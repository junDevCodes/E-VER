# 임베디드 비전 작업 계획서

## 1. 문서 목적

- 본 문서는 `docs/FINAL_PLANNING_DOCUMENT.md`, `docs/REQUIREMENTS_SPECIFICATION.md`, `docs/TECH_STACK_AND_ARCHITECTURE.md`, `docs/AR_BODY_TRACKING.md`, `docs/WEBAR_ARCHITECTURE.md`, `docs/API_SPECIFICATION.md`, `docs/HW/OFFLINE_SENSOR_STATION_PLAN.md`, `docs/MVP_PLANNING_FINAL.md`를 기준으로 **임베디드 비전 담당 범위만** 정리한 계획서다.
- 본 계획은 프로젝트 전체 계획이 아니라, `카메라 입력 -> Pose/Person Lock/QualityGate -> BodyMeasurement/BodyShapeProfile 산출 -> webcam 실측 데이터 전송`까지의 작업만 다룬다.
- webcam 실측 데이터가 계약 형식으로 안정적으로 전송되면, 다음 단계는 `HW Track S` 작업으로 넘긴다.

## 2. 범위 재정의

### 포함 범위

- Camera API 기반 웹캠 입력
- MediaPipe Pose Lite 기반 랜드마크 추출
- 1-Euro Filter, 오클루전 처리, QualityGate
- PersonLock, 다중 인원 대응, 역광 판정
- `BodyMeasurement` 11개 항목 산출
- `BodyShapeProfile` 계산 및 출력 계약 고정
- `POST /api/v1/body-measurements` 전송 payload 구성 및 송신
- 전송 성공/실패 검증, HW handoff용 로그/fixture 정리

### 제외 범위

- Three.js 시착 렌더링
- PresetSelector, BodyMorph, GarmentAdjustment
- FitEvaluator, 사이즈 추천, 서비스 UI 오버레이
- 단, E1-04 검증 라우트(`/vision-bootstrap`)에서 랜드마크 상태를 확인하기 위한 skeleton debug overlay(on/off)는 포함한다.
- 백엔드 ORM/DB/API 구현 자체
- 상품/에셋 파이프라인
- 오프라인 센서 스테이션 구현 자체

## 3. 종료 조건

- 브라우저 webcam 경로에서 `BodyMeasurement` 11개 항목과 `accuracy_grade`, `confidence_score`를 안정적으로 산출한다.
- `session_id`가 주어졌을 때 `POST /api/v1/body-measurements`로 계약 형식 payload 전송이 성공한다.
- HW 팀이 재사용할 수 있도록 측정 계약, 품질 기준, 예시 payload, 실패 조건, 기준 로그가 정리된다.

## 4. 책임 경계 해석

- 임베디드 비전 1차 책임 범위는 `카메라 입력 -> Pose/Person Lock/QualityGate -> BodyMeasurement/BodyShapeProfile 산출`이다.
- 저장 API는 백엔드 소유지만, **전송 payload 구성과 송신 호출 지점까지는 임베디드 비전 통합 범위**로 본다.
- `fitting_sessions` 생성과 `session_id` 발급은 비전 구현 범위가 아니며, 테스트 시에는 백엔드/모의 환경에서 제공받는다.

## 5. 개발 원칙

- Track W 우선: 현재 작업은 `웹캠 단독 standard/estimate 경로`를 안정화하는 것이 목적이다.
- 계약 우선: 알고리즘 고도화보다 `BodyMeasurement`와 전송 payload 정합성을 먼저 고정한다.
- camera raw non-upload: 카메라 원본은 서버로 전송하지 않는다.
- fallback 우선: `silhouette_bmi -> keypoint -> user_input` 경로가 명확히 동작해야 한다.
- HW handoff 준비: 이후 Track S가 같은 측정 계약을 재사용할 수 있어야 한다.

## 6. 문서 운영 규칙

- `plan.md`는 E 레벨 작업 전체 목록과 우선순위를 관리한다.
- `task.md`와 `checklist.md`는 **현재 착수하는 E 레벨 작업 1건만** 상세화한다.
- 현재 상세화 대상 작업은 `E2 실패 프레임 차단과 품질 게이트 구축`이다.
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
- 이후 E2~E6도 동일하게 "동작 순서 가이드 -> 실측 이벤트 로그 회신 -> 계약 필드 판정" 루프로 운영한다.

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
| E3 | 11개 실측치 산출과 fallback 측정 경로 구현 | 현재 실행 범위인 `silhouette_bmi`, `keypoint`, `user_input` 경로로 `BodyMeasurement`를 산출하는 작업. `silhouette_depth`는 canonical API 값으로 유지하되 현재 E-track 범위 밖(P2)으로 둔다. | `BodyMeasurement` 산출 성공 |
| E4 | 기준 사용자 유지와 체형 프로파일 출력 정리 | PersonLock과 `BodyShapeProfile` 계산 결과를 후속 파트/HW가 재사용 가능한 계약으로 정리하는 작업 | 후속 파이프라인과 HW가 같은 출력 계약 사용 가능 |
| E5 | measurement payload 구성과 API 전송 검증 | `session_id`를 받아 `POST /api/v1/body-measurements` payload를 만들고 전송 성공까지 확인하는 작업 | 실측 데이터 전송 성공 및 응답 검증 |
| E6 | GT 로그 정리와 HW handoff 패키지 준비 | 예시 payload, 실패 조건, 품질 기준, 로그를 정리해 HW Track S가 바로 이어받을 수 있게 만드는 작업 | HW 작업 시작에 필요한 입력 패키지 완성 |

## 8. 핵심 계약

### BodyMeasurement

- `shoulder_width_cm`
- `chest_circumference_cm`
- `waist_circumference_cm`
- `hip_circumference_cm`
- `height_cm`
- `arm_length_left_cm`
- `arm_length_right_cm`
- `inseam_left_cm`
- `inseam_right_cm`
- `torso_length_cm`
- `neck_to_hip_cm`
- `accuracy_grade`
- `confidence_score`

### BodyShapeProfile

- `shoulder_slope: 'flat' | 'normal' | 'steep'`
- `torso_profile: 'shallow' | 'balanced' | 'deep'`
- `pelvis_profile: 'flat' | 'balanced' | 'prominent'`
- `posture_class: 'neutral' | 'rounded_shoulder' | 'sway_back'`

### Transmission Precondition

- `session_id`는 백엔드 또는 mock 환경에서 주어진다.
- 비전 쪽 책임은 `measurement_method`, 11개 측정치, `accuracy_grade`, `confidence_score`를 API 명세 형식으로 매핑해 전송하는 것까지다.
- 현재 Track W 범위에서는 `camera_distance_m`, `depth_model_version`를 전송 payload에 포함하지 않는다. 두 필드는 `silhouette_depth` 경로가 활성화될 때만 사용한다.

## 9. 주요 리스크와 대응

| 리스크 | 영향 | 대응 |
|------|------|------|
| 측정 계약 미고정 | HW/백엔드 handoff 재작업 | E0에서 필드/명칭/상한값 먼저 고정 |
| PersonLock/역광 미흡 | 잘못된 측정치 전송 | E2를 필수 품질 트랙으로 유지 |
| `session_id` 의존성 | 전송 테스트 지연 | mock `session_id` 주입 경로를 함께 정의 |
| BodyShapeProfile 미정리 | 후속 HW/데이터 파이프라인 연결 지연 | E4에서 계산 규칙보다 출력 계약을 먼저 잠금 |
| 프로토타입 로그 미활용 | HW 검증 반복 비용 증가 | E6에서 GT 로그와 payload 예시를 함께 인계 |

## 10. 완료 판정 기준

- 모바일 트래킹 경로에서 Lite 기준 `>= 30fps`, 데스크톱 트래킹 경로에서 Lite 기준 `>= 60fps`를 확인할 수 있다.
- `/vision-bootstrap`에서 skeleton overlay를 on/off 전환해도 추론 루프 상태(`running/paused/resumed/stopped`)가 깨지지 않는다.
- webcam 경로에서 `standard(±2cm)` 또는 `estimate(±5cm)` 기준으로 측정 품질을 해석할 수 있다.
- 해상도별 등급 상한이 적용된다.
  - `>= 1280x720`: `standard` 가능
  - `640x480 ~ 1279x719`: `estimate` 상한
  - `< 640x480`: 측정 reject 후 `user_input` 유도
- 약한/강한 역광, 오클루전, 다중 인원 실패 조건이 명시적으로 차단됨
- QualityGate 반복 실패 3회 시 `user_input` 유도 상태가 재현되고 로그로 확인됨
- `POST /api/v1/body-measurements` 2xx 전송 검증 완료
- 전송 payload가 API 문서와 필드명/타입/상한값까지 일치함
- HW handoff용 문서/로그/fixture 정리 완료
- 수동 실측 점검은 이벤트 로그 기반으로 재현 가능해야 하며, 각 시나리오의 상태 전이와 필수 payload 필드가 누락 없이 기록되어야 한다.

## 11. 현재 진행 상태 (2026-03-14)

- `E0`는 완료 상태를 유지한다.
- `E1`은 전체 완료 판정이다 (E1-01 ~ E1-07 모두 실측 로그 기반 완료).
- `E2(실패 프레임 차단과 품질 게이트 구축)` 상세 계획은 1차 작성 후 보강 완료 상태다. 착수 대기 중이다.
- E2 선행 보강 범위는 `harness 구조 분리` 외에 `camera gradeCap provenance 보강`, `Pose init delegate fallback`, `pause 제외 active FPS 계측`, `mask freshness 계약`, `QualityGate state machine/hysteresis`, `반복 실패 3회 -> user_input 유도`, `PersonLock 이전 임시 다중 인원 정책`을 포함한다.
- E2 착수 순서: E2-00(harness 구조 정리) → E2-01(QualityGate 계약) → E2-02(해상도 상한) → E2-03(오클루전) → E2-04(역광) → E2-05(프레이밍) → E2-06(다중 인원) → E2-07(통합 연동)
- E1 코드리뷰에서 식별된 구조적 개선 사항(page.js 분리, events 상한, 유틸 통합)은 E2-00 선행 조건으로 포함했다.
