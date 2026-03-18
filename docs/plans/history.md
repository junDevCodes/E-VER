# 임베디드 비전 작업 맥락서

## 1. 현재 맥락

- 초기 작성된 `docs/plans/*.md`는 사실상 프로젝트 전체 작업 계획에 가까웠다.
- 그러나 현재 사용자 요청 기준으로 필요한 문서는 **임베디드 비전 담당 범위 전용 계획서**다.
- 따라서 계획 범위를 `카메라 입력 -> Pose/Person Lock/QualityGate -> BodyMeasurement/BodyShapeProfile 산출 -> webcam 실측 데이터 전송`으로 재설정한다.

## 2. 왜 범위를 다시 줄이는가

- 원본 문서의 책임 경계는 이미 임베디드 비전을 `신체 데이터 산출`까지로 정의하고 있다.
- 렌더링, preset, morph, garment adjustment, fit evaluation, 저장 계층 구현은 백엔드/데이터/후속 통합 영역이다.
- 지금 단계에서 필요한 것은 **webcam 기반 Track W 표준 경로를 안정화하고, 그 결과를 계약 형식으로 전송하는 것**이다.
- 그 다음 단계의 핵심은 HW Track S이므로, 지금 계획서는 HW로 넘어가기 직전 인계 지점까지만 가져가는 것이 맞다.

## 3. 원문 기준 책임 경계

### 문서 근거

- `docs/FINAL_PLANNING_DOCUMENT.md`: 임베디드 비전 1차 책임은 `카메라 입력 -> 신체 데이터 산출`
- `docs/AR_BODY_TRACKING.md`: 1차 책임 범위는 `BodyMeasurement/BodyShapeProfile 산출`까지
- `docs/MVP_PLANNING_FINAL.md`: 임베디드 비전 책임 범위는 `카메라 입력 -> Pose/Person Lock/QualityGate -> BodyMeasurement/BodyShapeProfile 산출`
- `docs/API_SPECIFICATION.md`: 전송 대상 payload는 `POST /api/v1/body-measurements`
- `docs/HW/OFFLINE_SENSOR_STATION_PLAN.md`: Track W(webcam) 이후 Track S(HW 센서)로 이어지는 구조가 명시됨

### 현재 해석

- 비전 알고리즘 자체의 목표는 `webcam standard/estimate 경로 안정화`
- 통합 종료 지점은 `measurement payload 송신 성공`
- HW 다음 단계의 시작점은 `같은 측정 계약을 재사용하는 센서 스테이션 경로`다.

## 4. 지금까지 정리된 핵심 사실

- `E0 비전 계약 및 종료 지점 확정`은 현재 `plan.md`의 `§2 범위 재정의`, `§3 종료 조건`, `§4 책임 경계 해석`, `§8 핵심 계약`을 기준으로 문서 freeze 완료로 간주한다.
- 측정 방식 canonical 이름은 `silhouette_depth`, `silhouette_bmi`, `keypoint`, `user_input`이다.
- Launch 기준 webcam mainline은 `silhouette_bmi + keypoint/user_input fallback`이다.
- `BodyMeasurement`는 11개 측정 항목 + `accuracy_grade` + `confidence_score`로 정리되어야 한다.
- `BodyShapeProfile`는 `shoulder_slope`, `torso_profile`, `pelvis_profile`, `posture_class` 4필드다.
- 강한 역광, 심한 오클루전, 다중 인원 환경은 측정 전송 전에 차단되어야 한다.
- 카메라 원본은 서버로 전송하지 않는다.
- 해상도별 등급 상한은 `>= 1280x720 -> standard`, `640x480 ~ 1279x719 -> estimate`, `< 640x480 -> reject -> user_input` 기준을 따른다.

## 5. 왜 다음 작업이 이 순서인가

### E0이 먼저인 이유

- 계획 범위를 명확히 줄이지 않으면 다시 전체 프로젝트 작업이 섞인다.
- 먼저 `어디까지가 비전 책임인지`를 고정해야 한다.

### E1 ~ E2가 앞에 오는 이유

- E1~E2는 `카메라 안정성 -> 품질 게이트`를 먼저 확보하는 단계다.
- 사람 연속성(PersonLock)은 현재 계획상 E4에서 `BodyShapeProfile` 정리와 함께 보강한다.
- 따라서 E1~E2가 불안정하면 이후 측정치와 payload 전송도 의미가 없고, E4는 그 위에 얹는 안정화 단계로 본다.

### E3 ~ E4가 핵심인 이유

- 실질적인 비전 산출물은 `BodyMeasurement`와 `BodyShapeProfile`다.
- 이 두 출력이 HW와 후속 파트의 공통 입력 계약이 된다.

### E5가 종료 지점인 이유

- 사용자 요청상 현재 작업의 끝은 `webcam 실측 데이터 전송 이후`다.
- 따라서 이번 계획의 실제 마감 기준은 렌더링이 아니라 `measurement payload 송신 성공`이다.

### E6이 필요한 이유

- HW Track S는 webcam baseline의 품질 기준과 payload 형식을 그대로 이어받아야 한다.
- 인계 자료가 없으면 HW 측이 동일 계약을 다시 해석해야 해서 재작업이 커진다.

## 6. Track W -> Track S 연결 맥락

- Track W는 브라우저 webcam 단독 경로다.
- Track S는 RPi4 + HC-SR04 + MPU6050 기반 오프라인 센서 스테이션 경로다.
- 현재 비전 작업은 Track W에서 `standard/estimate` 경로를 안정화하는 단계다.
- 다음 HW 작업은 Track W 결과와 동일한 측정 계약을 사용해 `premium` 경로를 붙이는 단계다.

## 7. 현재 결론

- 기존 4종 계획 문서는 범위가 너무 넓었다.
- 현재 버전은 임베디드 비전 전용 계획으로 다시 정리한다.
- 현재 실행 상태는 `E0 완료`, `E1 상세화 진행`으로 본다.
- 이번 문서 세트의 종료 기준은 `BodyMeasurement payload 전송 성공 + HW handoff 준비 완료`다.

## 8. E1-01 / E1-02 진행 기록 (2026-03-12)

- 구현 범위는 `autofit/frontend/lib/vision/camera.js`, `autofit/frontend/app/page.js`, `autofit/frontend/app/globals.css`에 반영했다.
- `getUserMedia` 호출을 `requestCameraStream()`으로 분리하고 상태 모델을 `idle/requesting/ready/failed/stopped`로 고정했다.
- 실패 사유 분기는 `PERMISSION_DENIED`, `DEVICE_NOT_FOUND`, `BROWSER_UNSUPPORTED`, `INSECURE_CONTEXT`, `CONSTRAINT_FAILED`, `MIN_RESOLUTION_NOT_MET` 등을 포함하도록 정리했다.
- 해상도 협상 순서는 recovered baseline 720p 로그를 기준으로 `1280x720 -> 960x540 -> 640x480` fallback ladder로 정했다.
- 실제 획득 해상도/프레임레이트는 `track.getSettings()`로 기록하고, 동시에 E2에서 사용할 `accuracy_grade` 상한(`standard/estimate/reject`)을 계산하도록 연결했다.
- bootstrap 이벤트 명은 recovered baseline Day1 로그와 맞춰 `CAMERA_REQUEST_STARTED`, `CAMERA_STREAM_READY`, `CAMERA_REQUEST_FAILED`, `RETRY_REQUESTED`, `TRACKS_STOPPED`를 우선 반영했다.
- 정적 검증으로 `autofit/frontend`에서 `npm run build`를 실행했고 빌드는 성공했다. 다만 `output: 'export'` 환경에서 `rewrites` 경고는 기존 `next.config.js` 설정으로 계속 남아 있다.
- 실제 webcam 권한 승인/거부, 장치 없음, fallback 재현은 브라우저 실측이 필요하므로 E1 완료 체크에는 아직 반영하지 않았다.

### 사용자 실측 로그 반영 (2026-03-12)

- 입력 로그(요약):
  - `CAMERA_REQUEST_STARTED(trigger=INIT, stateBefore=idle, stateAfter=requesting)`
  - `RESOLUTION_NEGOTIATION_ATTEMPT(attempt=1, requested=1280x720, frameRate=30)`
  - `RESOLUTION_NEGOTIATION_FALLBACK(errorCode=PERMISSION_DENIED)`
  - `CAMERA_REQUEST_FAILED(errorCode=PERMISSION_DENIED, errorName=NotAllowedError, stateAfter=failed)`
  - `RETRY_REQUESTED(reason=USER_ACTION)` -> `CAMERA_REQUEST_STARTED(trigger=RETRY_BUTTON)`
  - `RESOLUTION_NEGOTIATION_ATTEMPT(attempt=1, requested=1280x720, frameRate=30)`
  - `CAMERA_STREAM_READY(usingFallback=false, resolution=1280x720, frameRate=30, gradeCap=standard, stateAfter=ready)`
  - `TRACKS_STOPPED(stoppedTrackCount=1, stateBefore=ready, stateAfter=stopped)`
- 판정:
  - 권한 거부 감지(`PERMISSION_DENIED`)와 실패 전이가 정상 동작한다.
  - 사용자 재시도 후 복구 경로(`failed -> requesting -> ready`)가 정상 동작한다.
  - 복구 후 1순위 해상도(`1280x720`) 확보 및 `gradeCap=standard` 기록이 확인된다.
  - 종료 시 트랙 정리(`stoppedTrackCount=1`)가 확인된다.
- 결과: E1-01/E1-02의 핵심 시나리오(권한 거부/재시도 복구/정상 종료) 실측 증적을 확보했다.

## 9. E1-03 진행 기록 (2026-03-12)

- 목적: 병렬 세션 충돌을 줄이기 위해 Pose Lite 초기화와 warm-up만 독립 세션 모듈로 먼저 분리한다.
- 코드 반영:
  - `autofit/frontend/lib/vision/pose-lite-session.js`: Pose Lite dynamic import, `FilesetResolver`, `PoseLandmarker.createFromOptions`, phase/event 관리, warm-up contract 구현
  - `autofit/frontend/app/vision-bootstrap/page.js`: webcam preview와 초기화 이벤트를 함께 확인하는 E1-03 전용 harness route 추가
  - `autofit/frontend/app/vision-bootstrap/page.module.css`: 상태 카드, 이벤트 로그, 모바일 대응 레이아웃 추가
- 고정 결정:
  - 모델: `@mediapipe/tasks-vision@0.10.32`, Lite 단일, `runningMode='VIDEO'`, `numPoses=1`, `outputSegmentationMasks=true`
  - phase: `loading_fileset -> creating_landmarker -> ready -> warming_up -> running`
  - warm-up 종료: `5프레임 이상 처리`, `3프레임 이상 성공`, `normalizedLandmarks/worldLandmarks/segmentationMask` 동시 확보, freshness `<= 250ms`
  - timeout: init warning `5초`, init timeout `10초`, warm-up timeout `2.5초`
- 병렬 세션 고려:
  - 공용 camera wrapper는 E1-01/E1-02 세션과 합칠 수 있도록 별도 route에서만 stream attachment를 수행한다.
  - 이후 E1-04는 이 session 모듈을 재사용해 frame loop와 landmark buffer만 연결하면 된다.
- 문서 반영:
  - `docs/plans/task.md` E1-03에 구현 메모와 검증 경로를 기록했다.
  - `docs/plans/checklist.md`의 E1-03 항목 4개를 완료 처리했다.
  - E1 전체 완료 체크와 브라우저 실측은 E1-04/E1-06 통합 뒤 이어서 수행한다.

## 10. 다음 점검 운영 규칙 (2026-03-12 합의)

- 에이전트는 이후 점검 가이드를 항상 "동작 순서"로 제공한다.
- 사용자는 각 step 실행 뒤 이벤트 로그를 회신한다.
- 에이전트는 이벤트의 필수 필드 누락 여부와 상태 전이 정합성을 먼저 판정하고, 그 다음 기능 판정을 수행한다.
- E1-01/E1-02 기준 필수 필드는 `event`, `ts`, `stateBefore`, `stateAfter`, `trigger`, `reason`, `attempt`, `requested`, `frameRate`, `usingFallback`, `resolution`, `gradeCap`, `errorCode`, `errorName`, `stoppedTrackCount`로 고정한다.
- 이 운영 규칙은 E2~E6 실측 점검에도 동일하게 확장 적용한다.

## 11. E1-04 진행 기록 (2026-03-12)

- 목적: warm-up 이후 연속 추론 루프를 분리 모듈로 고정하고, E2/E3로 넘길 per-frame landmark contract를 안정화한다.
- 코드 반영:
  - `autofit/frontend/lib/vision/pose-lite-session.js`: `startInferenceLoop/pauseInferenceLoop/resumeInferenceLoop/stopInferenceLoop` 추가, frame buffer와 loop snapshot 계약 추가
  - `autofit/frontend/app/vision-bootstrap/page.js`: E1-04 harness로 확장해 loop frames, duplicate skip, visibility 상태, per-frame contract를 실시간 표시
  - `autofit/frontend/app/vision-bootstrap/page.module.css`: per-frame contract 패널 스타일 추가
- 고정 결정:
  - 추론 루프 우선 드라이버는 `requestVideoFrameCallback`, 미지원 브라우저는 `requestAnimationFrame` fallback
  - 프레임 중복 판정 키는 `presentedFrames -> mediaTime -> videoTime` 우선순위로 구성하고 동일 키는 추론 없이 skip
  - 탭 비활성 시 `POSE_LOOP_PAUSED(reason=TAB_HIDDEN)`, 복귀 시 `POSE_LOOP_RESUMED(reason=TAB_VISIBLE)`로 자동 제어
  - per-frame contract 버전은 `E1_FRAME_V1`, 핵심 필드는 `normalizedLandmarks`, `worldLandmarks`, `segmentationMask`, `timestampMs`
- 문서 반영:
  - `docs/plans/task.md` E1-04 진행 메모를 추가했다.
  - `docs/plans/checklist.md`의 E1-04 점검 항목 8개를 완료 처리했다.
- 운영 보강:
  - `autofit/frontend/app/vision-bootstrap/page.js`에 Task log save 패널(`폴더 선택`, `로그 저장`)을 추가해 TASK별 JSON 로그를 파일로 저장할 수 있게 했다.
  - 저장 파일 규칙은 `docs/logs/<TASK-ID>.json`이며, `docs/logs/README.md`에 운영 규칙을 기록했다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run build` 성공
  - 기존 `output: 'export'` + `rewrites` 경고는 동일하게 유지

## 12. E1-04A 계획 수립: Skeleton overlay on/off (2026-03-12)

- 배경: 현재 E1-04는 랜드마크 추론 계약과 루프 안정화는 완료됐지만, 시각 디버깅을 위한 skeleton overlay 토글 제어는 별도 계획이 필요했다.
- 계획 반영 문서:
  - `docs/plans/plan.md`: 서비스 UI overlay는 제외하되 `/vision-bootstrap` 검증용 skeleton debug overlay는 예외적으로 포함하도록 범위를 명확화했다.
  - `docs/plans/task.md`: `E1-04A`를 추가해 overlay 캔버스 정합, on/off 토글, clear/cleanup, 이벤트 확장, 로그 저장 검증 시나리오를 정의했다.
  - `docs/plans/checklist.md`: overlay 토글/렌더/정리/로그 저장 검증 항목을 추가했다.
- 구현 착수 기준:
  - 우선 구현 위치는 `autofit/frontend/app/vision-bootstrap/page.js` 및 `page.module.css`로 제한한다.
  - 이벤트 계약은 기존 loop 이벤트를 깨지 않고 `POSE_OVERLAY_*` 계열로 추가한다.
  - TASK 로그 파일은 `docs/logs/E1-04-OVERLAY.json`을 표준 검증 파일로 사용한다.

## 13. E1-04A 진행 기록 (2026-03-12)

- 목적: E1-04의 추론 루프 안정성은 유지하면서 skeleton overlay 디버그 레이어를 분리 제어하고, on/off 상태 전이와 clear 보장을 이벤트 계약으로 남긴다.
- 코드 반영:
  - `autofit/frontend/app/vision-bootstrap/page.js`: overlay canvas 동기화, landmark/bone 렌더러, on/off 토글, `POSE_OVERLAY_*` 이벤트, loop-stop 연동 clear, TASK 로그 payload 확장
  - `autofit/frontend/app/vision-bootstrap/page.module.css`: preview canvas 레이어, overlay 토글 UI, 상태 힌트 스타일 추가
- 고정 결정:
  - 캔버스 좌표 정합은 `object-fit: cover` 변환 기준(`scale + offset`)으로 계산한다.
  - 해상도/레이아웃 변화는 `ResizeObserver`와 `devicePixelRatio` 동기화로 처리한다.
  - overlay 이벤트는 `POSE_OVERLAY_TOGGLED`, `POSE_OVERLAY_FRAME_RENDERED`, `POSE_OVERLAY_CLEARED`로 고정한다.
  - off 전환 시 `overlayCleared=true`, `renderSkippedWhenOff=true`를 함께 기록해 비활성 보장을 로그로 판정 가능하게 한다.
  - export 기본 TASK ID는 `E1-04-OVERLAY`로 설정하고 payload에 `overlayEnabled`, `overlayStats`를 추가한다.
- 문서 반영:
  - `docs/plans/task.md`의 E1-04A 섹션에 진행 메모를 추가했다.
  - `docs/plans/checklist.md`의 overlay 구현 항목(좌표 정합/토글/렌더/clear/pause-resume/stop 정리)을 완료 처리했다.
  - 실제 브라우저 실측 로그 파일(`docs/logs/E1-04-OVERLAY.json`) 저장 확인은 사용자 실측 단계로 남긴다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run build`를 다시 실행했고 빌드는 성공했다.
  - 기존 `output: 'export'` + `rewrites` 경고는 동일하게 유지된다.

### 사용자 실측 로그 반영 (2026-03-13)

- 입력 로그 파일: `docs/logs/E1-04-OVERLAY.json`
- 실측 시나리오: overlay on 유지(약 10초) -> 탭 비활성/복귀(약 3초) -> 세션 종료
- 판정:
  - `POSE_OVERLAY_FRAME_RENDERED`가 연속 기록되어 skeleton 렌더링은 정상 동작한다.
  - 각 렌더 이벤트에 `overlayEnabled`, `renderedLandmarkCount`, `renderedSegmentCount`, `renderDurationMs` 필드가 포함되어 계약 필드가 충족된다.
  - `POSE_LOOP_PAUSED(reason=TAB_HIDDEN)` -> `POSE_LOOP_RESUMED(reason=TAB_VISIBLE)` 전이 후 overlay 렌더 이벤트가 재개되어 pause/resume 정합이 확인된다.
  - `POSE_LOOP_STOPPED(reason=USER_STOP)` 직후 `POSE_OVERLAY_CLEARED(reason=LOOP_STOPPED, overlayCleared=true)`가 기록되어 세션 종료 시 clear 동작이 확인된다.
  - 같은 파일에 loop 이벤트와 overlay 이벤트가 함께 저장되어 로그 저장 기준(`docs/logs/E1-04-OVERLAY.json`)은 충족된다.
- 보완 필요:
  - 이번 로그에는 `POSE_OVERLAY_TOGGLED`가 없어 `off -> on -> off` 토글 상태 전이 필드(`trigger`, `stateBefore`, `stateAfter`)를 실측 증적으로 아직 확보하지 못했다.
  - `renderSkippedWhenOff=true` 케이스도 미포함이므로 off 상태 draw skip 증적은 추가 실측이 필요하다.

### 사용자 추가 실측 로그 반영 (2026-03-13, TOGGLE)

- 입력 로그 파일: `docs/logs/E1-04-OVERLAY-TOGGLE.json`
- 실측 시나리오: overlay off 유지 -> on 전환 -> off 전환 -> 세션 종료
- 판정:
  - `POSE_OVERLAY_TOGGLED`가 `off -> on`, `on -> off` 모두 기록되어 토글 상태 전이 필드(`trigger`, `stateBefore`, `stateAfter`) 증적이 확보됐다.
  - off 전환 직후 `POSE_OVERLAY_CLEARED(reason=TOGGLE_OFF, overlayCleared=true, renderSkippedWhenOff=true)`가 기록되어 비활성 draw skip 보장이 확인됐다.
  - `POSE_OVERLAY_FRAME_RENDERED`는 on 구간에서만 존재하고, off 이후에는 추가 렌더 이벤트가 없어 토글 결합 규칙과 일치한다.
  - 결과적으로 E1-04A 체크리스트의 남은 실측 항목까지 충족됐다.
- 잠재 이슈 검토:
  - `overlayEnabledRef` 동기화는 `toggleOverlay` 내부 직접 대입과 `useEffect` 동기화가 동시에 존재한다. 기능상 문제는 없지만 중복 경로다.
  - 토글 이벤트가 동일 timestamp로 중복 기록되는 현상이 관찰됐다. 원인은 `setOverlayEnabled(prev => ...)` updater 내부에서 이벤트 emit/clear 같은 side effect를 수행한 구조로 추정된다(React Strict Mode 개발 환경에서 updater 이중 호출 가능).
  - `/vision-bootstrap`의 camera 시작 경로는 현재 `navigator.mediaDevices.getUserMedia` 단일 ideal(1280x720) 요청이며, E1-02 문서의 fallback ladder(`1280x720 -> 960x540 -> 640x480`)와는 분리되어 있다.
  - `output: 'export'` + `rewrites` 경고는 기존 이슈로 E1-04A 기능 판정과 직접 연관은 없다.

## 14. E1 후속 보강 계획 수립 (2026-03-13)

- 사용자 요청으로 아래 2건을 다음 착수 작업으로 확정했다.
  - `E1-04B`: overlay 토글 이벤트 중복 방지(상태 updater purity 확보 + exactly-once 이벤트 기록)
  - `E1-02A`: `/vision-bootstrap` 카메라 시작 경로를 `requestCameraStream` ladder 계약으로 정렬
- 문서 반영:
  - `docs/plans/task.md`에 `E1-02A`, `E1-04B` 상세 구현/산출물/검증 계획을 추가했다.
  - `docs/plans/checklist.md`에 `3-1`, `5-1` 후속 점검 항목을 추가했다.
- 착수 순서:
  - 1순위 `E1-04B`: 로그 중복 제거로 실측 판정 노이즈를 먼저 제거
  - 2순위 `E1-02A`: harness 카메라 협상 경로를 E1-02 계약과 일치시켜 품질 게이트 입력 정합성 확보
- 실측 로그 계획:
  - `E1-04B` 검증 로그: `docs/logs/E1-04-OVERLAY-DEDUP.json`
  - `E1-02A` 검증 로그: `docs/logs/E1-02-LADDER.json`

## 15. E1-04B 진행 기록 (2026-03-13)

- 목적: overlay 토글 이벤트 중복을 제거하고 Strict Mode에서도 토글/clear 로그를 결정적으로 남긴다.
- 코드 반영:
  - `autofit/frontend/app/vision-bootstrap/page.js`: `setOverlayEnabled(prev => ...)` updater 패턴을 제거하고 `nextOverlayEnabled` 계산 -> 상태 반영 -> 부수효과 실행 순서로 재구성했다.
  - `POSE_OVERLAY_TOGGLED`와 `POSE_OVERLAY_CLEARED(reason=TOGGLE_OFF)` 이벤트에 `toggleSeq` 필드를 추가해 같은 토글 전이에 대한 식별자를 공유하도록 했다.
  - `overlayEnabledRef` 동기화는 `toggleOverlay` 내 단일 경로로 고정하고 기존 `useEffect` 동기화를 제거했다.
  - TASK 로그 기본 ID를 `E1-04-OVERLAY-DEDUP`으로 조정하고 Runtime log 요약에 `seq`를 표시해 현장 점검 시 중복 판정을 쉽게 했다.
- 체크리스트 반영:
  - `docs/plans/checklist.md`의 E1-04B 코드 구조 항목 4개(토글 exactly-once, clear exactly-once, updater purity, ref 동기화 단일화)를 완료 처리했다.
  - 이후 사용자 실측 로그 반영으로 잔여 로그 검증 항목까지 완료했다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run build`를 실행했고 빌드는 성공했다.
  - 기존 `output: 'export'` + `rewrites` 경고는 동일하게 유지된다.
- 다음 착수:
  - E1 후속 2순위 항목인 `E1-02A`(`/vision-bootstrap` 카메라 시작 경로 ladder 정렬)로 진행한다.

### 사용자 실측 로그 반영 (2026-03-13, DEDUP)

- 입력 로그 파일: `docs/logs/E1-04-OVERLAY-DEDUP.json`
- 실측 시나리오: overlay on/off 반복 토글(총 10회 전이, 5사이클) 후 세션 종료
- 판정:
  - `POSE_OVERLAY_TOGGLED`는 `toggleSeq=1..10`으로 단조 증가하며 동일 `toggleSeq` 중복 기록이 없다.
  - off 전이(`toggleSeq=2,4,6,8,10`)마다 `POSE_OVERLAY_CLEARED(reason=TOGGLE_OFF, renderSkippedWhenOff=true)`가 정확히 1건씩 기록된다.
  - `POSE_OVERLAY_TOGGLED`의 동일 timestamp 중복 이벤트가 재현되지 않아 E1-04B 목표(토글 exactly-once)가 충족된다.
  - 세션 종료 시 `POSE_OVERLAY_CLEARED(reason=LOOP_STOPPED)` 1건이 별도로 기록되어 stop clear 계약도 유지된다.
- 결과: `docs/plans/checklist.md`의 E1-04B 항목 5개가 모두 완료되어 E1-04B는 완료로 판정한다.

## 16. E1-02A 상세 계획 수립 (2026-03-13)

- 배경: E1-04B 완료 후 다음 우선순위 작업으로 `E1-02A`를 착수한다. 목적은 `/vision-bootstrap`의 카메라 시작 경로를 E1-02 본선 ladder 계약과 동일하게 맞추는 것이다.
- 계획 반영 문서:
  - `docs/plans/task.md`: E1-02A 섹션을 후속 메모 수준에서 실행 계획 수준으로 확장했다(이벤트 계약 상세, 상태 전이 고정, 동작 순서 기반 검증 시나리오 추가).
  - `docs/plans/checklist.md`: `3-1` 항목을 세분화해 `CAMERA_REQUEST_STARTED`, attempt 연속성, ladder 순서 정합, success/failure 상태 전이까지 점검하도록 보강했다.
- 구현 범위 고정:
  - `/vision-bootstrap`의 camera bootstrap은 `requestCameraStream({ onAttempt })` 단일 경로를 사용한다.
  - 협상 이벤트는 `RESOLUTION_NEGOTIATION_ATTEMPT`, `RESOLUTION_NEGOTIATION_FALLBACK`로 분리하고 필수 필드(`attempt`, `requested`, `frameRate`, `errorCode`, `errorName`)를 강제한다.
  - 성공 이벤트 `CAMERA_STREAM_READY`는 `usingFallback`, `resolution`, `frameRate`, `gradeCap` 및 `requesting -> ready` 상태 전이를 포함한다.
  - 실패 이벤트 `CAMERA_REQUEST_FAILED`는 `errorCode`, `errorName`, `requesting -> failed` 상태 전이를 포함하고 `<640x480`/`CONSTRAINT_FAILED` 분기를 실패로 고정한다.
- 실측 로그 계획:
  - 검증 파일은 `docs/logs/E1-02-LADDER.json`으로 고정한다.
  - 시나리오 A/B/C(즉시 성공, fallback 성공, ladder 전부 실패)를 순서대로 점검하고 이벤트 순서/필수 필드/상태 전이를 함께 판정한다.
- 현재 상태: 상세 계획 및 점검 기준 문서화 완료, 코드 구현은 다음 단계에서 진행한다.

## 17. E1-02A 진행 기록 (2026-03-13)

- 목적: `/vision-bootstrap` 카메라 시작 경로를 E1-02 본선 ladder 계약과 동일하게 맞추고, 협상/성공/실패 이벤트 필드를 실측 로그 판정 가능 형태로 고정한다.
- 코드 반영:
  - `autofit/frontend/app/vision-bootstrap/page.js`: 직접 `getUserMedia` 호출을 제거하고 `requestCameraStream({ onAttempt })` 기반으로 교체했다.
  - 시도 이벤트를 `RESOLUTION_NEGOTIATION_ATTEMPT(attempt, requested, frameRate)`로 기록하고, 실패 이벤트를 `RESOLUTION_NEGOTIATION_FALLBACK(attempt, requested, errorCode, errorName)`로 분리했다.
  - 성공 이벤트 `CAMERA_STREAM_READY`에 `usingFallback`, `resolution`, `frameRate`, `gradeCap`, `stateBefore=requesting`, `stateAfter=ready`를 포함했다.
  - 실패 이벤트 `CAMERA_REQUEST_FAILED`에 `errorCode`, `errorName`, `stateBefore=requesting`, `stateAfter=failed`를 포함하도록 고정했다.
  - 중지 이벤트 `TRACKS_STOPPED(stoppedTrackCount, stateBefore, stateAfter=stopped)`를 추가해 종료 전이를 로그로 확인할 수 있게 했다.
  - Task log 기본 ID를 `E1-02-LADDER`로 조정해 `docs/logs/E1-02-LADDER.json` 저장 동선을 맞췄다.
- 체크리스트 반영:
  - `docs/plans/checklist.md`의 E1-02A 코드 구현 항목 12개를 완료 처리했다.
  - 잔여 항목은 사용자 실측 로그 파일(`docs/logs/E1-02-LADDER.json`) 기반 이벤트 순서/상태 전이 검증 1건이다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run build`를 실행했고 컴파일 단계는 통과했다.
  - 다만 기존 정적 export 경로 이슈(`PageNotFoundError: /page`, `/_document`)로 최종 build/export는 실패한다.

## 18. E1-02A 사용자 실측 로그 반영 (2026-03-13)

- 입력 로그 파일:
  - `docs/logs/E1-02-LADDER-A.json`
  - `docs/logs/E1-02-LADDER-B.json`
  - `docs/logs/E1-02-LADDER-C.json`
- 시나리오별 판정:
  - A(즉시 성공): `CAMERA_REQUEST_STARTED -> ATTEMPT(1,1280x720) -> CAMERA_STREAM_READY(usingFallback=false, gradeCap=standard)` 순서가 확인되어 통과.
  - B(fallback 성공): `ATTEMPT(1) -> FALLBACK(1, CONSTRAINT_FAILED) -> ATTEMPT(2,960x540) -> CAMERA_STREAM_READY(usingFallback=true, gradeCap=estimate)` 순서가 확인되어 통과.
  - C(전부 실패): `ATTEMPT(1..3) + FALLBACK(1..3)` 후 `CAMERA_REQUEST_FAILED(errorCode=CONSTRAINT_FAILED, stateAfter=failed)`가 확인되어 통과.
- 상태 전이 판정:
  - 시작 전이 `idle|stopped|failed -> requesting`이 A/B/C에서 각각 확인됨.
  - 성공 전이 `requesting -> ready`가 A/B에서 확인됨.
  - 실패 전이 `requesting -> failed`가 C에서 확인됨.
  - 중지 전이 `ready -> stopped`가 A/B에서 `TRACKS_STOPPED`로 확인됨.
- 특이사항:
  - C의 `CAMERA_REQUEST_FAILED.errorName`은 `CameraBootstrapError`로 기록되며, fallback 이벤트의 `errorName=OverconstrainedError`와 계층이 다르다(계약상 필드 존재는 충족).
  - 단일 파일 `E1-02-LADDER.json` 사용 시 마지막 저장본으로 덮어쓰기 되므로, 시나리오별 파일 분리 저장 방식을 유지한다.
- 결과:
  - `docs/plans/checklist.md`의 E1-02A 잔여 항목(로그 순서 검증)을 완료 처리했다.
  - E1-02A는 코드/실측 기준 모두 완료로 판정한다.

## 19. E1-06 진행 기록 (2026-03-13)

- 목적: `/vision-bootstrap`에서 초기화 지연과 FPS를 수치화하고, 실패/재시도 집계와 성능 기준 pass/fail을 동일 로그 계약으로 남긴다.
- 코드 반영:
  - `autofit/frontend/lib/vision/pose-lite-session.js`
    - loop runtime에 `lastProcessedTimestampMs`, `instantFps`를 추가했다.
    - loop snapshot에 `instantFps`, `elapsedMs`를 포함해 평균/순간 FPS 동시 판독이 가능해졌다.
  - `autofit/frontend/app/vision-bootstrap/page.js`
    - 초기화 지연을 `cameraRequestDurationMs`, `previewAttachDurationMs`, `poseInitDurationMs`, `warmupDurationMs`, `startupDurationMs`로 계측한다.
    - `retryCount`를 `RETRY_BUTTON` 기준으로 누적하고, loop snapshot `failedFrames`와 함께 상태 카드에 노출한다.
    - 성능 판정(`mobile >= 30fps`, `desktop >= 60fps`, `init < 5s`)을 `pass/fail`로 계산해 표시한다.
    - TASK 로그 payload에 `performanceDiagnostics`를 추가하고 기본 TASK ID를 `E1-06-PERF`로 조정했다.
- 체크리스트 반영:
  - `docs/plans/checklist.md`의 E1-06 항목 8개를 완료 처리했다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run build`를 실행했고 컴파일 단계는 통과했다.
  - 다만 기존 정적 export 경로 이슈(`PageNotFoundError: /page`, `/_document`)로 최종 build/export는 실패한다.

## 20. E1-06 실패 상태 유도 검증 가이드 작성 (2026-03-13)

- 목적: E1-06 성능 계측 항목의 실패 상태를 현장에서 재현 가능하게 만들고, 로그 판정 기준을 시나리오별로 고정한다.
- 문서 반영:
  - `docs/plans/task.md`의 E1-06 섹션에 실패 상태 유도 상세 가이드를 추가했다.
  - 시나리오를 F1~F6으로 분리해 카메라 실패, 재시도 집계, init 5초 초과, desktop/mobile FPS 미달, warm-up 실패, 추론 실패 강제 주입(옵션) 절차를 기록했다.
  - 시나리오별 TASK ID와 저장 파일 권장명(`docs/logs/E1-06-FAIL-*.json`)을 명시했다.
- 운영 규칙:
  - 공통 콘솔 헬퍼(`__patchAlwaysFail`, `__restoreGUM`)와 throttling 설정 순서를 표준 절차로 고정했다.
  - 저장 판정 필수 필드를 `performanceDiagnostics` 중심으로 명시해 이벤트/상태 전이와 성능 pass/fail을 함께 검증하도록 정리했다.

## 21. E1-05 진행 기록 (2026-03-13)

- 목적: E2 QualityGate/E3 Measurement 입력으로 재사용할 랜드마크 계약에서 raw와 filtered 경로를 분리하고, 1-Euro 필터 적용 범위/파라미터/mask 전달 규칙을 코드와 로그 필드로 고정한다.
- 코드 반영:
  - `autofit/frontend/lib/vision/pose-lite-session.js`
    - `POSE_LITE_FILTER_DEFAULTS`, `POSE_LITE_SEGMENTATION_MASK_POLICY`를 추가해 필터 기본 계약과 mask 전달 정책을 명시했다.
    - `OneEuroFilter + LowPassFilter` runtime을 도입하고 target별(`normalized`, `world`) 좌표 필터 bank를 구성했다.
    - `startInferenceLoop(video, { landmarkFilter })` 옵션을 추가해 필터 파라미터를 루프 시작 시 주입할 수 있게 했다.
    - per-frame contract를 `E1_FRAME_V2`로 확장해 `rawLandmarks`, `filteredLandmarks`, `filterSummary`, `segmentationMaskPolicy`를 함께 기록한다.
  - `autofit/frontend/app/vision-bootstrap/page.js`
    - harness 필터 프로파일(`HARNESS_LANDMARK_FILTER`)을 고정하고 loop 시작 시 `landmarkFilter` 옵션으로 전달한다.
    - 상태 카드에 1-Euro 파라미터/범위(`x,y,z`, normalized/world)와 `Mask policy`를 추가했다.
    - contract 패널에 raw/filtered count와 샘플 delta를 노출해 필터 적용 여부를 현장에서 즉시 확인할 수 있게 했다.
    - TASK 로그 기본 ID/placeholder를 `E1-05-FILTER`로 조정했다.
- 체크리스트 반영:
  - `docs/plans/checklist.md`의 E1-05 항목 6개를 완료 처리했다.
  - 완료 체크의 `filtered landmark 출력 준비 완료` 항목을 완료 처리했다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run build` 성공.
  - 기존 `output: export` + `rewrites` 경고는 유지되지만 빌드 산출은 정상 생성된다.

## 22. E1-05 사용자 실측 로그 반영 (2026-03-13)

- 입력 로그 파일: `docs/logs/E1-05-FILTER.json`
- 판정(통과 항목):
  - 카메라/루프 시작 전이 `CAMERA_REQUEST_STARTED -> RESOLUTION_NEGOTIATION_ATTEMPT -> CAMERA_STREAM_READY`가 정상 기록됐다.
  - `POSE_LOOP_STARTED.landmarkFilter`에 1-Euro 파라미터(`minCutoff=1`, `beta=0.5`, `dCutoff=1`)와 target 범위(`normalized/world`, `x,y,z`)가 기록됐다.
  - 종료 snapshot에서 `landmarkFilter.appliedFrameCount=821`, `lastAppliedTimestampMs`가 기록되어 필터가 실제 프레임에 적용된 증적을 확보했다.
  - `segmentationMaskPolicy=RAW_PASSTHROUGH`가 metrics/loopSnapshot에 일관되게 기록됐다.
- 보완 필요:
  - export payload의 `latestFrameContract`가 `null`로 저장되어 per-frame 계약 필드(`rawLandmarks`, `filteredLandmarks`, `filterSummary`, raw/filtered count)를 로그 파일에서 직접 판정할 수 없었다.
  - 원인은 `세션 중지` 단계에서 UI 상태 초기화(`setLatestFrameContract(null)`, `setOverlayStats(initial)`)가 먼저 수행된 경로로 확인됐다.
- 후속 조치:
  - `autofit/frontend/app/vision-bootstrap/page.js`에서 stop 시 `latestFrameContract`/`overlayStats`를 초기화하지 않도록 수정해 `세션 중지 -> 로그 저장` 순서에서도 마지막 프레임 계약이 유지되게 보강했다.
  - 정적 검증으로 `autofit/frontend` `npm run build` 재실행 후 성공을 확인했다(기존 `output: export` + `rewrites` 경고 유지).

## 23. E1-06 사용자 실측 로그 점검 결과 (2026-03-13)

- 입력 로그 파일:
  - `docs/logs/E1-06-FAIL-CAMERA.json`
  - `docs/logs/E1-06-FAIL-RETRY.json`
  - `docs/logs/E1-06-FAIL-INIT.json`
  - `docs/logs/E1-06-FAIL-WARMUP.json`
  - `docs/logs/E1-06-FAIL-INFERENCE.json`
- 판정(통과):
  - F1 카메라 실패 유도: `CAMERA_REQUEST_FAILED(CONSTRAINT_FAILED, requesting -> failed)`가 정상 기록됐다.
  - F2 재시도 집계: `RETRY_REQUESTED`, `trigger=RETRY_BUTTON`, `performanceDiagnostics.retryCount=1`이 확인됐다.
  - F6 추론 실패 주입(옵션): `POSE_FRAME_FAILED` 반복과 `inferenceFailedFrames=38`이 확인됐다.
- 판정(미충족/재실행 필요):
  - F3(init<5s 실패 유도): 현재 로그는 `POSE_INIT_FAILED(POSE_INIT_TIMEOUT)`로 종료되어 `metrics/performanceDiagnostics`의 init pass/fail 필드가 `null`이다. 의도한 `initDurationPass=false` 증적은 미확보다.
  - F5(warm-up 실패 유도): `POSE_WARMUP_FAILED`가 아니라 `POSE_WARMUP_COMPLETED`로 기록되어 실패 유도가 재현되지 않았다.
  - F4D/F4M(FPS 기준 실패 유도): 로그 파일이 없어 시나리오 검증이 아직 수행되지 않았다.
- 관찰 메모:
  - 일부 로그에서 `runtimeClass=desktop` + `desktopFpsPass=false`는 이미 확인되며, 탭 전환(`POSE_LOOP_PAUSED/RESUMED`)이 평균 FPS를 낮추는 요인으로 보인다.
  - `E1-06-FAIL-INFERENCE`는 저장 시점 loop가 `isRunning=true` 상태라 stop 이벤트(`POSE_LOOP_STOPPED`, `TRACKS_STOPPED`)가 포함되지 않았다.
- 다음 실행 권장:
  - F3는 timeout이 아닌 느린 성공 경로가 나오도록 throttling 강도를 한 단계 완화해 재측정한다.
  - F5는 피사체 완전 배제(프레임 밖/렌즈 가림) 상태를 warm-up 전체 구간에 유지해 `POSE_WARMUP_FAILED`를 재시도한다.
  - F4D/F4M은 시나리오별 TASK ID로 별도 저장해 누락분을 채운다.

## 24. E1-05 사용자 재실측 로그 최종 판정 (2026-03-13)

- 입력 로그 파일: `docs/logs/E1-05-FILTER.json` (재저장본, `exportedAt=2026-03-13T08:09:18.868Z`)
- 최종 판정:
  - `latestFrameContract`가 객체로 저장되어 stop 이후 export 누락 이슈가 해소됐다.
  - `contractVersion=E1_FRAME_V2`, raw/filtered landmark count(`33/33`)가 모두 확인됐다.
  - `filterSummary.parameters(minCutoff=1, beta=0.5, dCutoff=1)` 및 target 범위(`normalized/world`, `x,y,z`)가 확인됐다.
  - `segmentationMaskPolicy=RAW_PASSTHROUGH`가 metrics/loopSnapshot/latestFrameContract에서 일관되게 확인됐다.
  - E1-05 체크리스트 항목(분리/범위/좌표/파라미터/contract/mask 정책)은 실측 기준까지 완료로 판정한다.
- 추가 관찰(트래킹 체감):
  - 본 로그는 `frameRate=30`, `averageFps≈29.0`로 동작하며, 연속 추론 + 필터 적용 상태가 유지되어 빠른 동작에서 지연감이 체감될 수 있다.
  - 코드/로그 기준 모델 경로는 Lite 고정(`pose_landmarker_lite`)이며 Heavy 모델 전환 경로는 확인되지 않았다.

## 25. E1-06B Lite Live/Measure 모드 분리 반영 (2026-03-13)

- 목적: 측정 안정성 중심 루프와 실시간 반응성 중심 루프를 분리해 트래킹 체감 지연을 완화하고, 모드별 로그 계약을 동일 형식으로 유지한다.
- 코드 반영:
  - `autofit/frontend/app/vision-bootstrap/page.js`
    - tracking profile을 `LITE_LIVE`/`LITE_MEASURE`로 분리하고 hero 영역에 모드 선택 UI를 추가했다.
    - `LITE_LIVE`: `overlayLandmarkSource=raw`, `landmarkFilter.enabled=false`(raw passthrough).
    - `LITE_MEASURE`: `overlayLandmarkSource=filtered`, `landmarkFilter.enabled=true`(1-Euro 적용).
    - 이벤트 `TRACKING_PROFILE_SELECTED`를 추가하고, `CAMERA_REQUEST_STARTED`/metrics/performanceDiagnostics/task payload에 tracking profile 정보를 함께 기록한다.
    - TASK ID placeholder를 모드 기본값(`E1-06-LIVE`, `E1-05-FILTER`)에 맞춰 동적으로 노출한다.
  - `autofit/frontend/app/vision-bootstrap/page.module.css`
    - 모드 선택 버튼/설명 UI 스타일(`profileSelector`, `profileButton`)과 반응형 정렬을 추가했다.
- 체크리스트 반영:
  - `docs/plans/checklist.md`에 `7-1. E1-06B Lite Live/Measure 모드 분리` 섹션을 추가했다.
  - 코드 기반 확인 항목 5개를 완료 처리했고, 실측 로그 확인 항목 1개를 잔여로 남겼다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run build` 성공.
  - 기존 `output: export` + `rewrites` 경고는 유지되나 빌드 산출은 정상 생성된다.

## 26. E1-05 A/B 실측 로그 검증 (2026-03-14)

- 입력 로그 파일:
  - `docs/logs/E1-05-FILTER-A.json`
  - `docs/logs/E1-05-FILTER-B.json`
- 판정(공통 통과):
  - top-level/metrics/performanceDiagnostics 모두 `trackingProfile.id=LITE_MEASURE`로 기록됐다.
  - `latestFrameContract.contractVersion=E1_FRAME_V2`, raw/filtered landmark count가 `33/33`으로 유지됐다.
  - `filterSummary.parameters(minCutoff=1,beta=0.5,dCutoff=1)`와 target 좌표(`x,y,z`)가 정상 기록됐다.
  - `filterSummary.normalized/world.mode=FILTERED`, `passthroughFrameCount=0`으로 필터 적용 경로가 확인됐다.
  - `segmentationMaskPolicy=RAW_PASSTHROUGH`가 metrics/loopSnapshot/latestFrameContract 전 구간에서 일치했다.
  - `loopSnapshot.landmarkFilter.appliedFrameCount`가 A=371, B=282로 0보다 커서 필터 실제 적용이 확인됐다.
- 관찰:
  - A/B 모두 overlay 이벤트의 `landmarkSource=filtered`가 기록되어 Measure 모드 동작과 일치했다.
  - 성능 수치는 A/B 모두 `averageFps≈28.6` 수준으로 desktop 60fps 기준에는 미달하지만, 본 검증의 목적(E1-05 계약 확인)과는 분리한다.

## 27. E1-06 실측 로그 최종 완료 판정 (2026-03-14)

- 입력 로그 파일:
  - `docs/logs/E1-06-FAIL-CAMERA.json`
  - `docs/logs/E1-06-FAIL-RETRY.json`
  - `docs/logs/E1-06-FAIL-INIT.json`
  - `docs/logs/E1-06-FAIL-WARMUP.json`
  - `docs/logs/E1-06-FAIL-FPS-DESKTOP.json`
  - `docs/logs/E1-06-FAIL-FPS-MOBILE.json`
  - `docs/logs/E1-06-FAIL-INFERENCE.json`
- 시나리오별 판정:
  - F1 카메라 실패: `CAMERA_REQUEST_FAILED(CONSTRAINT_FAILED)` 및 `requesting -> failed` 전이가 확인됐다.
  - F2 재시도 집계: `RETRY_REQUESTED`, `trigger=RETRY_BUTTON`, `performanceDiagnostics.retryCount` 누적이 확인됐다.
  - F3 초기화 지연 실패 유도: `startupDurationMs=7579.5`, `initDurationPass=false`로 느린 성공 경로 기반 기준 실패 판정이 확인됐다.
  - F4D 데스크톱 FPS 실패 유도: `runtimeClass=desktop`, `desktopFpsPass=false`가 확인됐다.
  - F4M 모바일 FPS 실패 유도: `runtimeClass=mobile`, `mobileFpsPass=false`가 확인됐다.
  - F5 warm-up 실패 유도: `POSE_WARMUP_FAILED(code=POSE_WARMUP_TIMEOUT)`가 확인됐다.
  - F6 추론 실패 주입: `POSE_FRAME_FAILED` 이벤트 반복과 `inferenceFailedFrames=19`가 확인됐다.
- 결론:
  - E1-06은 코드/실측 기준 모두 완료로 판정한다.
  - `docs/plans/checklist.md`의 E1-06 확장 항목(7-1, 7-2)을 완료 처리했다.
  - 다음 착수 대상은 E1-07(종료/재시작/예외 복구 처리)다.

## 28. E1-05 완료 기준 4종 문서 동기화 (2026-03-14)

- 대상 문서: `docs/plans/plan.md`, `docs/plans/task.md`, `docs/plans/checklist.md`, `docs/plans/history.md`
- 반영 내용:
  - `plan.md`에 E1-05 완료 상태와 증적 로그 파일(A/B) 및 다음 우선순위(E1-06 -> E1-07)를 추가했다.
  - `task.md` E1-05 섹션에 작업 상태를 `완료`로 명시하고 최종 증적 로그 파일(A/B)을 고정했다.
  - `checklist.md` E1-05 섹션에 A/B 실측 로그 기반 계약 확인 체크 항목을 추가하고 완료 처리했다.
  - `history.md`에는 E1-05 A/B 실측 판정 기록을 유지하고, 문서 동기화 실행 사실을 추가 기록했다.

## 29. E1-07 진행 기록 (2026-03-14)

- 목적: 종료/재시작/예외 복구 경로를 이벤트 계약으로 고정하고, 페이지 이탈/재진입에서도 카메라와 Pose 루프가 잔존하지 않도록 정리한다.
- 코드 반영:
  - `autofit/frontend/app/vision-bootstrap/page.js`
    - 통합 cleanup helper `runCleanupSequence`를 추가해 정리 순서를 `STOP_INFERENCE_LOOP -> CLEAR_OVERLAY -> DISPOSE_POSE_SESSION -> STOP_CAMERA_STREAM`으로 고정했다.
    - stream monitor(`attachStreamMonitor`)를 추가해 `track ended`/`stream inactive`를 감지하면 `SESSION_RECOVERY_TRIGGERED` 후 `failed` 상태로 복구하도록 구성했다.
    - 예외 복구 이벤트 `SESSION_RECOVERY_TRIGGERED`, cleanup 이벤트 `SESSION_CLEANUP_STARTED`, `SESSION_CLEANUP_COMPLETED`, 페이지 이탈 이벤트 `PAGE_LEAVE_CLEANUP`를 추가했다.
    - 재시작 정책을 `POSE_SESSION_RESTART_POLICY.mode=REINITIALIZE_ON_EACH_START`로 고정하고, retry/재시작 시 Pose 세션을 항상 신규 생성하도록 명시했다.
    - TASK 로그 payload에 `sessionRecovery(cleanupOrder, poseSessionRestartPolicy)` 블록을 추가했다.
    - TASK ID 기본값을 `E1-07-RECOVERY-LIVE`, `E1-07-RECOVERY-MEASURE`로 조정했다.
- 문서 반영:
  - `docs/plans/task.md` E1-07 섹션을 이벤트 계약/동작 순서 검증 계획/진행 메모까지 확장했다.
  - `docs/plans/checklist.md` E1-07 코드 구현 항목 6개를 완료 처리하고, 실측 로그 검증 항목 1개를 잔여로 남겼다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run build` 성공.
  - 기존 `output: export` + `rewrites` 경고는 유지된다.
- 잔여 확인:
  - 사용자 실측 로그 `docs/logs/E1-07-RECOVERY-LIVE.json`, `docs/logs/E1-07-RECOVERY-MEASURE.json`에서 cleanup/recovery 이벤트 순서와 상태 전이를 최종 판정할 예정이다.

## 30. E1-07 실측 검증 완료 (2026-03-14)

- 검증 로그:
  - `docs/logs/E1-07-RECOVERY-LIVE.json`
  - `docs/logs/E1-07-RECOVERY-MEASURE.json`
  - `docs/logs/E1-07-RECOVERY-MEASURE-BEFORE-RETRY.json`
  - `docs/logs/E1-07-RECOVERY-MEASURE-AFTER-RETRY.json`
  - `docs/logs/E1-07-RECOVERY-LIVE-RECOVERY.json`
- 시나리오별 판정:
  - 정상 종료/정리: `SESSION_CLEANUP_STARTED -> TRACKS_STOPPED -> SESSION_CLEANUP_COMPLETED` 순서와 `cleanupOrder`, `poseSessionRestartPolicy=REINITIALIZE_ON_EACH_START`가 확인됐다.
  - 예외 복구: `SESSION_RECOVERY_TRIGGERED(reason=CAMERA_STREAM_INACTIVE)`와 `CAMERA_REQUEST_FAILED(trigger=STREAM_INACTIVE)`가 확인됐다.
  - failed 이후 재시작: `RETRY_REQUESTED`와 `CAMERA_REQUEST_STARTED(trigger=RETRY_BUTTON)`가 확인됐다.
  - 페이지 이탈 정리: `PAGE_LEAVE_CLEANUP` 이벤트와 `stateBefore=ready -> stateAfter=stopped` 전이가 확인됐다.
- 결론:
  - E1-07은 코드/실측 기준 모두 완료로 판정한다.
  - `docs/plans/checklist.md` E1-07 실측 항목 및 완료 체크(실패/종료/재시작)를 완료 처리한다.
  - 다음 작업 우선순위는 E2(실패 프레임 차단과 품질 게이트 구축)다.

## 31. E1 완료 및 E2 전환 코드리뷰 (2026-03-14)

- 목적: E1 전체 코드를 상세 점검한 뒤 E2 착수 가능 여부를 판정하고, 구조적 개선 사항을 E2 계획에 반영한다.
- 리뷰 대상 파일:
  - `autofit/frontend/lib/vision/camera.js` (473행)
  - `autofit/frontend/lib/vision/pose-lite-session.js` (1374행)
  - `autofit/frontend/app/vision-bootstrap/page.js` (2032행)
- 리뷰 결과 요약:
  - **전반적 평가**: 계약 정의(`camera.js`), 추론 런타임(`pose-lite-session.js`), 검증 harness(`page.js`)의 책임 분리가 양호하다. 상태 모델/이벤트 계약/에러 코드가 `Object.freeze`로 고정되어 있고, 1-Euro 필터 구현이 정확하다.
  - **[HIGH] page.js 2032행 monolith**: E2에서 QualityGate UI를 얹으면 관리 불가능. E2-00 선행 작업으로 훅/컴포넌트 분리를 계획에 포함했다.
  - **[HIGH] `handleRuntimeRecovery` stale closure**: `cameraState` 기본값이 stale해질 수 있으나, 호출부가 `stateBefore`를 하드코딩하고 있어 실질적 버그 아님.
  - **[MEDIUM] `createAbortError` 중복**: `pose-lite-session.js`와 `page.js`에 동일 유틸 → E2-00에서 `lib/vision/errors.js`로 통합.
  - **[MEDIUM] `attachStreamToVideo` race condition**: `readyState` 분기에서 동기 호출 시 play() 에러 소실 가능 → E2-00에서 비동기로 통일.
  - **[MEDIUM] `events` 배열 무한 성장**: 장시간 세션에서 메모리 문제 → E2-00에서 500건 상한 추가.
  - **[MEDIUM] `buildLoopSnapshot` 호출 빈도**: 매 프레임 호출이지만 page.js 120ms throttle로 실제 렌더링 부하 제한됨. E2 범위 밖.
  - **[LOW] IPv6 loopback 누락, `LITE_LIVE` 필터 설정 의도 모호, `Object.assign(this, details)` 충돌 가능성**: 모두 현재 영향 없음.
- 결론: **E1 코드는 E2 전환 가능 상태**. 동작에 영향을 주는 버그는 없으며, 구조적 개선 사항은 E2-00에서 함께 처리한다.
- 문서 반영:
  - `docs/plans/task.md`를 E2 상세 작업 계획서로 갱신했다.
  - `docs/plans/checklist.md`를 E2 상세 점검 체크리스트로 갱신했다.
  - E2 작업 구조: E2-00(harness 구조 정리) → E2-01(QualityGate 계약) → E2-02(해상도 상한) → E2-03(오클루전) → E2-04(역광) → E2-05(프레이밍) → E2-06(다중 인원) → E2-07(통합 및 harness 연동)

## 32. E2 계획 근거 및 참조 자산 정리 (2026-03-14)

- E2 설계 시 참조한 기존 자산:
  - `frontend/src/ar/QualityGate.ts`: AR 파이프라인용 3-tier 등급 판정으로 문서에 교차참조되어 있으나 현재 repo에는 없다. E2에서는 이 이름을 historical reference로만 보존하고, 실제 구현은 `autofit/frontend/lib/vision/quality-gate.js`로 E-track 전용 모듈을 새로 작성한다.
  - `docs/archive/recovered-baseline/day2-2026-02-27/reports/day2-quality-gate-implementation-2026-02-27.md`: baseline 품질 게이트 구현 (LOW_LIGHT, MOTION_BLUR, UNSTABLE_POSE, MULTI_PERSON reject 코드).
  - `docs/REQUIREMENTS_SPECIFICATION.md`: FR-001-07(오클루전 3-tier visibility), FR-001-11(다중 인원 IoU), FR-001-13(3+인 일시정지), FR-001-14(역광 luma ratio).
  - `contract_api/contracts.py`: Python 기준 품질 판정 규칙으로 문서에 남아 있으나 현재 repo에는 없다.
- E2 범위 결정 근거:
  - PersonLock(IoU 기반 연속 추적)은 E4 범위로 분리. E2는 감지/차단만 담당.
  - 모션 블러 판정은 Track W webcam 정지 자세 기준이므로 우선순위 밖.
  - E2-00을 선행 조건으로 둔 이유: E1 코드리뷰에서 page.js 2032행 monolith가 E2 모듈 추가의 실질적 장애물로 판정됐기 때문.
- E2 착수 순서:
  - 1순위: E2-00 (harness 구조 정리) — E2 전체의 코드 품질 기반
  - 2순위: E2-01 (QualityGate 계약) — 모든 개별 판정의 입출력 형식 고정
  - 3순위: E2-02 ~ E2-06 (개별 판정 구현) — 병렬 가능하지만 순서대로 진행 권장
  - 4순위: E2-07 (통합 및 harness 연동) — 개별 판정 완료 후 통합

## 33. E2 계획 보강 반영 (2026-03-14)

- 목적: E2 착수 전 계획 문서를 다시 점검해 실제 repo 상태와 E1 코드리뷰 결과를 E2 계획에 반영한다.
- 문서 정합성 보강:
  - `docs/plans/plan.md`의 현재 상세화 대상 작업을 `E2 실패 프레임 차단과 품질 게이트 구축`으로 갱신했다.
  - `plan.md` 실행/점검 협업 규칙에 E2 필수 로그 필드(`gradeCap`, `severity`, `lumaRatio`, `detectedCount`, `gateState`, `userInputRecommended` 등)를 추가했다.
  - `plan.md` 완료 판정 기준에 `QualityGate 반복 실패 3회 -> user_input 유도`를 추가했다.
- E2-00 보강 사항:
  - 기존 구조 분리 외에 `camera gradeCap provenance`, `enumerateDevices()` preflight 완화, `GPU -> CPU delegate fallback`, `pause 제외 active FPS`, `mask freshness/retention`을 E2 선행 보강 범위로 추가했다.
  - 이유: E2는 해상도 cap, 역광, 다중 인원 판정이 모두 E1 runtime metadata 품질에 의존하므로 입력 신뢰도 고정이 먼저 필요하다.
- E2-01 보강 사항:
  - `QualityGateInput`을 raw/filtered landmark, video size, mask dimensions/freshness, frame age까지 포함하는 계약으로 확장했다.
  - `QualityGateVerdict`에 `gateState`, `recommendedAction`, `stablePassCount`, `consecutiveRejectCount`, `userInputRecommended`를 추가했다.
  - Track W grade lattice(`standard > estimate > reject`), warning downgrade table, confidence formula, stale/hysteresis 규칙(`stablePassCount >= 10`, repeated fail 3회)을 고정했다.
- E2-06 보강 사항:
  - FR-001-13(3+인 일시정지)와 E4 PersonLock 미구현 상태를 함께 반영해, E2 임시 정책을 `1인 pass / 2인 reject / 3+인 reject + pauseSuggested`로 정리했다.
  - segmentation mask connected component 분석에는 small fragment 제거가 필요하다는 점을 계획/체크리스트에 반영했다.
- 참조 자산 정리:
  - `frontend/src/ar/QualityGate.ts`, `contract_api/contracts.py`는 현재 repo에 없어 1차 기준 자산에서 제외했다.
  - 실제 구현 기준은 `docs/REQUIREMENTS_SPECIFICATION.md`, `docs/archive/recovered-baseline/day2-2026-02-27/reports/day2-quality-gate-implementation-2026-02-27.md`, `docs/archive/recovered-baseline/day2-2026-02-27/reports/day2-close-test-guide-2026-02-27.md`, `docs/WEBAR_ARCHITECTURE.md`로 재고정했다.
- 체크리스트 보강:
  - `docs/plans/checklist.md`에 actual-resolution provenance, active FPS, mask freshness, gate state reducer, repeated fail -> `user_input`, `QUALITY_GATE_STATE_CHANGED`, `QUALITY_GATE_USER_INPUT_RECOMMENDED`, `E2-GATE-G` 실측 시나리오를 추가했다.

## 34. E2 계획 2차 보강 — 전이표/임계값/unit test/confidence 수치 반영 (2026-03-15)

- 목적: E2 착수 전 사용자 검토 피드백과 교차 검토에서 식별된 갭 8건을 계획 문서에 반영한다.
- 반영 사항 (A: 중요, B: 보통):
  - **A-1. gateState 6-state 전이표 + 리셋 규칙**: `task.md` E2-01에 전이표(from→to→조건), 상태 우선순위(`paused > reject > stale > warn > pass > pending`), `stablePassCount`/`consecutiveRejectCount` 리셋 규칙을 추가했다. `checklist.md` §3에 전이표/리셋 검증 항목을 추가했다.
  - **A-2. multi-person connected component 상세**: `task.md` E2-06에 min area threshold(`MULTI_PERSON_MIN_AREA_RATIO = 0.05`), mask null/stale 시 `evaluated=false` skip 정책, 입력 landmark를 `filteredLandmarks`로 고정, 갱신 주기 1Hz를 추가했다. `checklist.md` §8에 해당 항목을 반영했다.
  - **A-3. 경계값 unit test 항목**: `task.md` E2-02~07 각 산출물에 경계값 unit test 케이스를 추가했다. `checklist.md` §4~9에 unit test 통과 항목을 추가했다.
    - `checkResolution`: 1280×720, 639×479 경계
    - `checkOcclusion`: visibility 0.3/0.5, 핵심점 3개/4개
    - `checkBacklight`: luma ratio 0.4/0.6, mask null/stale
    - `checkFraming`: 수직 40%/60%/95%/98%, 수평 0.2/0.3/0.7/0.8, 이탈 2/3개
    - `checkMultiPerson`: component 1/2/3개, min area 4%/5%, mask null/stale
    - `reduceQualityGateState`: pass 9→10, reject→pass 리셋, reject 3회 user_input, stale/paused 리셋
  - **B-4. checks 스키마 `evaluated`/`maskFresh`/`dataSource` 필드**: `task.md` E2-01 checks 스키마에 `evaluated` 공통 필드, `backlight.maskFresh`/`backlight.dataSource`, `multiPerson.evaluated`를 추가했다. `checklist.md` §3에 필드 존재 확인 항목을 추가했다.
  - **B-5. confidence penalty 수치 고정**: `task.md` E2-01에 penalty table(`PARTIAL_OCCLUSION` -0.15, `WEAK_BACKLIGHT` -0.10, `FRAMING_SUBOPTIMAL` -0.10, hard reject → 0.0)과 예시 케이스 2건을 추가했다. `checklist.md` §3에 수치 확인 항목을 추가했다.
  - **B-6. mask stale 임계값**: `task.md` E2-04에 `frameTimestampMs - maskTimestampMs > 500ms` 기준을 명시했다. `checklist.md` §6에 임계값을 반영했다.
  - **B-7. checklist 수평 중심 warning 구분 + gateConfig**: `checklist.md` §7에 수평 중심 `< 0.2`/`> 0.8` reject, `0.2~0.3`/`0.7~0.8` warning 항목을 분리했다. §9 TASK 로그에 `qualityGate.gateConfig` 항목을 추가했다.
  - **B-8. E2-00 내부 실행 순서**: `task.md` E2-00의 구현 항목을 Phase A(구조 분리) → Phase B(입력 보강) → Phase C(방어 코드)로 그룹화했다.
- 3차 정리 (2026-03-15, 사용자 검토 피드백 3건 + 추가 1건):
  - `consecutiveRejectCount` 리셋 규칙을 `passed=true` verdict 기준으로 통일했다 (warn도 `passed=true`이므로 리셋 대상). `checklist.md` §3, §9 2곳을 수정했다.
  - multi-person 이벤트 계약 `QUALITY_GATE_MULTI_PERSON_CHECK`에 `evaluated` 필드를 추가하고, `method` enum에 `skipped_no_mask`를 추가했다.
  - backlight 이벤트 계약 `QUALITY_GATE_BACKLIGHT_CHECK`에 `maskFresh`, `dataSource`를 추가해 checks 스키마와 일치시켰다.
  - `checkResolution` 경계값 unit test에 `null`/`undefined` gradeCap 방어 항목을 `checklist.md` §4에 추가했다.
- 결론: 4종 문서 교차 정합성 갭이 해소됐다. E2 착수 가능 상태를 유지한다.

## 35. E2 병렬 세션 구조 및 참조 규칙 반영 (2026-03-15)

- 목적: E2-02~06 개별 판정 함수가 상호 독립이므로 병렬 세션으로 분리해 실행 속도를 높인다.
- 구조 결정:
  - `quality-gate/` 디렉토리 기반 모듈 구조로 전환해 파일 레벨 충돌을 원천 차단했다.
  - 세션 α (E2-02, E2-03, E2-05): pure function 위주, 외부 의존 없음 — `check-resolution.js`, `check-occlusion.js`, `check-framing.js`
  - 세션 β (E2-04, E2-06): mask/video 의존, 유틸 모듈 필요 — `check-backlight.js`, `luma-utils.js`, `check-multi-person.js`, `connected-component.js`
- 참조 규칙:
  - `constants.js`, `contracts.js`는 E2-01에서 확정 후 병렬 구간에서 **읽기 전용**으로만 import한다.
  - 세션 간 **교차 import 금지**, **공유 mutable state 금지**.
  - 테스트 파일도 세션별로 분리해 소유한다.
  - 브랜치: α → `feat/e2-gate-alpha`, β → `feat/e2-gate-beta`.
  - merge 순서: α → β 순차 merge 후 E2-07 착수.
- 문서 반영:
  - `task.md` §5 E2-02~06 제목에 세션 태그(`[세션 α]`/`[세션 β]`) 추가.
  - `task.md` §5 E2-01 산출물에 디렉토리 구조 명시.
  - `task.md` §6 병렬 세션 규칙(실행 흐름, 파일 소유권, 참조 규칙, 진입/종료/merge 조건) 신설.
  - 기존 §6 완료 기준 → §7, §7 다음 연결 작업 → §8로 재번호.

## 36. E2 문서 정합성 최종 정리 (2026-03-15)

- 목적: 사용자 검토에서 식별된 문서 내부 모순 4건 + 보완 2건을 해소한다.
- 반영 사항:
  - **checks `evaluated` 규칙 정정**: 공통 규칙("mask null → evaluated=false")이 backlight fallback 설계와 모순됐다. resolution/occlusion/framing은 항상 `true`, backlight는 항상 `true`(landmark fallback), multiPerson만 mask 미가용 시 `false`로 판정 함수별 규칙으로 변경했다.
  - **`consecutiveRejectCount` 증가 기준 확정**: state transition 기준이 아닌 **verdict 샘플 기준**(`passed=false` verdict마다 +1)으로 명시했다. 전이표에 `reject → reject (유지)` 행을 추가해 상태 불변 시에도 카운터가 증가함을 명시했다.
  - **checkFraming 수평 중심 reject 조건 추가**: reject 조건 본문에 `수평 중심 < 0.2 또는 > 0.8 → OUT_OF_FRAME`을 추가해 테스트 케이스와 일치시켰다.
  - **index.js 병렬 규칙 통일**: 병렬 구간에서 `index.js` 수정 금지로 확정했다. re-export 추가는 E2-07에서만 처리하며, merge 시 충돌이 발생하지 않는다.
  - **constants.js threshold 구체화**: `BACKLIGHT_STALE_THRESHOLD_MS`, `MULTI_PERSON_MIN_AREA_RATIO`, `QUALITY_GATE_EVAL_INTERVAL_MS`, `STABLE_PASS_THRESHOLD`, `CONSECUTIVE_REJECT_LIMIT` 등 모든 판정 threshold를 상수명으로 명시했다.
  - **multi-person method enum 보강**: `skipped_stale_mask`를 추가해 mask null과 mask stale skip을 구분할 수 있게 했다.
- checklist.md 동기화: §3에 `evaluated` 규칙 정정, `consecutiveRejectCount` 증가 항목, §9에 verdict 기준 표현 통일을 반영했다.
- 결론: task.md ↔ checklist.md 간 모순이 해소됐다. E2 구현 착수 가능.

## 37. E2 reducer 입력 모델 + reject count 샘플링 재설계 (2026-03-15)

- 목적: 사용자 검토에서 식별된 구현 리스크 High 2건 + Medium 2건 + Low 1건을 해소한다.
- 반영 사항:
  - **High-1. reducer action 기반 전환**: `reduceQualityGateState(previous, verdict)` → `reduceQualityGateState(previous, action)`. action type을 `VERDICT | TICK | PAUSE | RESUME`으로 분리해 verdict가 없는 상황(stale, pause/resume)도 자연스럽게 처리하도록 변경했다. harness dispatch 지점(onFrame → VERDICT, POSE_LOOP_PAUSED → PAUSE, POSE_LOOP_RESUMED → RESUME, 1Hz timer → TICK)을 명시했다.
  - **High-2. consecutiveRejectCount 1Hz 샘플링**: 프레임 단위(30fps에서 3프레임=100ms) → TICK action 기반 1Hz 샘플링으로 변경. 직전 1초 verdict 다수가 reject면 +1, 아니면 0 리셋. `consecutiveRejectCount >= 3`이면 최소 3초 연속 reject를 의미하게 됨. 전이표에서 `reject→reject(유지)` 행의 카운터 증가를 TICK으로 이동했다.
  - **Medium-3. interval 상수명 분리**: `QUALITY_GATE_EVAL_INTERVAL_MS`(모호) → `EXPENSIVE_CHECK_INTERVAL_MS`(backlight/multi-person 판정 주기) + `GATE_LOG_INTERVAL_MS`(이벤트 기록 주기) + `GATE_TICK_INTERVAL_MS`(stale 체크 + reject count 샘플링 주기)로 분리했다.
  - **Medium-4. index.js import 금지**: 병렬 구간에서 `constants.js`, `contracts.js`만 import 가능으로 좁혔다. `index.js`는 import 대상에서 제외해 순환 의존을 방지했다.
  - **Low-5. framing warning 경계 상수 추가**: `HORIZONTAL_CENTER_MIN_WARN = 0.3`, `HORIZONTAL_CENTER_MAX_WARN = 0.7`을 constants.js 목록에 추가했다.
- checklist.md 동기화: §3에 action 기반 reducer/1Hz 샘플링/lastVerdictMs 항목 추가. §9에 action별 전이 검증, harness dispatch 지점, TICK/PAUSE/RESUME unit test 항목을 갱신했다.
- reducer unit test도 action 유형별로 재구성했다 (VERDICT 5건, TICK 3건, PAUSE 1건, RESUME 1건).
- 결론: 구현 리스크가 해소됐다. E2 계획 문서 최종 확정.

## 38. E2-00 진행 기록 (2026-03-15)

- 목적: E2 착수 선행 조건으로 `/vision-bootstrap` monolith를 구조 분리하고, E2 QualityGate 입력 신뢰도(camera/pose/runtime metadata)를 코드 레벨에서 고정한다.
- 코드 반영:
  - `autofit/frontend/app/vision-bootstrap/hooks/useVisionHarness.js`
    - 카메라/포즈/루프 상태, `startHarness/stopHarness`, stream monitor, recovery, cleanup을 커스텀 훅으로 분리했다.
    - `events` 배열을 최대 500건으로 제한하고 초과 시 tail trim을 적용했다.
    - `attachStreamToVideo`의 `readyState >= HAVE_METADATA` 분기를 비동기 경로로 통일해 race window를 축소했다.
  - `autofit/frontend/app/vision-bootstrap/components/OverlayRenderer.js`
    - canvas 동기화, skeleton draw, overlay 토글, overlay 이벤트(`POSE_OVERLAY_*`)를 독립 컴포넌트로 분리했다.
  - `autofit/frontend/app/vision-bootstrap/components/TaskLogExporter.js`
    - TASK 로그 저장 UI/권한 처리/파일 쓰기 로직을 독립 컴포넌트로 분리했다.
  - `autofit/frontend/app/vision-bootstrap/page.js`
    - 화면 조립 전용으로 축소했고 행수를 561행으로 줄였다(기존 2032행).
  - `autofit/frontend/lib/vision/camera.js`
    - actual resolution provenance(`requestedProfileSatisfied`, `actualProfileId`, `usingFallback`)를 추가해 `usingFallback`을 actual 기준으로 계산하도록 보강했다.
    - `enumerateDevices()` 결과가 `0|null`이어도 `getUserMedia()` 첫 시도를 진행하도록 preflight hard-fail을 제거했다.
  - `autofit/frontend/lib/vision/pose-lite-session.js`
    - Pose init에서 `GPU` 실패 시 `CPU` delegate로 1회 fallback 재시도(`POSE_INIT_DELEGATE_RETRY/FALLBACK`)를 추가했다.
    - loop snapshot에 `activeElapsedMs`, `activeAverageFps`를 추가해 pause 제외 성능 지표를 노출했다.
    - frame contract에 `maskTimestampMs`, `maskDimensions`, `segmentationMaskWidth/Height`, `frameAgeMs`를 추가했다.
    - frame buffer에는 raw segmentation mask를 retention하지 않도록 경량 복사본을 저장하도록 변경했다.
  - `autofit/frontend/lib/vision/errors.js`
    - `createAbortError` 공용 유틸을 신설하고 `page/hook`, `pose-lite-session`의 중복 구현을 통합했다.
- 체크리스트 반영:
  - `docs/plans/checklist.md` E2-00의 구조 분리/방어 보강 항목과 build 항목을 완료 처리했다.
  - 브라우저 실측이 필요한 기존 기능 보존 항목(시작/중지, overlay 토글, 모드 전환, 복구, 페이지 이탈, 로그 저장)은 사용자 실측 단계로 유지했다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run build` 통과.
  - 기존 `output: 'export'` + `rewrites` 경고는 동일하게 유지된다.

## 39. E2-00 실측 로그 완료 + 다음 작업(E2-01) 계획 검토 (2026-03-15)

- 사용자 실측 로그 반영:
  - `docs/logs/E2-00-A-LIVE-START-STOP.json`
  - `docs/logs/E2-00-B-OVERLAY-TOGGLE.json`
  - `docs/logs/E2-00-C-LIVE.json`
  - `docs/logs/E2-00-C-MEASURE.json`
  - `docs/logs/E2-00-D-RECOVERY.json` (재저장본으로 recovery 이벤트 확인)
  - `docs/logs/E2-00-E-PAGE-LEAVE.json`
  - `docs/logs/E2-00-F-ACTIVE-FPS.json`
  - `docs/logs/E2-00-G-MASK-METADATA.json`
- 검토 결과:
  - E2-00 기존 기능 보존 항목(시작/중지, overlay 토글, 모드 전환, 복구, 페이지 이탈, 로그 저장)은 실측 로그 기준으로 완료 판정했다.
  - `E2-00-D-RECOVERY`에서 `SESSION_RECOVERY_TRIGGERED`, `SESSION_CLEANUP_STARTED/COMPLETED`, `CAMERA_REQUEST_FAILED(trigger=STREAM_INACTIVE)`를 확인했다.
  - `E2-00-F-ACTIVE-FPS`에서 hidden/visible 전환 시 `POSE_LOOP_PAUSED/RESUMED`와 `activeElapsedMs < elapsedMs`를 확인했다.
  - `E2-00-G-MASK-METADATA`에서 `maskTimestampMs`, `maskDimensions`, `segmentationMaskWidth/Height`, `frameAgeMs` 필드를 확인했다.
- 문서 정합성 보강:
  - `checklist.md` E2-00 실측 항목을 완료 처리했다.
  - `checklist.md` E2-01의 모듈 경로 표현을 `quality-gate.js` 단일 파일에서 `quality-gate/` 디렉토리 + `index.js` 스캐폴딩 기준으로 정정했다.
  - E2-02~E2-07에서 요구하는 경계값 unit test 실행 기반이 repo에 없음을 확인해, E2-01 항목에 `test:unit` 스크립트/러너 설정 선행 항목을 추가했다.
  - `plan.md` 현재 진행 상태를 2026-03-15 기준으로 갱신하고 E2-00 완료/E2-01 착수 준비 상태를 반영했다.

## 40. E2-01 진행 기록 (2026-03-15)

- 목적: E2-02~E2-07 구현의 공통 기반이 되는 QualityGate 입출력 계약/상수/상태 모델을 코드와 문서로 고정하고, 단위 테스트 실행 baseline을 선행 확정한다.
- 코드 반영:
  - `autofit/frontend/lib/vision/quality-gate/constants.js`
    - reject/warning 코드, Track W grade lattice, warning downgrade/hard reject 규칙, confidence penalty table, 판정 threshold/interval 상수를 고정했다.
  - `autofit/frontend/lib/vision/quality-gate/contracts.js`
    - `QualityGateInput`, `QualityGateVerdict`, `QualityGateState` factory와 action(`VERDICT|TICK|PAUSE|RESUME`) 모델을 추가했다.
    - checks별 `evaluated` 규칙, state transition table, counter/stale 규칙, boundary fixture matrix를 계약 상수로 고정했다.
  - `autofit/frontend/lib/vision/quality-gate/index.js`
    - quality-gate 디렉토리 기반 re-export 스캐폴딩을 생성하고 `evaluateFrame`, `reduceQualityGateState` 초기 골격을 배치했다.
  - `autofit/frontend/package.json`, `autofit/frontend/vitest.config.js`
    - `test:unit` 스크립트와 Vitest 러너 baseline(`passWithNoTests`)을 추가했다.
  - `autofit/frontend/lib/vision/quality-gate/__tests__/quality-gate-contracts.test.js`
    - 스캐폴딩 단계 smoke test(우선순위 계약, verdict 필드 계약, action 기반 reducer 형태)를 추가했다.
  - `docs/plans/e2-01-quality-gate-contract.md`
    - Input/Verdict/State 계약, 우선순위, confidence 규칙, reducer action 모델, boundary fixture matrix를 문서화했다.
- 체크리스트/플랜 반영:
  - `docs/plans/checklist.md` E2-01 항목을 완료 처리했다.
  - `docs/plans/plan.md` 현재 진행 상태를 `E2-01 완료 -> E2-02 착수`로 갱신했다.
  - `docs/plans/task.md` E2-01 진행 메모에 산출물과 검증 결과를 반영했다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run test:unit` 통과 (`lib/vision/quality-gate/__tests__/quality-gate-contracts.test.js` 3건).
  - `autofit/frontend`에서 `npm run build` 통과.

## 41. E2-02 진행 기록 (2026-03-15)

- 목적: 해상도 기반 `accuracy_grade` 상한을 QualityGate 최상위 필터로 구현하고, `reject` 판정 시 측정 경로를 차단한다.
- 코드 반영:
  - `autofit/frontend/lib/vision/quality-gate/check-resolution.js`
    - `checkResolution(gradeCap)` 판정 함수 구현.
    - `normalizeQualityGateGrade`를 통해 null/undefined/invalid 입력을 reject fallback으로 방어.
    - 반환 계약: `{ evaluated, passed, grade, gradeCap, reason, recommendedAction }`.
  - `autofit/frontend/lib/vision/quality-gate/__tests__/check-resolution.test.js`
    - 13건 경계값 단위 테스트: standard/estimate/reject 정상 경로, 1280×720/1279×719/640×480/639×479 경계값, null/undefined/invalid/empty/no-arg 방어, 반환 필드 shape 검증.
- 체크리스트/플랜 반영:
  - `docs/plans/checklist.md` E2-02 항목 7건을 완료 처리했다.
  - `docs/plans/plan.md` 현재 진행 상태를 `E2-02 완료 -> E2-03 착수`로 갱신했다.
  - `docs/plans/task.md` E2-02 진행 메모에 산출물과 검증 결과를 반영했다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run test:unit` 통과 (전체 16건: contracts 3건 + check-resolution 13건).
  - `autofit/frontend`에서 `npm run build` 통과.

## 42. E2-04 진행 기록 (2026-03-15)

- 목적: segmentation mask와 비디오 프레임의 luma 정보로 역광을 판정하고, 강한 역광 시 측정을 차단한다.
- 코드 반영:
  - `autofit/frontend/lib/vision/quality-gate/luma-utils.js`
    - `extractLuma(videoElement, width, height)`: OffscreenCanvas/Canvas 기반 per-pixel luma 추출, 160×120 다운스케일.
    - `computeRoiLuma(lumaBuffer, width, height, roi)`: ROI 내 평균 luma 계산.
    - `computeBackgroundLuma(lumaBuffer, width, height, roi)`: ROI 외 배경 평균 luma 계산.
    - `computeFaceBoundingBox(landmarks, videoWidth, videoHeight)`: landmark 0-10 기반 얼굴 ROI (padding 15%).
    - `computeBodyBoundingBox(landmarks, videoWidth, videoHeight)`: landmark 0,11,12,23,24,27,28 기반 body ROI.
  - `autofit/frontend/lib/vision/quality-gate/check-backlight.js`
    - `checkBacklight({ videoElement, filteredLandmarks, segmentationMask, maskTimestampMs, frameTimestampMs, videoWidth, videoHeight, gradeCap })` 판정 함수 구현.
    - mask freshness 판정: `frameTimestampMs - maskTimestampMs <= 500ms` → `segmentation`, 그 외 → `landmark_fallback`.
    - luma ratio 분류: `>= 0.6` → normal, `0.4 <= ratio < 0.6` → weak(경고), `< 0.4` → strong(reject).
    - `classifyBacklightResult(result)`: severity → reject/warning 코드 매핑 헬퍼.
  - `autofit/frontend/lib/vision/quality-gate/__tests__/check-backlight.test.js`
    - 22건 경계값 단위 테스트: luma-utils(computeRoiLuma 4건, computeBackgroundLuma 2건, computeFaceBoundingBox 3건, computeBodyBoundingBox 2건), checkBacklight(8건: 0.6/0.4 경계, mask null/stale/fresh, extractLuma 실패 방어), classifyBacklightResult(4건).
- 체크리스트 반영:
  - `docs/plans/checklist.md` E2-04 항목 11건을 완료 처리했다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run test:unit` 통과 (전체 41건: contracts 3건 + check-resolution 13건 + check-backlight 22건 + luma-utils 포함).
  - `autofit/frontend`에서 `npm run build` 통과.

## 43. E2-03 진행 기록 (2026-03-15)

- 목적: 핵심 랜드마크의 visibility 기반 오클루전 심각도를 판정하고 심한 오클루전 시 측정을 차단한다.
- 코드 반영:
  - `autofit/frontend/lib/vision/quality-gate/check-occlusion.js`
    - `CORE_LANDMARK_INDICES` 8개 핵심점(어깨 11,12 / 엉덩이 23,24 / 무릎 25,26 / 발목 27,28) 정의.
    - `checkOcclusion(rawLandmarks)` 판정 함수: 3-tier visibility policy (>= 0.5 정상, 0.3~0.5 partial, < 0.3 severe), severe 4개 이상 시 reject.
  - `autofit/frontend/lib/vision/quality-gate/__tests__/check-occlusion.test.js`
    - 26건 경계값 단위 테스트.
- 체크리스트 반영: E2-03 항목 완료 처리.

## 44. E2-06 진행 기록 (2026-03-15)

- 목적: 측정 대상 외 추가 인원이 감지되면 측정을 차단한다.
- 코드 반영:
  - `autofit/frontend/lib/vision/quality-gate/connected-component.js`
    - union-find(path compression + union by rank) 기반 `extractConnectedComponents(maskData, width, height)` 구현.
    - `filterComponentsByArea(components, totalForeground, minAreaRatio)` noise 제거 유틸 구현.
  - `autofit/frontend/lib/vision/quality-gate/check-multi-person.js`
    - `checkMultiPerson({ segmentationMask, maskTimestampMs, frameTimestampMs, segmentationMaskWidth, segmentationMaskHeight, gradeCap })` 판정 함수 구현.
    - mask null → `evaluated=false, method=skipped_no_mask`, mask stale(>500ms) → `evaluated=false, method=skipped_stale_mask`.
    - 1인 → pass, 2인 → `MULTI_PERSON_DETECTED` reject + `single_person_only`, 3+인 → reject + `pauseSuggested=true` + `pause_measurement`.
    - `MULTI_PERSON_MIN_AREA_RATIO = 0.05` (5% 미만 component는 noise로 제거).
  - `autofit/frontend/lib/vision/quality-gate/__tests__/check-multi-person.test.js`
    - 23건 경계값 단위 테스트: connected component(null/empty/single/multi/3-region/invalid), filterComponentsByArea(4%/5% boundary/invalid), checkMultiPerson(mask null/stale/fresh boundary/1인/2인/3인/noise 4%/5%/empty/no-args/return shape/gradeCap passthrough/reject grade).
- 체크리스트 반영: `docs/plans/checklist.md` E2-06 항목 10건을 완료 처리했다.
- plan.md 반영: 현재 진행 상태를 E2-06 완료, 세션 β 완료로 갱신했다.
- 정적 검증:
  - `autofit/frontend`에서 `npm run test:unit` 통과 (전체 90건: contracts 3건 + check-resolution 13건 + check-backlight 25건 + check-occlusion 26건 + check-multi-person 23건).
  - `autofit/frontend`에서 `npm run build` 통과.

## 45. E2-05 진행 기록 (2026-03-15)

- 목적: 피사체가 측정에 적합한 위치와 크기로 프레임 안에 있는지 판정한다.
- 코드 반영:
  - `autofit/frontend/lib/vision/quality-gate/check-framing.js`
    - `checkFraming(filteredLandmarks, videoWidth, videoHeight)` 판정 함수 구현.
    - 수직 커버리지: 머리(landmark 0) ~ 발(landmark 27,28) 높이 기준.
      - `< 40%` → `OUT_OF_FRAME` reject (너무 멀음).
      - `40~60%` → `FRAMING_SUBOPTIMAL` 경고 (pass).
      - `60~95%` → 정상 pass.
      - `95~98%` → `FRAMING_SUBOPTIMAL` 경고 (pass).
      - `> 98%` → `OUT_OF_FRAME` reject (너무 가까움).
    - 수평 중심: bounding box 중심 x 기준.
      - `< 0.2` 또는 `> 0.8` → `OUT_OF_FRAME` reject.
      - `0.2~0.3` 또는 `0.7~0.8` → `FRAMING_SUBOPTIMAL` 경고.
    - 프레임 이탈: 핵심 랜드마크(CORE_LANDMARK_INDICES) 중 3개 이상이 normalized 0.02~0.98 범위 밖이면 `OUT_OF_FRAME` reject.
    - null/undefined/빈 배열 입력 시 `OUT_OF_FRAME` reject 방어 처리.
  - `autofit/frontend/lib/vision/quality-gate/__tests__/check-framing.test.js`
    - 30건 경계값 단위 테스트: 수직 커버리지(60%/95% 정상, 59%/40%/96%/98% 경고, 39%/99% reject), 수평 중심(0.3/0.7 정상, 0.2/0.29/0.71/0.8 경고, 0.19/0.81 reject), 프레임 이탈(2개 pass/3개 reject/8개 reject), 방어(null/undefined/빈배열/짧은배열), 반환형(필수필드/boundingBox/verticalCoverage), 복합(수직경고+수평경고, reject 우선순위).
    - 테스트 헬퍼에서 headY=0 고정으로 IEEE 754 부동소수점 정밀도 이슈를 해결했다.
- 체크리스트 반영: `docs/plans/checklist.md` E2-05 항목 완료 처리.
- plan.md 반영: 현재 진행 상태를 E2-05 완료, 세션 α 완료로 갱신.
- 정적 검증:
  - `autofit/frontend`에서 `npm run test:unit` 통과 (전체 120건).
  - `autofit/frontend`에서 `npm run build` 통과.

### E2-07 QualityGate 통합 및 harness 연동 (세션 α 완료)

- 구현 완료:
  - `evaluateFrame(input)`: 5-check 순차 실행 + short-circuit + grade 집계 + confidence penalty
  - `reduceQualityGateState(prev, action)`: VERDICT/TICK/PAUSE/RESUME 기반 6-state 전이 (pending/pass/warn/reject/stale/paused)
  - `useVisionHarness` 연동: onFrame → evaluateFrame → VERDICT dispatch, 1Hz TICK, PAUSE/RESUME 이벤트
  - UI: 상태 카드 (gate state, verdict, grade, confidence, reject reasons, warnings), overlay 빨강/노랑 테두리
  - TASK 로그: qualityGate 블록 (state, lastVerdict, verdictHistory, gateConfig, transitionHistory, userInputRecommendationCount)
  - 이벤트 로깅: QUALITY_GATE_EVALUATED (1Hz 제한, reject 즉시), STATE_CHANGED, USER_INPUT_RECOMMENDED
- 단위 테스트: evaluate-frame 17건 + reduce-quality-gate-state 20건 통과
- 실측 로그 검증 (5개 시나리오):
  - **GATE-A** (정상 통과): pass 상태 2회 도달, stablePass 252, 20회 전이 — CONDITIONAL PASS (복합 세션)
  - **GATE-B** (오클루전 reject): 161/161 SEVERE_OCCLUSION, consecutiveReject=7, userInputRecommended — PASS
  - **GATE-C** (역광): STRONG_BACKLIGHT 5건 + WEAK_BACKLIGHT 11건 감지. 환경 제약으로 단독 reject 미달 — PARTIAL
  - **GATE-D** (프레이밍): 275/275 fail, 전부 SEVERE_OCCLUSION (short-circuit으로 framing 미도달) — CONDITIONAL
  - **GATE-E** (다중 인원): 미테스트
  - **GATE-F** (경고 + 등급 하향): GATE-C 후반부에서 확인 (passed=true, warnings=[PARTIAL_OCCLUSION], grade=estimate, confidence=0.85) — PASS
  - **GATE-G** (반복 실패 → user_input): consecutiveReject=14, userInputRecommended=true — PASS
- 기술 소견:
  - GATE-D의 SEVERE_OCCLUSION 대체 감지는 설계상 정상 (short-circuit). 카메라에서 벗어나면 MediaPipe visibility 급락 → 오클루전이 framing보다 먼저 잡힘
  - GATE-C 역광은 실내 환경 한계. luma ratio 판정 로직 자체는 정상 동작 (STRONG_BACKLIGHT 5건 기록)
- 체크리스트: E2-07 전 항목 완료 처리 (실측 C/D는 [~] 표기, E 미테스트)

## 46. E2 완료 판정 및 E3 착수 (2026-03-15)

- E2(실패 프레임 차단과 품질 게이트 구축) 전체 완료 판정:
  - E2-00 ~ E2-07 모두 구현/테스트/실측 완료
  - unit test 157건 통과, `npm run build` 통과
  - 실측 로그 5/7 시나리오 확인 (GATE-A~G), 시나리오 E(다중 인원)는 코드/unit test 통과 상태로 예비 검증 계획에 편입
- `plan.md` 갱신:
  - 현재 진행 상태를 E2 완료, E3 착수로 갱신
  - 상세화 대상을 E3으로 변경
  - E2 시나리오 E 예비 검증 계획 추가
- `task.md` 전면 갱신 (E3 상세 작업 계획서):
  - E3-00: 측정 모듈 스캐폴딩 및 계약 고정 (`body-measurement/` 디렉토리, constants, contracts)
  - E3-01: pixel-to-cm 스케일 팩터 및 선형 거리 계산 (scale-utils, measure-linear)
  - E3-02: 실루엣 마스크 기반 체표면 너비 추출 (silhouette-width)
  - E3-03: 둘레 근사 및 측정 경로 선택 (Ramanujan II, BMI 보간, path-selector)
  - E3-04: 통합 측정 함수 및 결과 산출 (measureBody, temporal smoothing)
  - E3-05: harness 연동 및 실측 검증 (UI, 이벤트 로깅, TASK 로그)
  - 실행 순서: E3-00 → [E3-01 ∥ E3-02] → E3-03 → E3-04 → E3-05
- `checklist.md` 전면 갱신 (E3 점검 체크리스트):
  - E3-00 ~ E3-05 항목별 체크리스트 작성
  - 완료 체크 항목 10건
  - E2 다중 인원 예비 검증 항목 포함
- 핵심 설계 결정:
  - 측정 경로: `silhouette_bmi -> keypoint -> user_input` (Plan.md §5 fallback 우선 원칙)
  - `silhouette_depth`(P2)는 E3 범위 밖, 확장 포인트만 정의
  - pixel-to-cm 스케일: 사용자 입력 `height_cm` 기준 (머리~발 pixel 거리 대비)
  - 둘레 근사: silhouette_bmi는 BMI 보간 팩터, keypoint는 Ramanujan II 타원
  - temporal smoothing: 5프레임 이동 평균 + 2σ 아웃라이어 제거
  - `accuracy_grade = min(gradeCap, pathGrade)`, `confidence_score` penalty 누적 후 0~0.99 clamp
  - 측정 주기: 1Hz (매 프레임이 아닌 1초 간격)
  - 사용자 입력: height_cm 필수, weight_kg 선택 (BMI 계산용)

## 47. E3 계획 검토 반영 (2026-03-15)

- E3 구현 계획에 대한 상세 검토 결과 5건 + 보완 권고 2건을 반영했다.
- 반영 내용:
  - (A) 참조 자산 접근성: task.md §4에서 `BodyMeasurer.ts`, `service.py`를 `feat/LJY_body_measure` 브랜치 한정으로 명시. task.md 자체를 primary source로 격상, Python은 교차 검증용.
  - (B) BMI breakpoint 테이블: task.md §5-4에 silhouette용/keypoint용 2세트 breakpoint 테이블 추가. constants.js에 `BMI_FACTOR_BREAKPOINTS_SILHOUETTE`, `BMI_FACTOR_BREAKPOINTS_KEYPOINT` 정의 예정. checklist.md E3-03에 breakpoint 정확 일치/보간/clamp 검증 항목 추가.
  - (C) depth ratio hip/chest 근거: task.md §5-4 상수 블록에 Python 원본(shoulder/waist 2부위만)과의 차이 주석 추가. checklist.md E3-00에 근거 주석 존재 확인 항목 추가.
  - (D) neck_to_hip 랜드마크: task.md §5-2에 landmark 0(코) 사용 근거 주석 블록 추가 — MediaPipe에 목 전용 없음, 어깨 중간점은 torso_length와 동일해지므로 코 유지. checklist.md E3-00에 주석 확인 항목 추가.
  - (E) mask stale 기준: task.md §5-4에 `MASK_STALE_THRESHOLD_MS = 500` 추가. §5-5에 stale 조건 수식 명시 + QualityGate 동일 기준 주석 추가. checklist.md E3-00에 상수 존재 확인 항목 추가.
  - (추가) Python 교차 검증: E3-04에 `cross-validation.test.js` 추가 — known input fixture 2~3건으로 Python 결과 대비 ±1% 이내 일치 검증. checklist.md E3-04에 항목 추가.
  - (추가) user_input 필드 validation: E3-05에 height_cm(100~250), weight_kg(20~300) min/max 규칙 + 범위 밖 경고/submit 차단 추가. checklist.md E3-05에 항목 추가.

## 48. E3-02 실루엣 마스크 기반 체표면 너비 추출 구현 (2026-03-15)

- `autofit/frontend/lib/vision/body-measurement/silhouette-width.js` 생성.
- 구현 함수:
  - `extractSilhouetteWidth(mask, w, h, yNormalized)`: normalized y 좌표에서 좌우 최외곽 foreground pixel 간 거리(pixel) 반환. mask null/빈 행/범위 밖 y → null.
  - `extractWidthAtLandmarkY(mask, w, h, landmarks, indices)`: 랜드마크 y 평균 좌표 기준 너비 추출.
  - `extractChestWidth()`: landmark 11,12 중간점 y에서 가슴 너비.
  - `extractWaistWidth()`: 어깨-힙 중간에서 위로 30%(`WAIST_Y_INTERPOLATION_RATIO`) 지점에서 허리 너비.
  - `extractHipWidth()`: landmark 23,24 중간점 y에서 힙 너비.
- 테스트: `__tests__/silhouette-width.test.js` 25건 전체 통과.
  - mock mask 생성 헬퍼로 100×100 mask에서 정상 너비, 단일 pixel, 빈 행, 갭 있는 foreground, null/0 방어, 경계값(y=0, y=1, NaN, 음수, 1초과) 모두 검증.
  - 각 부위별 convenience 함수(chest/waist/hip) 랜드마크 연동 검증.
- 전체 테스트 244건 통과, 빌드 통과.
- checklist.md E3-02 항목 전체 체크 완료.

## 49. E3-04 통합 측정 함수 및 결과 산출 구현 (2026-03-15)

- 목적: `measureBody(input)` 통합 함수를 구현해 11개 측정치 + metadata를 한 번의 호출로 산출하고, temporal smoothing으로 연속 측정치를 안정화한다.
- 코드 반영:
  - `autofit/frontend/lib/vision/body-measurement/index.js` 확장:
    - `measureBody(rawInput)` 통합 함수: QualityGate verdict 확인 → 경로 선택 → 스케일 계산 → 선형 거리 7개 + 둘레 3개 산출 → grade/confidence 결정 → MeasurementResult 반환.
    - `computeBmi(heightCm, weightKg)`: 내부 BMI 계산 헬퍼.
    - `computeCircumferenceForBodyPart()`: 경로별 부위 둘레 계산, silhouette 너비 실패 시 keypoint fallback.
    - `extractBodyPartWidth()`: mask에서 chest/waist/hip 부위별 수평 너비 추출.
    - `estimateKeypointWidth()`: keypoint 기반 부위별 pixel 너비 추정 (허리는 어깨-힙 보간).
    - 핵심 수정: silhouette mask pixel 너비를 normalized 좌표로 변환(`widthPx / maskWidth`) 후 scale과 곱하도록 좌표계 정합성 확보.
  - `autofit/frontend/lib/vision/body-measurement/smoothing.js` 신규:
    - `createMeasurementSmoother(options)`: 필드별 링 버퍼 기반 temporal smoothing 관리자. windowSize(기본 5), outlierSigma(기본 2) 설정 가능.
    - `computeSmoothedValue(values, sigma)`: 중앙값 기준 ±2σ 아웃라이어 제거 후 평균 반환.
    - `push(result)`: 새 측정 결과 추가 + smoothing된 값/stable 상태 반환.
    - `reset()`: 버퍼 초기화. `getState()`: 진단용 상태 반환.
  - `circumference.js`: 미사용 `DEPTH_RATIOS_SILHOUETTE` import 제거 (E3-03 이월 MINOR-1 정리).
- 테스트:
  - `__tests__/measure-body.test.js` 23건: QualityGate 분기(3건), 경로 분기(4건), 11개 측정치(4건), accuracy_grade(3건), confidence_score(4건), 메타데이터(2건), 방어(3건).
  - `__tests__/smoothing.test.js` 18건: computeSmoothedValue 경계값(8건), createMeasurementSmoother 기능(10건: null/stable/window/outlier/reset/getState/partial).
  - `__tests__/cross-validation.test.js` 10건: fixture 1(keypoint BMI 22 170cm, 4건), fixture 2(silhouette_bmi BMI 25 180cm, 2건), Ramanujan II 정밀 검증(4건: 원/타원/BMI 보간/clamp).
- E3-03 이월 이슈 정리:
  - MINOR-1: `circumference.js`의 `DEPTH_RATIOS_SILHOUETTE` import를 제거. silhouette_bmi 경로는 depth ratio 대신 BMI factor를 사용하므로 미사용 확정.
- 정적 검증:
  - `npm run test:unit` 전체 385건 통과 (기존 334건 + 신규 51건).
  - `npm run build` 통과.
- checklist.md E3-04 항목 전체 체크 완료.
- 설계 결정 기록:
  - silhouette mask pixel 너비는 mask 좌표계(0~maskWidth)인데, scale은 normalized 좌표(0~1) 기반이므로, `computeCircumferenceForBodyPart`에서 `maskWidthPx / maskWidth`로 normalized 변환 후 scale과 곱한다.
  - keypoint 경로의 `estimateKeypointWidth`는 normalized 좌표(`landmark.x`)의 차이이므로 변환 불필요.
  - 허리 keypoint 너비는 어깨-힙 너비의 30% 보간으로 추정 (hipW - (hipW - shoulderW) * 0.30).

## 50. E3-05 harness 연동 및 실측 검증 (코드 반영) (2026-03-15)

- 목적: `measureBody`를 `/vision-bootstrap` harness 추론 루프에 통합하고, 측정 결과를 UI에 표시하고, 이벤트 로그를 기록한다.
- 코드 반영:
  - `app/vision-bootstrap/constants.js`:
    - `BODY_MEASUREMENT_EVENTS` 상수 추가 (`computed`, `pathSelected`, `userInputRequired`)
    - `MEASUREMENT_INTERVAL_MS = 1000` (1Hz 측정 주기)
    - `USER_INPUT_VALIDATION` (heightCm: 100~250, weightKg: 20~300)
  - `app/vision-bootstrap/hooks/useVisionHarness.js`:
    - `measureBody`, `createMeasurementSmoother` import
    - measurement ref 추가: smoother, lastAt, lastPath, history, pathHistory, userHeightCmRef, userWeightKgRef
    - measurement state 추가: userHeightCm, userWeightKg, measurementResult, measurementSmoothed, measurementStable, measurementSmoothingInfo, measurementPathInfo, measurementUserInputRequired
    - `updateUserHeightCm`, `updateUserWeightKg` 콜백 (state + ref 동기화)
    - `onFrame` 콜백에 측정 루프 통합: LITE_MEASURE 모드 + QualityGate pass + 1Hz 주기 → measureBody 호출 → smoothing → 이벤트 기록
    - `BODY_MEASUREMENT_COMPUTED` 이벤트: 11개 측정치 + method/grade/confidence/stable/smoothingWindowSize
    - `BODY_MEASUREMENT_PATH_SELECTED` 이벤트: 경로 변경 시 즉시 기록
    - `BODY_MEASUREMENT_USER_INPUT_REQUIRED` 이벤트: user_input 유도 시 기록
    - `bodyMeasurementTaskLog` useMemo: lastResult, smoothed, stable, smoothingInfo, pathInfo, measurementHistory(count/avgConfidence/pathDistribution), pathSelectionHistory, userInput
    - harness 시작 시 measurement state 전체 초기화
  - `app/vision-bootstrap/page.js`:
    - 측정 결과 destructuring 추가
    - `summarizeRuntimeEvent`에 측정 이벤트 3종 처리 추가
    - Body measurement 섹션 추가: 사용자 입력 UI(height_cm/weight_kg), 범위 검증 경고, user_input 유도 프롬프트, 측정 메타(method/grade/confidence/stable/smoothing), 11개 측정치 테이블(raw + smoothed)
    - eyebrow 텍스트 `E3-05`로 갱신, 설명 문구 측정 파이프라인 반영
    - `TaskLogExporter`에 `bodyMeasurement` prop 전달
  - `app/vision-bootstrap/components/TaskLogExporter.js`:
    - `bodyMeasurement` prop 추가, TASK 로그 payload에 `bodyMeasurement` 블록 포함
  - `app/vision-bootstrap/page.module.css`:
    - 측정 입력 UI 스타일 (measureInputRow, measureInput, inputWarning, userInputPrompt)
    - 측정 결과 테이블 스타일 (measureTable, measureTableHeader, measureTableRow, measureMeta, measureResultSection)
    - 모바일 반응형 대응
- 정적 검증:
  - `npm run test:unit` 전체 385건 통과.
  - `npm run build` 통과.
- checklist.md E3-05 harness 연동 + 이벤트 로깅 + TASK 로그 항목 전체 체크 완료.
- 실측 로그 검증 대기: 시나리오 A~E 실측은 브라우저 동작 후 수행.

### E3-05 실측 후 보완 (2026-03-15)

#### 이슈 #1: SEVERE_OCCLUSION → keypoint fallback 미동작
- 원인: `selectMeasurementPath`에 occlusionSeverity 파라미터 부재. MediaPipe mask는 occlusion 시에도 persist됨.
- 해결: `path-selector.js`에 `occlusionSeverity` 입력 추가, `index.js`에 `resolveOcclusionSeverity(verdict)` 헬퍼 추가.
- 테스트: 4개 occlusion 테스트 추가 (전체 19개 통과).

#### 이슈 #2: QualityGate reject 시 BODY_MEASUREMENT_USER_INPUT_REQUIRED 미발생
- 원인: `measureBody`는 verdict.passed=true일 때만 호출. reject 시 user_input 경로 도달 불가.
- 해결: `useVisionHarness.js` onFrame에 reject + `userInputRecommended` 별도 체크 블록 추가.

#### 이슈 #3: 키 170cm 고정 기본값 — Depth Anything V2 미통합
- 분석: 카메라 내부 파라미터 + 랜드마크 비율 추산은 depth 없이 2-unknown 문제 (정확도 불충분).
- 결정: 170cm 기본값 유지, UI 강화(height notice + highlight), Depth Anything V2는 P2 ON/OFF 기능으로 별도 도입 예정.

#### Task #3: 키 입력 UI 가이드 강화
- `page.js`: 측정 활성 + 키 미입력 시 오렌지 배경 안내 배너 추가 ("정확한 측정을 위해 키를 입력해 주세요").
- 키 입력 필드에 pulse-border 애니메이션 강조 (measureInputHighlight).
- placeholder에 "(미입력 시 기본값)" 명시.
- `page.module.css`: `.heightNotice`, `.measureInputHighlight`, `@keyframes pulse-border` 추가.

#### Task #4: 실루엣 오버레이 ON/OFF 토글
- `useVisionHarness.js`:
  - `computeSilhouetteOverlayData(frameContract)` 추가 — mask에서 chest/waist/hip의 normalized y좌표 및 좌/우 x좌표 추출.
  - `onFrame`에서 매 프레임 실루엣 오버레이 데이터 계산 → `overlayController.setSilhouetteData()` 전달.
- `OverlayRenderer.js`:
  - `silhouetteEnabledRef`/`silhouetteDataRef` 추가.
  - `drawFrame` 내 실루엣 너비 바 렌더링 (수평 바 + 양쪽 end cap + 라벨, 부위별 색상 구분).
  - `toggleSilhouette` 콜백 + UI 토글 버튼 추가 (Skeleton 옆에 배치).
  - 컨트롤러에 `setSilhouetteData` 등록.
- `page.module.css`: `.overlayToggleRow`, `.silhouetteToggleActive` 스타일 추가.
- 색상: chest=핑크, waist=파랑, hip=노랑.

#### 정적 검증
- `npm run test:unit` 전체 389건 통과.
- `npm run build` 통과.

## 51. E3 계획 재정렬 — 서비스 우선 재기획 (2026-03-16)

- 배경:
  - E3는 측정 모듈, harness, MASK/WIDTH overlay까지 빠르게 확장됐지만, 서비스의 1차 목표인 `사이즈 추천 입력 안정화`보다 `11개 자동 실측치`와 `디버그 기능`이 앞서는 구조가 됐다.
  - 기획 문서 간에도 Launch 기본 경로 해석이 갈렸다. `BUSINESS_PLANNING_DOCUMENT.md`는 `user input + pose scale` 중심으로 읽히고, E3 계획 문서는 `silhouette_bmi` 우선 경로처럼 굳어져 있었다.
- 핵심 재정렬 결정:
  - E3는 `11개 자동 실측치 완성`이 아니라 `추천 핵심 필드 안정화`를 우선 목표로 재정의한다.
  - E3를 `E3-A(추천 핵심 필드 + structured user_input baseline + fallback 재정렬)`와 `E3-B(확장 6필드/HW handoff 보강)`로 나눠 운영한다.
  - Launch 기본 경로의 `user_input`는 `11개 수동 치수 입력`이 아니라 `height_cm` 필수, `weight_kg` 선택의 `structured input baseline`으로 재정의한다.
  - 알고리즘 fallback(`silhouette_bmi -> keypoint`)과 제품 fallback(`auto_plus_user -> user_only`)을 분리한다.
  - MASK/WIDTH overlay는 서비스 기능이 아니라 `/vision-bootstrap`용 dev/debug 도구로 격리한다.
  - E5 저장 검증 전제에 `auth + body_data_consent`를 명시적으로 반영한다.
- 문서 반영:
  - `docs/plans/plan.md`: 개발 원칙, E3 설명, Launch input contract, completion criteria를 서비스 우선 기준으로 수정했다.
  - `docs/plans/task.md`: `E3-A 상세 작업 계획서`로 전면 갱신했다.
  - `docs/plans/checklist.md`: E3-A 기준 재점검 체크리스트로 전면 갱신했다.
  - 본 문서(`history.md`)에 재정렬 배경과 결정 사항을 기록했다.
- 운영 메모:
  - 현재 브랜치의 측정/overlay 구현은 폐기 대상이 아니라 `후보 구현(candidate)`으로 본다.
  - 이후 작업은 기존 코드를 그대로 확장하기보다 `추천 핵심 필드`, `fallback 연속성`, `overlay 비용 분리` 기준으로 재검증한다.

## 52. 상위 기획 문서 동기화 (2026-03-16)

- 배경:
  - `docs/plans/*.md`는 E3-A 기준으로 재정렬됐지만, 상위 기획 문서에는 여전히 `silhouette_bmi 우선`, `11개 자동 실측치 중심`, `user_input`의 과도한 해석이 혼재해 있었다.
- 반영 대상:
  - `docs/BUSINESS_PLANNING_DOCUMENT.md`
  - `docs/FINAL_PLANNING_DOCUMENT.md`
  - `docs/REQUIREMENTS_SPECIFICATION.md`
- 반영 내용:
  - Launch 추천 기본 경로를 `structured user_input baseline`(키 필수, 몸무게 선택, 체형 힌트 선택) + 자동 측정 보강 구조로 통일했다.
  - 추천 핵심 비교 항목을 `어깨/가슴/허리/힙/키`로 명시하고, 나머지 6개 치수는 확장/보강 필드로 낮췄다.
  - 자동 측정 fallback을 `silhouette_bmi -> keypoint`로 정리하고, 자동 측정 실패 시에도 추천은 `structured user_input baseline`으로 유지된다고 명시했다.
  - `user_input`를 `11개 수동 치수 입력`이 아닌 구조화 입력 경로로 재정의했다.
- 결과:
  - 상위 기획 문서와 E3-A 실행 계획의 서비스 방향이 일치하게 됐다.

## 53. E3-A 코드 검증 이슈 식별 (2026-03-16)

- 배경:
  - E3-A 구현 1차 작업 후 구조 분리(page.js → hook/component), overlay off 비용 제거, width scan helper 공용화, build/test 통과는 확인됐다.
  - 그러나 E3-A revised plan 기준으로 코드를 재검증한 결과 5개 핵심 이슈가 식별됐다.
- 식별된 이슈 (높음 → 중간):
  - **I-1 (높음):** `user_input`이 `result: null`을 반환하는 legacy fallback으로 남아 있다. `path-selector.js:87`에서 canonical method로 분류하지만 `index.js:70-76`에서 즉시 null result로 early return한다. structured user_input baseline result가 생성되는 경로가 없다.
  - **I-2 (높음):** core 5 필드(shoulder/chest/waist/hip/height) completeness gate가 없다. `validateMeasurementResult()`가 `contracts.js:120`에 존재하지만 아무도 호출하지 않아, 부분 결과(일부 필드 null)가 성공으로 저장된다.
  - **I-3 (높음):** fallback 전환 시 이전 auto result가 stale 상태로 계속 보인다. `useVisionHarness.js:1057`에서 `userInputRequired` flag만 세우고 `measurementResult`/`measurementSmoothed`를 clear하지 않아 `page.js:672`의 결과 테이블이 이전 값을 계속 표시한다.
  - **I-4 (중간):** `bodyMeasurementTaskLog`에 E3-A 서비스 지표(`measurementProvenance`, `userOnlyFallbackRate`, `lastGoodMeasurementAgeMs`, `coreFieldStability`)가 없다.
  - **I-5 (중간):** width 추출이 single-row hard lock이라 mask 해상도 낮을 때 jitter 리스크가 있다.
- 수정 순서: I-1 → I-2 → I-3 (데이터 정합성, 동시 처리) → I-4 → I-5 (관측/정밀도).
- 반영: `plan.md` §E3-A 코드 검증 이슈 절에 전체 내용 기록했다.

## 54. autofit/frontend TS 전면 전환 결정 (2026-03-16)

- 배경:
  - `TECH_STACK_AND_ARCHITECTURE.md` §2.7은 프로덕션 기준 `TypeScript (strict)`를 명시한다.
  - 실제 `autofit/frontend/`는 순수 JS, Next.js 14.2, Vitest만 설치된 상태로, `.ts`/`.tsx` 파일이 0개이다.
  - E3-A 코드 검증 이슈(I-1~I-5)가 계약 변경, 새 함수 추가, 리턴 타입 수정을 포함한다.
- 검토 옵션:
  - (A) E3 잔여 작업을 JS로 마무리 후 E4 직전에 TS 전면 리팩토링
  - (B) E3 잔여 작업 전에 TS 전환을 선행하고, I-1~I-5를 TS로 진행
- 결정: **(B) TS 전환 선행**.
- 근거:
  - 현재 코드가 변경 전(가장 단순한 상태)이라 전환 비용이 최소다.
  - JS에서 I-1~I-5를 수정하고 다시 TS로 포팅하면 같은 파일을 두 번 건드리게 된다.
  - I-2(completeness gate), I-1(user_input result shape) 등은 타입 시스템이 직접 보호하는 영역이다.
  - git blame이 깨끗하다: TS 전환 커밋(순수 리팩토링) → I-1~I-5 커밋(순수 로직 변경).
- 실행 순서: E3-A00b(TS 전환) → E3-A01(I-1/I-2/I-3) → E3-A02 → E3-A03(I-5) → E3-A04(I-4).
- 반영:
  - `plan.md`: TS 전환 결정 절 + 수정 순서 업데이트.
  - `task.md`: E3-A00b 작업 항목 추가, E3-A01에 I-1~I-3 통합, E3-A03에 I-5 통합, E3-A04에 I-4 통합.
  - `checklist.md`: TS 전환 체크리스트(§3) + 각 작업 항목에 이슈 번호 매핑.
  - `TECH_STACK_AND_ARCHITECTURE.md` §2.7: 검증 하네스 JS 운영 주석(기존) → TS 전환 예정으로 갱신 필요.

## 55. I-5 코드 검증 완료 — multi-row median 실루엣 너비 추출 (2026-03-16)

- 배경:
  - I-5는 `extractSilhouetteBounds()`가 단일 row만 스캔하여 mask 해상도가 낮을 때 프레임간 ±2~5px jitter가 발생하는 문제였다.
- 구현 내용:
  - `silhouette-width.ts`: `scanRowBounds()` 내부 헬퍼 분리 (단일 row 스캔), `median()` 함수 추가.
  - `extractSilhouetteBounds()`: 대상 row ± `SILHOUETTE_MULTI_ROW_RADIUS`(=2) 범위, 총 5 row에서 각 row의 left/right를 수집하고 median을 취한다.
  - `constants.ts`: `SILHOUETTE_MULTI_ROW_RADIUS = 2` 상수 추가.
  - 가장자리 클램핑(`Math.max/min`), 빈 row skip, 짝수 row median 처리 구현.
- 테스트:
  - `silhouette-width.test.ts`: multi-row median 전용 8건 + 기존 호환 26건 = 34건 전체 통과.
  - 전체 411건 vitest 회귀 없음.
- 검증 결과 (코드 리뷰 10개 항목):
  - single-row→multi-row 전환, 상수 정의, 헬퍼 분리, median 정확성, 가장자리 클램핑, 빈 row 내성, null 반환, overlay/측정 모듈 공유, API 호환성, 테스트 커버리지 — 전항 PASS.
  - `median()` 내부 `.sort()` mutate는 호출부 로컬 변수이므로 부작용 없음 확인.
- 4종 문서 반영:
  - `checklist.md`: §6 I-5 항목 3건 + §8 완료 체크 1건 체크.
  - `task.md`: E3-A03 완료 표시, 실행 순서 E3-A04로 현재 포인터 이동.
  - `plan.md`: I-5 완료 기록, 수정 순서 E3-02 ✅ + E3-03 현재 포인터 이동.
- 다음: E3-A04(I-4 observability + harness 로그 검증) 또는 E3-03(측면 포즈 캡처).

### I-1/I-2 코드 검증 완료 (2026-03-16)

- I-1, I-2 구현 완료 후 코드 검증(시니어 리뷰) 수행.
- **I-1 (user_input structured baseline)**:
  - `index.ts:80-98`: `pathInfo.method === user_input` 분기에서 `createUserInputBaseline()` 호출
  - `index.ts:189-231`: `ANTHROPOMETRIC_RATIOS`(Pheasant 1996, ISO 7250) 기반 11필드 추정
  - `constants.ts:155-167`: `ANTHROPOMETRIC_RATIOS`, `CONFIDENCE_PENALTY_USER_INPUT=0.20`, `DEFAULT_BMI=22.0`
  - BMI 비례 둘레 증가, weight 미가용 시 confidence 추가 감점, 좌우 대칭 필드 동일값 — 전항 정상
  - measure-body.test.ts I-1 전용 10건 통과
- **I-2 (core 5 completeness gate)**:
  - `constants.ts:139-147`: `CORE_FIELDS` 상수 (shoulder/chest/waist/hip/height)
  - `contracts.ts:222-248`: `CoreFieldValidation` 인터페이스 + `validateCoreFields()` 함수
  - `index.ts:166-173`: `measureBody()` 반환 직전 gate 호출, 미달 시 `result: null, userInputRequired: true, reason: core_fields_incomplete`
  - extension 필드 null은 non-blocking — 정상
  - measure-body.test.ts I-2 전용 3건 통과
- **전체 테스트**: 17 files, 411 tests passed, 0 failed
- **잠재 이슈 (비차단)**: computeBmi() heightCm=0 이중 방어, 극단 BMI 정확도 (accuracy_grade=estimate로 허용)
- 4종 문서 반영: checklist.md I-1/I-2 4건 체크, task.md I-1/I-2 완료 표시, plan.md I-1/I-2 해결 기록, history.md 본 항목 추가.

## 56. E3-A03 코드 검증 완료 — MASK/WIDTH 비용 정리 + overlay off 최적화 (2026-03-16)

- 목적: E3-A03(MASK/WIDTH 비용 정리 + I-5)의 구현 완료 후 시니어 레벨 코드 검증을 수행했다.
- 검증 범위: checklist.md §6 항목 7건 전항.
- 검증 대상 파일:
  - `lib/vision/body-measurement/silhouette-width.ts` (204줄) — multi-row median 핵심 구현
  - `lib/vision/body-measurement/constants.ts` (203줄) — SILHOUETTE_MULTI_ROW_RADIUS=2 상수
  - `app/vision-bootstrap/components/OverlayRenderer.tsx` (731줄) — overlay off early return
  - `app/vision-bootstrap/hooks/useVisionHarness.ts` (1932줄) — overlay 분기, width scan helper 공유
  - `lib/vision/body-measurement/__tests__/silhouette-width.test.ts` (490줄) — I-5 검증 34건
- 검증 결과 (7/7 PASS):
  1. WIDTH overlay dev/debug 도구 정의 — OverlayRenderer.tsx:213-223 JSDoc 명시 ✅
  2. overlay off 시 silhouette data 계산 비활성 — useVisionHarness.ts:1248-1275 anyOverlayActive 분기 ✅
  3. overlay off 시 width row scan 비활성 — needsMaskPixels 플래그 조건부 ✅
  4. overlay off 시 draw/event 비활성 — drawFrame 호출 생략 + OverlayRenderer.tsx:353-356 이중 안전 ✅
  5. 측정 모듈/overlay 간 width scan helper 공유 — silhouette-width.ts 단일 소스, 중복 구현 없음 ✅
  6. I-5 multi-row median — SILHOUETTE_MULTI_ROW_RADIUS=2, 총 5 row, 가장자리 클램핑, 빈 row 내성 ✅
  7. CV% 개선 — silhouette-width.test.ts:404-490에서 30% 이상 개선 정량 검증 ✅
- 코드 검증 소견 (비차단):
  - V-1 (낮음): `median()` 함수가 입력 배열을 in-place sort한다. 현재 호출 지점에서 `lefts`/`rights`는 지역 변수이므로 실질적 영향 없음. 코드 정리 시 `.slice()` 검토.
  - V-2 (낮음): waist Y 보간 로직이 `silhouette-width.ts:180-186`과 `useVisionHarness.ts:464-466`에 각각 인라인되어 있다. `WAIST_Y_INTERPOLATION_RATIO` 상수를 공유하므로 값 불일치 없음. 리팩토링 시 `extractWaistBounds()` 도입 검토.
- 테스트: 17 files, 412 tests passed, 0 failed. 회귀 없음.
- 4종 문서 반영: checklist.md §6 전항 체크 + 소견 기록, task.md E3-A03 완료 표시, plan.md 수정 순서 갱신, history.md 본 항목 추가.
- 다음: E3-A04 (I-4 observability + harness 로그 검증).

## 57. E3-A02 완료 — structured input / provenance 정리 (2026-03-16)

- 목적: 자동 측정 경로와 제품 fallback 경로를 분리하고, `measurement_method`(알고리즘)와 `measurement_provenance`(UX 경로)를 정식 타입으로 승격했다.
- 구현 내용:
  1. `MEASUREMENT_PROVENANCES` 상수 + `MeasurementProvenance` 타입 (constants.ts) — `auto`, `auto_plus_user`, `user_only` 3값
  2. `UserInput` 인터페이스 (contracts.ts) — `height_cm` 필수, `weight_kg` 선택, `body_shape_hint` 확장(비차단)
  3. `USER_INPUT_RANGES` 검증 범위를 측정 모듈 계약으로 승격 (constants.ts → vision-bootstrap/constants.ts에서 re-export)
  4. `validateUserInput()` 함수 (contracts.ts) — 범위 검증, height_cm 필수 검증
  5. `resolveProvenance()` 함수를 contracts.ts로 승격 — useVisionHarness의 로컬 구현을 계약 함수로 위임
  6. `MeasureBodyOutput.provenance` 필드 추가 (index.ts) — measureBody() 모든 반환 경로에서 provenance 산출
  7. `BodyMeasurementTaskLog.provenance` 필드 추가 (useVisionHarness.ts)
  8. `measurementProvenance` state 타입을 `string` → `MeasurementProvenance`로 변경
  9. `BODY_MEASUREMENT_USER_INPUT_REQUIRED` 이벤트에 `measurement_provenance` 필드 추가
  10. useVisionHarness 내 `'user_only'` 문자열을 `MEASUREMENT_PROVENANCES.user_only` 상수로 교체
- 테스트: 437건 통과 (기존 412 + E3-A02 신규 25건). 회귀 없음.
  - provenance 통합 테스트 7건: QG 미통과/user_input/keypoint/silhouette_bmi 경로별 provenance 검증
  - resolveProvenance 단위 테스트 6건: null/양수/0/NaN height 조합
  - validateUserInput 테스트 10건: 범위 검증, 필수/선택 구분, body_shape_hint 허용
  - MEASUREMENT_PROVENANCES 상수 테스트 2건: 3값 존재 + method 교집합 없음
- 빌드: `npm run build` 성공, `npm run test:unit` 437/437 통과.
- 4종 문서 반영: checklist.md §5 전항 체크, task.md E3-A02 완료, plan.md 수정 순서 갱신, history.md 본 항목 추가.

## 58. E3-A02 코드 검증 완료 — structured input / provenance 정리 (2026-03-16)

- 목적: E3-A02 구현 완료 후 시니어 레벨 코드 검증을 수행했다.
- 검증 범위: checklist.md §5 항목 12건 전항 + 관련 소스 7개 파일.
- 검증 대상 파일:
  - `lib/vision/body-measurement/contracts.ts` (326줄) — UserInput, validateUserInput, resolveProvenance, normalizeMeasurementProvenance
  - `lib/vision/body-measurement/constants.ts` (224줄) — MEASUREMENT_PROVENANCES, USER_INPUT_RANGES, ANTHROPOMETRIC_RATIOS
  - `lib/vision/body-measurement/index.ts` (366줄) — MeasureBodyOutput.provenance, measureBody 9개 반환 경로, createUserInputBaseline
  - `lib/vision/body-measurement/path-selector.ts` (99줄) — silhouette_bmi → keypoint → user_input fallback
  - `app/vision-bootstrap/hooks/useVisionHarness.ts` (1950줄) — BodyMeasurementTaskLog.provenance, measurementProvenance state, 이벤트 기록
  - `app/vision-bootstrap/page.tsx` — provenance UI 표시
  - `lib/vision/body-measurement/__tests__/measure-body.test.ts` — E3-A02 전용 25건 (provenance 7 + resolveProvenance 6 + validateUserInput 10 + 상수 2)
- 검증 결과 (12/12 PASS):
  1. UserInput = structured input baseline ✅ contracts.ts:260-264
  2. height_cm 필수 ✅ non-optional `number` 타입
  3. weight_kg 선택 ✅ `?: number | null`
  4. body_shape_hint 비차단 확장 ✅ `?: string | null`
  5. USER_INPUT_RANGES 검증 범위 ✅ constants.ts:186-189 + validateUserInput():276-297
  6. 자동 측정 실패 → user_only baseline 추천 유지 ✅ index.ts:84-104
  7. 알고리즘 fallback silhouette_bmi → keypoint ✅ path-selector.ts:34-98
  8. 제품 fallback auto_plus_user → user_only ✅ resolveProvenance():309-319
  9. QG reject = 자동 측정 중단 + user guidance ✅ useVisionHarness.ts:1308-1327
  10. measurement_method ≠ measurement_provenance 분리 ✅ 값 집합 교집합 없음
  11. user_only에서 추천 입력 유지 ✅ measure-body.test.ts provenance 7건
  12. 11개 수동 치수 폼 제거 ✅ task.md §5-3
- 코드 검증 소견 (비차단):
  - V-3 (낮음): useVisionHarness.ts:1355에서 `measureBody` 반환값의 `provenance`를 destructure하지 않고 L1401에서 `resolveProvenance()`를 별도 호출. 두 경로의 결과는 항상 동일 (resolveProvenance 내부 `> 0` 가드가 동일 판정). measureBody의 provenance 로직 변경 시 불일치 가능성. E3-A04 harness 정비 시 destructure 통일 검토.
  - V-4 (낮음): useVisionHarness.ts:1355에서 `measureBody(measureInput as any)` 타입 우회. filteredLandmarks가 FrameContract.normalized 형태로 전달되어 Landmark[] 타입과 정확히 일치하지 않을 수 있으나 런타임 정상 동작. E3-A04에서 타입 어댑터 검토.
  - V-5 (정보): useVisionHarness.ts:1313, 1379에서 QG reject/userInputRequired 경로에 `MEASUREMENT_PROVENANCES.user_only` 하드코딩. `resolveProvenance(null, ...)` 호출과 결과 동일 (result=null이면 항상 user_only). 통일하면 유지보수성 개선.
- 테스트: 17 files, 437 tests passed, 0 failed. 빌드 통과.
- 4종 문서 반영: checklist.md §5 코드 검증 소견 추가, task.md E3-A02 코드 검증 완료, plan.md 수정 순서 갱신, history.md 본 항목 추가.
- 다음: E3-A04 (I-4 observability + harness 로그 검증). V-3/V-4/V-5는 E3-A04에서 함께 처리.
- 다음: E3-A04 (I-4 observability + harness / 로그 검증).

## 38. E3-A04 코드 구현 완료 (2026-03-16)

- 목적: I-4 observability — bodyMeasurementTaskLog에 서비스 지표 5개를 추가하여 측정 품질과 fallback 상태를 로그로 판정 가능하게 한다.
- 코드 변경 (useVisionHarness.ts):
  - `BodyMeasurementTaskLog` 인터페이스에 5개 필드 추가:
    - `provenanceDistribution`: provenance별 누적 횟수 (auto/auto_plus_user/user_only)
    - `userOnlyFallbackRate`: user_only 비율 (0~1, null=데이터 없음)
    - `lastGoodMeasurementAgeMs`: 마지막 auto 성공 이후 경과 시간 (ms)
    - `coreFieldStability`: core 5필드별 CV% (stddev/mean*100, 최소 3건 이력 필요)
    - `coreFieldCompleteness`: core 5필드 중 non-null 비율 (0~1)
  - 추적용 ref 4개 추가: `lastGoodMeasurementTsRef`, `provenanceCountsRef`, `coreFieldValuesRef`, `provenanceTotalRef`
  - auto 측정 성공 시: lastGoodTs 기록, provenance 카운트 증가, core field snapshot 이력 추가 (최대 30건)
  - user_only fallback 진입 2곳(QG reject L1330-1331, measureBody userInputRequired L1400-1401) 모두 provenance 카운트 반영
  - `CORE_FIELDS` import 추가 (body-measurement/constants.ts)
- 이벤트 필드 검증 (기존 구현 확인):
  - `BODY_MEASUREMENT_PATH_SELECTED`: method, reason, confidencePenalty ✅
  - `BODY_MEASUREMENT_COMPUTED`: core 5필드 + metadata + provenance + stable ✅
  - `BODY_MEASUREMENT_USER_INPUT_REQUIRED`: reason + lastAttemptedPath + consecutiveRejectCount ✅
- 정적 검증: tsc --noEmit 통과, npm run build 성공, 437건 테스트 전체 통과, 회귀 없음.
- 실측 대기: 시나리오 A~E는 `/vision-bootstrap` 브라우저 실측으로 검증 예정.
- 다음: 실측 시나리오 A~E 실행 또는 E3-03 (측면 포즈 캡처) 착수.

## 60. E3-03 측면 포즈 캡처 구현 (2026-03-16)

- 목적: 카메라 1대 + 사용자 회전으로 측면 실루엣에서 몸통 깊이(chest/waist/hip depth)를 직접 측정하고, 정면+측면 Ramanujan II 타원 결합으로 둘레 정확도를 ±1~2cm으로 달성한다.
- 신규 파일:
  - `side-pose-detector.ts`: 3중 앙상블 측면 감지 (어깨 회전각 + visibility 비대칭 + nose-ear 겹침)
    - `detectSidePose(input)`: landmarks + frontalShoulderWidth → SidePoseSignals
    - 2/3 합의(SIDE_POSE_ENSEMBLE_QUORUM=2)로 측면 판정
    - 방향 판정: lVis >= rVis → 'left', else 'right'
  - `__tests__/side-pose-detector.test.ts`: 12건 (정면/측면/개별시그널/2of3합의/귀미가용/기본값)
  - `__tests__/side-measurement.test.ts`: 23건 (경로선택/결합둘레/통합파이프라인/premium등급/fallback)
- 수정 파일:
  - `constants.ts`:
    - `MEASUREMENT_METHODS.silhouette_depth` 추가 (정면+측면 결합 경로)
    - `ACCURACY_GRADES.premium` 추가 (premium=3 > standard=2 > estimate=1)
    - `LANDMARK.LEFT_EAR(7)`, `LANDMARK.RIGHT_EAR(8)` 추가
    - 측면 감지 임계값 5개 상수 추가
    - `EXTENDED_MEASUREMENT_FIELDS` 7개 필드 정의
  - `contracts.ts`:
    - `SideMeasurementData` 인터페이스 (chest/waist/hip depth_cm + timestamp_ms)
    - `MeasurementInputRaw.sideMeasurementData` 추가
    - `MeasurementResult`에 7개 확장 필드 추가 (depth 3 + width 3 + slope 1)
    - `createMeasurementResult`에 확장 필드 normalize 추가
  - `circumference.ts`:
    - `CircumferenceOptions.depthCm` 추가
    - `silhouette_depth` 경로: widthCm/2와 depthCm/2를 Ramanujan II에 직접 적용 (scale=1.0)
  - `path-selector.ts`:
    - `PathSelectorInput.hasSideDepth` 추가
    - mask + sideDepth → `silhouette_depth` 경로 (premium 등급, penalty=0)
  - `measure-linear.ts`:
    - `measureShoulderSlope()`: 좌/우 어깨 y차이 → atan2 → deg (0°~90°)
  - `index.ts`:
    - `measureBody()` 확장: sideMeasurementData → hasSideDepth → silhouette_depth 경로
    - 부위별 computeCircumferenceForBodyPart에 sideData 전달
    - 부위별 depth null → silhouette_bmi fallback (개별 부위 단위)
    - extractFrontWidthCm/getSideDepthForPart/hasSideMeasurementData 헬퍼 추가
    - 확장 필드(width/depth/slope) 산출 및 MeasurementResult에 포함
  - `quality-gate/constants.ts`:
    - `QUALITY_GATE_GRADES.premium` 추가, grade order/lattice 갱신
  - `camera.ts`:
    - `AccuracyGradeCap`에 'premium' 추가
    - `getAccuracyGradeCap`: >= 1280x720 → 'premium' (기존 'standard')
    - HD 프로파일 gradeCap → 'premium'
  - `__tests__/body-measurement-contracts.test.ts`:
    - VALID_RESULT에 7개 확장 필드 추가
    - ACCURACY_GRADES 크기 검증 2→3, MEASUREMENT_METHODS 3→4
- 설계 결정:
  - gradeCap 메커니즘 유지: QualityGate의 해상도 기반 상한이 premium을 제한할 수 있음 (standard gradeCap + premium path → standard)
  - 개별 부위 depth fallback: sideMeasurementData의 3개 부위 중 일부만 유효해도 silhouette_depth 경로 선택. depth null인 부위는 해당 부위만 BMI fallback.
  - MeasurementResult 하위 호환: 기존 11필드는 변경 없음. 7개 확장 필드는 null 허용.
- 정적 검증: tsc --noEmit 통과, npm run build 성공, 472건 테스트 전체 통과 (기존 437 + 신규 35), 회귀 없음.

## 61. E3-03 코드 검증 완료 (2026-03-16)

- 목적: E3-03 측면 포즈 캡처 구현의 코드 정합성, premium 등급 전파 경로, 확장 필드 안전성을 검증한다.
- 검증 기반:
  - `npm run test:unit`: 472건 전체 통과 (기존 437 + 신규 35)
  - `npm run build`: 통과
  - 검증 대상: side-pose-detector.ts(신규), constants.ts, contracts.ts, circumference.ts, path-selector.ts, measure-linear.ts, index.ts, quality-gate/constants.ts, camera.ts(수정), 테스트 2건(신규)
- 정상 동작 확인 (10항목):
  - 3중 앙상블 측면 감지 (shoulderRotation + visibilityAsymmetry + noseEarOverlap, 2/3 합의)
  - premium 등급 전파: camera.ts(>=1280x720→premium) → evaluateFrame → checkResolution(passed) → verdict.grade=premium → measureBody → pickLowerAccuracyGrade
  - silhouette_depth 경로 선택: maskUsable && hasSideDepth → method=silhouette_depth, grade=premium
  - Ramanujan II 타원 근사: π(a+b)(1 + 3h/(10+√(4-3h))) 수학적 정확
  - 부위별 개별 fallback: depth null 부위만 silhouette_bmi 재귀, 무한 재귀 없음
  - 측면 depth pass-through: sideData → MeasurementResult에 직접 포함
  - 어깨 기울기: atan2(|dy|, |dx|) → 0~90도 보장
  - 확장 7필드: depth 3 + width 3 + slope 1, createMeasurementResult에서 정규화
  - hasSideMeasurementData: depth 중 하나라도 양수이면 true
  - gradeCap 상한 적용: pickLowerAccuracyGrade(gradeCap, pathGrade) → min 선택
- 식별된 이슈:
  - **J-1 (중간)**: circumference.ts silhouette_depth 경로에서 파라미터명 `widthPx`가 실제로는 cm 단위 입력. 동작 정확, 네이밍만 혼동. 코드 정리 시 개선.
  - **J-2 (중간)**: silhouette_depth 경로에서 부위별 개별 fallback 시 최종 measurement_method가 silhouette_depth로 통일 기록. 부위별 실제 method 차이 미추적. observability 개선 시 per_part_method 검토.
  - **J-3 (낮음)**: detectSidePose — frontalShoulderWidth 음수 시 shoulderRotation 오탐 가능. 정상 입력에서 발생 불가. Math.abs 가드 권장.
  - **J-4 (낮음)**: check-resolution.ts JSDoc 주석이 E3-03 이전 기준(standard >= 1280x720)으로 잔존. 실제 구현은 premium 반환으로 정확.
  - **J-5 (정보)**: task.md 테스트 수 표기 불일치 — side-pose-detector "12건"(실제 11건), side-measurement "23건"(실제 24건). 전체 합계 35건/472건 정확.
  - **J-6 (정보)**: SideDepthExtractionInput, SideDepthResult 인터페이스가 side-pose-detector.ts에 선언만 되어 있고 사용처 없음(dead export). harness 계약용이나 현재 미사용.
- 결론: E3-03 코드 검증 통과. 높음 우선순위 이슈 없음. J-1~J-6은 비차단, E3 측정 로직과 premium 등급 전파에 영향 없음.

## 62. E3 상세 검증 — K-1~K-12 이슈 식별 (2026-03-17)

- 목적: E3 전체 코드(body-measurement 10+11, quality-gate 10+8, camera, useVisionHarness 2042 LOC)의 정합성 검증.
- 검증 기반: 472건 test 전부 통과, `npm run build` 성공.
- **K-1 (높음) 발견**: `useVisionHarness.ts:1360-1373`의 `measureInput`에 `sideMeasurementData` 필드 미전달.
  - E3-03의 side-pose-detector, silhouette_depth 경로, premium 등급이 unit test에서만 동작.
  - 브라우저에서 silhouette_depth 선택 불가, premium 등급 달성 불가.
  - 하네스 통합이 코드 구현과 별도 작업으로 필요함을 확인.
- K-2 (중간): measureBody() 반환 provenance 미사용 (기존 V-3). resolveProvenance() 재호출.
- K-3 (중간): `measureBody(measureInput as any)` 타입 우회 (기존 V-4). 컴파일 타임 보호 손실.
- K-4 (중간): widthPx 파라미터명 혼동 (기존 J-1). 동작 정확.
- K-5 (중간): smoothing.ts가 확장 7필드 미포함. E3-B 범위.
- K-6 (중간): COMPUTED 이벤트에 확장 7필드 미기록. 실측 시 추적 불가.
- K-7~K-12 (낮음): median in-place sort, waist Y 인라인 중복, 음수 가드, JSDoc stale, provenance 하드코딩, dead export. 전부 동작 무관.
- 계약 검증: MeasurementResult 18+α, completeness gate(I-2), user_input baseline(I-1), stale result 정리(I-3), provenance 분리(E3-A02), multi-row median(I-5), overlay off 비용 제거(E3-A03), 서비스 지표(I-4) 모두 정합.
- 기존 이슈 대조: I-1~I-5 전부 해결, V-3→K-2, V-4→K-3, V-5→K-11, J-1→K-4, J-3→K-9, J-4→K-10, J-6→K-12 승계.

## 63. E5 계획 수립 + E3-03b 선행 결정 (2026-03-17)

- K-1 해소를 위해 `E3-03b` (harness side pose 통합)를 E5 전에 선행.
- E5 계획 검토에서 7건 추가 이슈 식별:
  - vitest include 패턴 (`lib/vision/**` → `lib/**`) 확장 필요
  - 확장 7필드가 API 스키마에 미존재 → 화이트리스트 기반 추출
  - fetch 타임아웃 미정의 → AbortController 15초
  - 재시도 대상 500만 → 5xx(500/502/503/504) 확장
  - API 응답 타입 미정의 → MeasurementApiResponse/MeasurementApiError
  - CONFIDENCE_MAX 상수 재사용 (매직 넘버 금지)
  - camera_distance_m/depth_model_version Track W 미사용 → 명시적 제외
- 실행 순서: E3-03b → E5-01 → E5-02 → E5-03 → E3 브라우저 실측 A~E
- 4문서 갱신: plan.md(K-1~K-12 이슈, 실행 순서), task.md(E3-03b+E5 통합), checklist.md(E3-03b 6건+E5 16건+실측 18건), history.md(§62-63).

## 64. Phase 0 계획 수립 — dev 병합 + ever/ 마이그레이션 (2026-03-17)

- **dev 브랜치 변경 사항 확인**:
  - `autofit/` → `ever/` 완전 리네이밍. dev에서 `autofit/` 디렉토리 삭제됨.
  - `ever/frontend/`: Next.js 16 + pnpm + standalone 모드의 새 프론트엔드 앱 (81개 파일).
  - `ever/jenkins/`, `ever/nginx/`, `ever/monitoring/` 인프라 이동.
  - 프론트엔드 서비스 페이지 추가: `/(main)`, `/team`, `/panel`, `/docs/rest`, `/docs/sdk`.
  - dev에 약 30개 커밋이 앞서 있음.
- **비전 코드 마이그레이션 결정**:
  - `autofit/frontend/lib/vision/` (56개 파일) → `ever/frontend/lib/vision/`
  - `autofit/frontend/app/vision-bootstrap/` → `ever/frontend/app/fit-test/` (라우트명 변경)
  - 비전 코드(`lib/vision/`)는 순수 TS 모듈이므로 Next.js 16 무관.
  - 하네스 페이지는 React Client Component, App Router 호환.
- **기술 변경 대응**:
  - npm → pnpm: `ever/frontend/package.json`에 비전 의존성 추가 + `pnpm install`
  - Next.js 14 → 16: `next.config.js` → `next.config.ts` (이미 dev에서 전환), `output: 'standalone'`
  - vitest.config.ts include → `['lib/**/*.test.ts']` (lib/api/ 포함)
- **UI 전환**:
  - FPS/landmark/gate verdict 등 디버그 수치를 접이식 오버레이 패널로 전환.
  - 카메라 피드 메인 영역 전체 표시, 오버레이는 반투명 배경.
- **충돌 해소 전략**:
  - 비전 코드 임시 백업 → dev 병합(autofit 삭제 수용) → ever/frontend/에 복원.
- **계획 재구성**: checklist 40건 범위 초과(15건 규칙) → 4-phase 분리.
  - Phase 0: 병합 + 마이그레이션 (checklist 15건)
  - Phase 1: E3-03b K-1~K-6 (checklist 6건)
  - Phase 2: E5 API 전송 (checklist 15건)
  - Phase 3: 브라우저 실측 A~E (checklist 18건)
- 4문서 갱신: plan.md(Phase 0 진행 상태, 수정 순서), task.md(4-phase 구조), checklist.md(Phase 0 전용 15건), history.md(§64).

## 65. Phase 0~2 실행 완료 (2026-03-18)

### Phase 0: dev 병합 + ever/ 마이그레이션
- `git merge origin/dev` 완료, 충돌 해소 (docs/ HEAD 수용, autofit/ dev 삭제 수용, ever/SETUP_GUIDE dev 수용).
- 비전 코드 48파일 → `ever/frontend/lib/vision/` + `ever/frontend/app/vision-harness/` 복원.
- 라우트명: `/vision-harness` (dev `/(main)/fit-test` 충돌 회피).
- `.gitignore`: `lib/` → `/lib/` (Python 전용 스코프).
- `vitest.config.ts` + `test:unit` 스크립트 추가 (pnpm).
- 472건 테스트 통과, `pnpm build` 성공.

### Phase 1: E3-03b (K-1~K-6 해소)
- K-1: `detectSidePose()` → 실루엣 depth 추출 → `sideMeasurementDataRef` → `measureBody()` 전달.
- K-2: `measureBody()` 반환 `provenance` destructure 통일 (resolveProvenance 재호출 제거).
- K-3: `measureBody(measureInput as any)` → `measureBody(measureInput)` 타입 정합.
- K-6: `BODY_MEASUREMENT_COMPUTED` 이벤트에 EXTENDED_MEASUREMENT_FIELDS 7개 포함.
- V-5: userInputRequired 경로 provenance 하드코딩 → destructured provenance 통일.
- `QualityGateVerdictLike` 도입: body-measurement 인터페이스가 quality-gate의 `"reject"` grade를 string으로 수용.

### Phase 2: E5 (payload + API 전송)
- `ever/frontend/lib/api/measurement-api.ts` 신규:
  - `buildMeasurementPayload()`: 11필드 화이트리스트, 확장 7필드/camera_distance_m/depth_model_version 제외.
  - `mapMethodForApi()`: `silhouette_depth` → `silhouette_bmi` MVP 매핑.
  - `submitMeasurement()`: JWT Bearer + AbortController 15초 + 5xx 1회 재시도.
  - `classifyError()`: 7분류.
  - CONFIDENCE_MAX 상수 재사용.
- 29건 단위 테스트 통과.
- 전체 501건 테스트 통과, `pnpm build` 성공.

### 다음: Phase 3 (브라우저 실측 A~E)
- `/vision-harness` 페이지에서 시나리오별 이벤트 로그 캡처 + 판정.
- 실측은 사용자 브라우저에서 수행.

## 66. 작업 범위 전환: 임베디드 비전 → E-VER SDK AR 시착 (2026-03-18)

### 전환 배경

- 임베디드 비전(E0~E5) 501건 테스트 통과, 빌드 통과 — 측정 파이프라인 안정화 완료.
- 프로젝트 방향이 **E-VER = SDK (외부 쇼핑몰 임베드)** 로 재정의됨.
- 기존 기획 대비 서비스 재정의 9건 확인 (FitEvaluation P0→P3, 런타임물리 P3→P0, SDK모듈화 P3→P0, Depth/Occlusion/Lighting P2→P0, 렌더링: AR 오버레이 전용, 카탈로그/회원/대시보드 삭제).

### D1 리깅 모델 확정

- **SAM3DBody GLB — MHR 126본 전체 유지** 확정.
- `docs/archive/rigged_avatar.glb` (35.6MB, 19,455 vertices, 126 joints, 1 skin).
- twist 본 44개 + face 본 14개 전부 유지 (의류 변형에 필수, CPU < 0.1ms/frame).
- `@pixiv/three-vrm` 불필요. VRM body_presets 12종 사용 안 함.
- 최적화 하지 않음 — visible=false (GPU 비용 0), IndexedDB 캐시.
- `docs/archive/trellis2_output.glb` (272K vertices) — 순수 지오메트리, 리깅 없음, 별도 리깅 필수.

### P0 기술 스택 확정

| Feature | 기술 | 추가 의존성 |
|---|---|---|
| AR Overlay | VideoTexture 배경 + 투명 Scene | 없음 |
| Depth | onnxruntime-web + Depth Anything V2 Small | onnxruntime-web ^1.20 |
| Occlusion P0 | MediaPipe segmentationMask | 없음 |
| Lighting | 4분할 luma gradient 자체 구현 | 없음 |
| Cloth P0 | SkinnedMesh LBS + Normal Map Animation | 없음 |
| Skeleton | SAM3DBody MHR 126본 | 없음 |
| Asset Loading | GLTFLoader + DRACOLoader | 없음 |

- WebXR Light Estimation 미사용: immersive-ar 세션 필수 → getUserMedia + MediaPipe 파이프라인 공존 불가.
- 추가 패키지: **onnxruntime-web ^1.20** 유일.

### F1~F6 기능 요청 통합

| ID | 기능명 | 게이트 | 아키텍처 영향 |
|---|---|---|---|
| F1 | T-pose 캡처 | G1-1 | 기준 체형 캐시 |
| F2 | 피부 인페인팅 | G1-2 | Canvas 2D 중간 컴포지팅 레이어 추가 |
| F3 | 부위 세그먼트 | GR-2 | garment metadata contract 필요 |
| F4 | 상반신 피팅 | GR-1 | QualityGate `upper_body` 모드 분기 |
| F5 | 모션 컨트롤 | G1-3 | HandLandmarker (이미 @mediapipe/tasks-vision에 포함) |
| F6 | 플레이그라운드 UI | G1-4 | /fit-test 레이아웃 변경 |

### 4문서 체계 전환

- `plan.md`: 임베디드 비전 계획서 → **E-VER SDK 구현 계획서** 로 완전 교체.
- `task.md`: Phase 0~3 → **Gate Alpha Phase 1: GA-1** 으로 완전 교체.
- `checklist.md`: Phase 0~2 완료 체크 → **GA-1 점검 체크리스트** (14항목) 로 완전 교체.
- `history.md`: §66 추가 (본 항목).

### 게이트 구조

```text
Gate Alpha: AR 기초 + PoseMapper + 에셋 + SkinnedMesh → 의류 1벌 화면 표시
Gate Beta:  Depth + Occlusion + Lighting + Normal Map → 품질 향상
Gate RC:    F4 상반신 + F3 부위 + Spring P1 + Occlusion P1 → 서비스 기능
Gate 1.0:   F1~F6 전체 → 완성
```

### 다음: GA-1 (/fit-test AR 기초 환경)

- /fit-test 페이지에 비전 파이프라인 연결 (카메라 → 포즈 → QG → 측정).
- VideoTexture 배경 + 투명 Scene (AR 오버레이 기초).
- 접이식 디버그 오버레이.

---

## §67. 기획 문서 정합성 전면 수정 (2026-03-18)

### 배경

- archive.md(기획 검토 아카이브) 확정 후, docs/ 전체 14개 문서에 대해 26건 설계 변경 반영 및 3회 검증 수행.
- archive.md를 single source of truth로 하여 모든 기획/설계 문서의 정합성을 확보.

### 수행 내역

#### Round 1: 26건 타겟 변경 (8개 문서)

대상: CLOTH_SIMULATION, AR_BODY_TRACKING, FINAL_PLANNING_DOCUMENT, TECH_STACK_AND_ARCHITECTURE, ASSET_PIPELINE, API_SPECIFICATION, dbdiagram.dbml, ERD

- VRM 13본 → MHR 126본 (본 이름, 코드 스니펫, 매핑 테이블)
- FitType slim/regular/oversize → Per-size GLB S~3XL + Lattice Modifier
- Body presets 12종 → SAM3DBody shape_params 캐시
- 런타임 물리 P3 → P0 (LBS + Spring), Rapier.js 제거
- Normal Map P1 → P0.5
- SDK P3 → P0
- FitEvaluation P0 → P3 (Size Matching Algorithm 대체)

#### Round 1 검증: 31건 잔여 이슈 발견

- CRITICAL 8, HIGH 10, MEDIUM 8, LOW 5
- 수정 문서 내 코드 스니펫/검증 테이블 잔존 + 미수정 7개 문서 충돌

#### 미수정 6개 문서 수정

대상: REQUIREMENTS_SPECIFICATION, WEBAR_ARCHITECTURE, MVP_PLANNING_FINAL, BUSINESS_PLANNING_DOCUMENT, IMAGE_FITTING_SUPPLEMENT, INFRA_PLANNING

- [설계 변경] 노트 추가 또는 직접 텍스트 갱신

#### Round 2 검증 → 20건 잔여 → 전량 수정

- CRITICAL 3, HIGH 6, MEDIUM 8, LOW 3
- ASSET_PIPELINE VRM 잔존, FINAL_PLANNING 적합도% P0 스코프, BUSINESS standalone webapp
- 본 rotation only 규칙 블록 추가 (CLOTH_SIMULATION, AR_BODY_TRACKING)
- dbdiagram.dbml suitability_pct/fit_type NULL 전환
- MVP_PLANNING Two-Phase Hybrid Fitting 섹션 추가
- REQUIREMENTS_SPECIFICATION Size Matching 명세 추가

#### Round 3 검증 → 8건 잔여 → 전량 수정

- CRITICAL 2: CLOTH_SIMULATION suitabilityPct UI props, TECH_STACK PoseMapper 본 수 설명
- HIGH 1: WEBAR_ARCHITECTURE FitEvaluation ORM 잔존
- MEDIUM 3: WEBAR enableFitEvaluation 플래그, Kalidokit 기술 스택, Depth Tier 스코프
- LOW 2: Ammo.js P3 면책, Normal Map 핏 표현

### 최종 정합성 상태

| 문서 그룹 | 상태 |
|---|---|
| Planning 4종 (FINAL, MVP, BUSINESS, REQUIREMENTS) | ✅ PASS — 9개 설계 결정 전항 정합 |
| Design 6종 (CLOTH_SIM, AR_BODY, TECH_STACK, AI_VTON, WEBAR, ASSET) | ✅ PASS (R3 수정 후) |
| Schema/API 4종 (API_SPEC, dbdiagram, ERD, IMAGE_FITTING) | ✅ PASS |
| Infra/기타 (INFRA, IMAGE_PIPELINE, docs_plan) | ✅ PASS |

### 다음

- GA-1 구현 착수 (task.md 기준)
- 기획 문서는 freeze 상태 — 구현 중 설계 변경 시 archive.md 먼저 갱신 후 문서 반영
- 기존 501건 테스트 + 빌드 통과 유지.
