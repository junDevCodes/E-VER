# 캡처 상태/로그 인터페이스 (Day 2~3 인계)

## 1) 목적

- Phase 1 Day 1 캡처 베이스라인에서 수집한 상태/계측 데이터를 Day 2~3(포즈 게이트) 입력 검증에 재사용하기 위한 최소 계약이다.
- 이 문서는 브라우저 UI 구현과 별개로, 소비 가능한 필드 이름/의미를 고정한다.

## 2) 상태 값 계약

- `idle`: 초기 진입 전
- `retrying`: 권한/장치 확인 또는 복구 시도 중
- `ready`: 스트림 확보 완료, 캡처 시작 가능
- `running`: 캡처 루프 동작 중
- `error`: 사용자 조치 필요(권한 거부, 장치 오류 등)

## 3) 런타임 로그 엔트리 공통 필드

- `type`: `metric` | `event`
- `ts`: ISO-8601 UTC 타임스탬프 (`new Date().toISOString()`)
- export 상위 필드에 `environment.browserLabel`, `environment.userAgent`, `environment.secureContext`가 포함됨

## 4) `metric` 로그 스키마

```json
{
  "type": "metric",
  "ts": "2026-02-26T09:12:34.567Z",
  "state": "running",
  "windowFps": 29.98,
  "windowDropRate": 1.25,
  "cumulativeDropRate": 2.91,
  "stallCount": 3,
  "resolution": "1280x720",
  "heapMb": 4.7
}
```

- `windowFps`: 최근 약 1초 구간 FPS
- `windowDropRate`: 최근 약 1초 구간 추정 드롭률(%)
- `cumulativeDropRate`: 세션 시작 후 누적 추정 드롭률(%)
- `stallCount`: 세션 시작 후 누적 `STALL` 이벤트 횟수
- `resolution`: `videoTrack.getSettings()` 기준 실제 할당 해상도
- `heapMb`: `performance.memory` 사용 가능 시 MB, 미지원 환경은 `null`

Day2~3 확장(`capture-runtime-v3`)에서는 아래 필드가 추가된다.

- `gateStatus`: `waiting` | `reject` | `pass`
- `rejectCode`: `NONE` | `LOW_LIGHT` | `MOTION_BLUR` | `UNSTABLE_POSE`
- `stablePassCount`: 현재 연속 통과 프레임 카운터
- `gateThresholdN`: 안정화 윈도우 크기(고정 `10`)
- `kpConfidence`: 필수 관절 평균 신뢰도
- `motion`: 정규화 이동 평균
- `luma`: 프레임 평균 밝기
- `blur`: Laplacian variance

## 5) `event` 로그 스키마

### A. `STALL`

```json
{
  "type": "event",
  "event": "STALL",
  "ts": "2026-02-26T09:12:35.002Z",
  "startTs": "2026-02-26T09:12:32.900Z",
  "endTs": "2026-02-26T09:12:35.001Z",
  "gapMs": 2101,
  "stateBefore": "running",
  "stateAfter": "running"
}
```

- 조건: 인접 프레임 타임스탬프 간격 `gapMs > 2000`
- 원칙: `STALL` 구간은 드롭률(`windowDropRate`, `cumulativeDropRate`)에 직접 합산하지 않음

### B. `TRACKS_STOPPED`

```json
{
  "type": "event",
  "event": "TRACKS_STOPPED",
  "ts": "2026-02-26T09:13:01.120Z",
  "stoppedTrackCount": 1,
  "stateBefore": "running",
  "stateAfter": "running"
}
```

- 의미: `MediaStreamTrack.stop()`가 실제 호출되어 live 트랙이 해제됨

### C. `VISIBILITY_PAUSED`

```json
{
  "type": "event",
  "event": "VISIBILITY_PAUSED",
  "ts": "2026-02-26T09:13:25.010Z",
  "reason": "TAB_HIDDEN",
  "stateBefore": "running",
  "stateAfter": "running"
}
```

- 의미: 탭 비활성화로 계측 루프를 일시 정지한 시점을 기록

### D. `VISIBILITY_RESUMED`

```json
{
  "type": "event",
  "event": "VISIBILITY_RESUMED",
  "ts": "2026-02-26T09:13:40.420Z",
  "resumePath": "LOOP_RESTORED",
  "stateBefore": "running",
  "stateAfter": "running"
}
```

- `resumePath`: `LOOP_RESTORED` | `STREAM_RETRY`
- 의미: 탭 복귀 후 루프 직접 복원인지, 스트림 재요청 경로인지 구분

### E. `STREAM_RECOVERED`

```json
{
  "type": "event",
  "event": "STREAM_RECOVERED",
  "ts": "2026-02-26T09:13:41.023Z",
  "reason": "VISIBILITY_RESUME_RETRY",
  "stateBefore": "ready",
  "stateAfter": "running"
}
```

- 의미: 복귀 재요청 경로에서 실제 스트림 복구 성공

### F. `STREAM_RECOVER_FAILED`

```json
{
  "type": "event",
  "event": "STREAM_RECOVER_FAILED",
  "ts": "2026-02-26T09:13:41.023Z",
  "reason": "VISIBILITY_RESUME_RETRY",
  "errorCode": "PERMISSION_DENIED",
  "stateBefore": "retrying",
  "stateAfter": "error"
}
```

- 의미: 복귀 재요청 경로 실패(`errorCode` 포함)

### G. `RETRY_REQUESTED`

```json
{
  "type": "event",
  "event": "RETRY_REQUESTED",
  "ts": "2026-02-26T09:13:41.500Z",
  "reason": "USER_ACTION",
  "stateBefore": "error",
  "stateAfter": "retrying"
}
```

- 의미: 사용자가 재시도 버튼을 눌러 권한/장치 복구를 요청함

### H. `CAMERA_REQUEST_STARTED`

```json
{
  "type": "event",
  "event": "CAMERA_REQUEST_STARTED",
  "ts": "2026-02-26T09:13:41.510Z",
  "trigger": "RETRY_BUTTON",
  "stateBefore": "retrying",
  "stateAfter": "retrying"
}
```

- `trigger`: `INIT` | `START_CAPTURE` | `RETRY_BUTTON` | `VISIBILITY_RESUME_RETRY`

### I. `CAMERA_STREAM_READY`

```json
{
  "type": "event",
  "event": "CAMERA_STREAM_READY",
  "ts": "2026-02-26T09:13:42.120Z",
  "trigger": "RETRY_BUTTON",
  "usingFallback": false,
  "resolution": "1280x720",
  "stateBefore": "retrying",
  "stateAfter": "ready"
}
```

- 의미: 카메라 스트림 확보 성공

### J. `CAMERA_REQUEST_FAILED`

```json
{
  "type": "event",
  "event": "CAMERA_REQUEST_FAILED",
  "ts": "2026-02-26T09:13:40.930Z",
  "trigger": "RETRY_BUTTON",
  "errorCode": "PERMISSION_DENIED",
  "errorName": "NotAllowedError",
  "stateBefore": "retrying",
  "stateAfter": "error"
}
```

- 의미: 카메라 요청 실패(권한/장치/컨텍스트 오류 구분)

### K. `VISIBILITY_STATE_CHANGED`

```json
{
  "type": "event",
  "event": "VISIBILITY_STATE_CHANGED",
  "ts": "2026-02-26T09:13:40.010Z",
  "hidden": true,
  "stateBefore": "running",
  "stateAfter": "running"
}
```

- 의미: 탭 숨김/복귀 신호 수신 자체를 기록(디버깅 용도)

### L. `SESSION_RESTORED`

```json
{
  "type": "event",
  "event": "SESSION_RESTORED",
  "ts": "2026-02-26T09:13:39.001Z",
  "restoredLogCount": 18
}
```

- 의미: 같은 탭에서 새로고침이 일어나도 직전 세션 로그를 복원했음을 기록

### M. `POSE_INIT_STARTED` / `POSE_INIT_READY` / `POSE_INIT_FAILED`

- 의미: MediaPipe Pose 로딩 및 초기화 상태 추적
- 실패 시 `errorCode=POSE_INIT_FAILED`

### N. `POSE_RESULT_MISSING`

- 의미: 프레임에서 포즈 랜드마크를 추출하지 못한 구간
- reject 판단 시 `UNSTABLE_POSE` 근거로 사용(단, 조도/블러 우선 조건이 동시에 만족되면 해당 코드가 우선될 수 있음)

### O. `GATE_REJECTED`

- 의미: 품질 게이트 reject 상태 전이(코드 변화 시점) 기록
- 필드: `rejectCode`, `kpConfidence`, `motion`, `luma`, `blur`

### P. `GATE_PASSED`

- 의미: `N=10` 연속 통과 완료 시점 기록
- 필드: `stabilityFrames`, `kpConfidence`, `motion`, `luma`, `blur`

### Q. `TRIGGER_FIRED` / `TRIGGER_HANDLER_FAILED`

- 의미: gate pass 후 트리거 이벤트 발행 성공/핸들러 실패 기록
- 기본 트리거: `window` 커스텀 이벤트 `quality-gate-pass`

## 6) Day 2~3 소비 가이드

- 단기 흔들림 판단은 `windowDropRate`와 `windowFps`를 우선 사용한다.
- 세션 건강도 요약은 `cumulativeDropRate`와 `stallCount`를 사용한다.
- `STALL` 이벤트가 발생한 구간은 포즈/품질 게이트 실패와 분리해서 해석한다.
- `VISIBILITY_*` 이벤트 구간은 `inferred stall`과 함께 확인해 백그라운드 영향 여부를 먼저 배제한다.
- 권한 복구 검증은 `CAMERA_REQUEST_FAILED(PERMISSION_DENIED)` -> `RETRY_REQUESTED` -> `CAMERA_STREAM_READY` 순서를 근거로 판정한다.
- 권한 거부 후 브라우저 팝업이 재노출되지 않을 수 있으므로, 주소창 권한 변경 후 같은 탭 재시도를 기본 절차로 본다.

## 7) 실측 로그 추출/요약 절차

- 브라우저 UI에서 `로그 내보내기` 버튼 클릭 -> `capture-runtime-log-*.json` 다운로드
- 요약 명령 실행:

```bash
node webcam-baseline/summarize-log.mjs path/to/capture-runtime-log.json
```

```bash
node webcam-baseline/summarize-log.mjs path/to/capture-runtime-log.json --show-stalls
```

- 출력 항목: 샘플 수, FPS 평균/최소/최대, 윈도우/누적 드롭률, 품질 지표(`kp/motion/luma/blur`), gate 상태/코드 집계, STALL 집계, inferred 공백 분류(visibility/loop/frame), heap 평균/최대
