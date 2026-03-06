# Webcam Capture Baseline

Phase 1 Day 2~3 범위(MediaPipe Pose + 입력 품질 게이트)를 검증하기 위한 정적 웹 페이지입니다.

## 실행 방법

1. 프로젝트 루트에서 로컬 서버를 실행합니다.

```bash
python -m http.server 8080
```

2. Chrome 또는 Edge에서 `http://localhost:8080/webcam-baseline/` 로 접속합니다.
3. 페이지 진입 시 권한 요청이 뜨면 허용 후 상태 패널을 확인합니다.

## 확인 포인트

- 권한 거부 시 오류 코드 `PERMISSION_DENIED` + 재시도 버튼 동작
- 기본 요청 해상도 `1280x720`, 실패 시 `640x480` 1회 폴백 메시지
- Pose 초기화 상태(`poseStatus`)가 `ready`로 전환되는지 확인
- 캡처 시작 후 `FPS(1초 윈도우)` + `드롭률(누적/1초 윈도우)` 로그 누적
- 품질 지표(`kp`, `motion`, `luma`, `blur`) 및 안정 프레임(`N=10`) 누적 확인
- reject code(`LOW_LIGHT`, `MOTION_BLUR`, `UNSTABLE_POSE`)와 가이드 문구가 상황에 맞게 전환되는지 확인
- `N=10` 연속 통과 시 `GATE_PASSED` + `TRIGGER_FIRED` 이벤트가 발생하는지 확인
- 프레임 간격 `>2s` 구간이 `STALL` 이벤트로 별도 기록
- 탭 비활성화/복귀 시 `VISIBILITY_PAUSED`/`VISIBILITY_RESUMED` 이벤트 기록
- 탭 숨김/복귀 신호 자체는 `VISIBILITY_STATE_CHANGED` 이벤트로 기록
- 권한 거부/재시도 흐름을 `CAMERA_REQUEST_FAILED`/`RETRY_REQUESTED`/`CAMERA_STREAM_READY` 이벤트로 기록
- 캡처 중지 시 모든 트랙에 `MediaStreamTrack.stop()` 적용
- `로그 내보내기` 버튼으로 런타임 로그 JSON 다운로드 가능

## 참고

- 원본 프레임 저장 로직은 포함하지 않았습니다.
- 런타임 로그는 `metric`/`event` 타입으로 메모리에서만 유지하며 최대 600개 항목까지 보관합니다.
- 로그 export 스키마는 `capture-runtime-v3`이며, 품질 게이트 설정/최신 지표가 포함됩니다.
- 내보낸 JSON에는 브라우저 라벨(`Chrome/Edge`)과 `userAgent`가 함께 포함됩니다.
- 같은 탭에서 새로고침이 발생해도 직전 로그를 `sessionStorage`에서 자동 복원합니다.
- 권한 거부 후 브라우저 정책에 따라 권한 팝업이 다시 뜨지 않을 수 있으며, 주소창(자물쇠)에서 수동 허용이 필요할 수 있습니다.

## Gate pass 트리거 훅

- gate pass 시 `window`에 `quality-gate-pass` 커스텀 이벤트를 dispatch합니다.
- 선택적으로 `window.onQualityGatePass = (payload) => { ... }` 훅을 등록해 서버 트리거 mock을 연결할 수 있습니다.

## 로그 요약 명령

내보낸 런타임 로그 JSON 파일을 기준으로 핵심 지표를 요약할 수 있습니다.

```bash
node webcam-baseline/summarize-log.mjs path/to/capture-runtime-log.json
```

상세 원인 분류(`STALL` vs metric 타임스탬프 추정 공백)를 보려면 `--show-stalls` 옵션을 사용합니다.

```bash
node webcam-baseline/summarize-log.mjs path/to/capture-runtime-log.json --show-stalls
```

요약 출력의 `scenario flags(permissionRetryRecovered/visibilityRecoveryObserved)`로 Day1 마무리 시나리오 충족 여부를 빠르게 확인할 수 있습니다.
