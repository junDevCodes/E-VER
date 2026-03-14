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
