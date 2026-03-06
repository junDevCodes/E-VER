# 예외/복구 시나리오 검증 리포트 (Day1 마무리, 2026-02-26)

## 1) 목적

- `권한 거부 -> 재시도`, `탭 비활성화 -> 복귀` 시나리오를 재현 가능한 로그 계약으로 닫기 위한 준비 상태를 점검한다.
- `STALL 이벤트`와 metric 타임스탬프 기반 추정 공백(`inferred`)의 불일치 구간을 분류해 Day2~3 오판 가능성을 줄인다.

## 2) 근거 데이터

- Chrome v2 로그: `docs/archive/day1-2026-02-26/logs/capture-runtime-log-2026-02-26T13-53-24-749Z.json`
- Edge v2 로그: `docs/archive/day1-2026-02-26/logs/capture-runtime-log-2026-02-26T14-21-22-760Z.json`
- Chrome 오류 로그: `docs/archive/day1-2026-02-26/logs/error_chrome.json`
- Edge 오류 로그: `docs/archive/day1-2026-02-26/logs/error_edge.json`
- 시나리오 A 로그(권한 거부 -> 재시도 성공): `docs/archive/day1-2026-02-26/logs/sceanario_A_permission_denied_chrome.json`
- 시나리오 B 로그(탭 비활성화 -> 복귀): `docs/archive/day1-2026-02-26/logs/sceanario_B_visibility_pause_chrome.json`
- 시나리오 A 로그(권한 거부 -> 재시도 성공, Edge): `docs/archive/day1-2026-02-26/logs/sceanario_A_permission_denied_edge.json`
- 시나리오 B 로그(탭 비활성화 -> 복귀, Edge): `docs/archive/day1-2026-02-26/logs/sceanario_B_visibility_pause_edge.json`
- 분석 명령:

```bash
node webcam-baseline/summarize-log.mjs docs/archive/day1-2026-02-26/logs/capture-runtime-log-2026-02-26T13-53-24-749Z.json --show-stalls
node webcam-baseline/summarize-log.mjs docs/archive/day1-2026-02-26/logs/capture-runtime-log-2026-02-26T14-21-22-760Z.json --show-stalls
node webcam-baseline/summarize-log.mjs docs/archive/day1-2026-02-26/logs/error_chrome.json --show-stalls
node webcam-baseline/summarize-log.mjs docs/archive/day1-2026-02-26/logs/error_edge.json --show-stalls
node webcam-baseline/summarize-log.mjs docs/archive/day1-2026-02-26/logs/sceanario_A_permission_denied_chrome.json --show-stalls
node webcam-baseline/summarize-log.mjs docs/archive/day1-2026-02-26/logs/sceanario_B_visibility_pause_chrome.json --show-stalls
node webcam-baseline/summarize-log.mjs docs/archive/day1-2026-02-26/logs/sceanario_A_permission_denied_edge.json --show-stalls
node webcam-baseline/summarize-log.mjs docs/archive/day1-2026-02-26/logs/sceanario_B_visibility_pause_edge.json --show-stalls
```

## 3) 시나리오 매트릭스 상태

| 시나리오 | Chrome | Edge | 상태 |
| --- | --- | --- | --- |
| 권한 거부 -> 재시도 성공 | `permissionRetryRecovered=true` 확인(`docs/archive/day1-2026-02-26/logs/sceanario_A_permission_denied_chrome.json`) | `permissionRetryRecovered=true` 확인(`docs/archive/day1-2026-02-26/logs/sceanario_A_permission_denied_edge.json`) | 완료(DoD + 매트릭스 대칭 충족) |
| running 중 탭 비활성화(10초+) -> 복귀 | `visibilityRecoveryObserved=true`, `VISIBILITY_PAUSED -> VISIBILITY_RESUMED(LOOP_RESTORED)` 확인(`docs/archive/day1-2026-02-26/logs/sceanario_B_visibility_pause_chrome.json`) | `visibilityRecoveryObserved=true`, `VISIBILITY_PAUSED -> VISIBILITY_RESUMED(LOOP_RESTORED)` 확인(`docs/archive/day1-2026-02-26/logs/sceanario_B_visibility_pause_edge.json`) | 완료(DoD + 매트릭스 대칭 충족) |
| foreground 고정 10분 연속 캡처 | 확보(평균 FPS 29.99) | 확보(평균 FPS 29.98) | 완료 |

## 4) 사용자 공유 과거 10분 로그 재요약 결과 (2026-02-26)

- 입력 로그
  - `docs/archive/day1-2026-02-26/logs/capture-runtime-log-2026-02-26T13-53-24-749Z.json`
  - `docs/archive/day1-2026-02-26/logs/capture-runtime-log-2026-02-26T14-21-22-760Z.json`
- 공통 관찰
  - `browser label: n/a`
  - `camera requests(started/ready/failed): 0 / 0 / 0`
  - `permission denied failures / retry requests: 0 / 0`
  - `visibility pause/resume events: 0 / 0`
  - `scenario flags(permissionRetryRecovered/visibilityRecoveryObserved): false / false`
- 해석: 공유된 2개 로그는 계측 보강(`CAMERA_REQUEST_*`, `RETRY_REQUESTED`, `VISIBILITY_*`) 적용 이전에 생성된 과거 로그로 보이며, Day1 예외/복구 시나리오의 완료 근거로 사용할 수 없다.

## 5) 사용자 공유 오류 로그 결과 (2026-02-26)

- 입력 로그
  - `docs/archive/day1-2026-02-26/logs/error_chrome.json`
  - `docs/archive/day1-2026-02-26/logs/error_edge.json`
- 공통 관찰
  - `browser label: Chrome Desktop / Edge Desktop`
  - `camera requests(started/ready/failed): 1 / 0 / 1`
  - `permission denied failures / retry requests: 1 / 0`
  - `scenario flags(permissionRetryRecovered/visibilityRecoveryObserved): false / false`
  - `metric samples: 0`
- 해석
  - 양 브라우저 모두 `INIT -> PERMISSION_DENIED`는 재현되어 "권한 거부 감지"는 확인됨
  - 해당 시점 로그에는 `RETRY_REQUESTED`, `CAMERA_STREAM_READY`가 없어 "권한 거부 -> 재시도 성공" 완료 근거가 부족했음
  - 이후 신규 시나리오 로그(`docs/archive/day1-2026-02-26/logs/sceanario_A_permission_denied*_*.json`)로 복구 경로 증적을 충족함

## 6) STALL vs inferred 불일치 분류

### Edge (v2)

- `STALL` 이벤트: `2회`
- inferred 공백: `5회`
- 분류(visibility / loop / frame): `0 / 3 / 2`
- 해석: visibility 이벤트가 없는 과거 로그에서는 장시간 공백 3건이 `루프 중지/재시작 추정`으로만 분류되어 원인 확정이 어렵다.

### Chrome (v2)

- `STALL` 이벤트: `5회`
- inferred 공백: `8회`
- 분류(visibility / loop / frame): `0 / 3 / 5`
- 해석: 상위 공백 대부분은 `STALL`과 겹치지만, 짧은 공백 3건은 이벤트 없이 metric 간격만 존재한다.

## 7) 사용자 공유 최종 시나리오 로그 결과 (Chrome + Edge, 2026-02-26)

### A. 권한 거부 -> 재시도 성공

- 로그: `docs/archive/day1-2026-02-26/logs/sceanario_A_permission_denied_chrome.json` (Chrome)
- 핵심 값
  - `camera requests(started/ready/failed): 3 / 1 / 2`
  - `permission denied failures / retry requests: 2 / 1`
  - `scenario flags(permissionRetryRecovered/visibilityRecoveryObserved): true / false`
- 로그: `docs/archive/day1-2026-02-26/logs/sceanario_A_permission_denied_edge.json` (Edge)
- 핵심 값
  - `camera requests(started/ready/failed): 2 / 1 / 1`
  - `permission denied failures / retry requests: 1 / 1`
  - `scenario flags(permissionRetryRecovered/visibilityRecoveryObserved): true / false`
- 판정: Chrome/Edge 모두 `CAMERA_REQUEST_FAILED(PERMISSION_DENIED)` -> `RETRY_REQUESTED` -> `CAMERA_STREAM_READY` 순서 확인

### B. 탭 비활성화(10초+) -> 복귀

- 로그: `docs/archive/day1-2026-02-26/logs/sceanario_B_visibility_pause_chrome.json` (Chrome)
- 핵심 값
  - `visibility state changed events: 3`
  - `visibility pause/resume events: 1 / 2`
  - `scenario flags(permissionRetryRecovered/visibilityRecoveryObserved): false / true`
  - `STALL`: `1회`, `12,950ms`
- 로그: `docs/archive/day1-2026-02-26/logs/sceanario_B_visibility_pause_edge.json` (Edge)
- 핵심 값
  - `visibility state changed events: 2`
  - `visibility pause/resume events: 1 / 1`
  - `scenario flags(permissionRetryRecovered/visibilityRecoveryObserved): false / true`
  - `STALL`: `1회`, `2,183ms`
- 판정: Chrome/Edge 모두 `VISIBILITY_PAUSED` 후 `VISIBILITY_RESUMED(resumePath=LOOP_RESTORED)` 재현 확인

## 8) 이번 반영 사항

- `webcam-baseline/app.js`
  - 권한/재시도 추적 이벤트(`CAMERA_REQUEST_STARTED`, `CAMERA_REQUEST_FAILED`, `RETRY_REQUESTED`, `CAMERA_STREAM_READY`) 추가
  - 탭 숨김/복귀 신호 디버그 이벤트(`VISIBILITY_STATE_CHANGED`) 추가
  - 동일 탭 새로고침 시 런타임 로그 자동 복원(`sessionStorage`) 추가
  - 권한 거부 재시도 시 브라우저 팝업 미노출 가능성 안내 메시지 강화
  - 탭 비활성화/복귀 시 `VISIBILITY_PAUSED`/`VISIBILITY_RESUMED` 이벤트 추가
  - 복귀 재요청 성공/실패 시 `STREAM_RECOVERED`/`STREAM_RECOVER_FAILED` 이벤트 추가
  - 로그 export JSON에 `environment.browserLabel`, `userAgent`, `secureContext` 추가
- `webcam-baseline/summarize-log.mjs`
  - visibility 이벤트 카운트 및 inferred 공백 원인 분류(`visibility_pause_or_power_saving`, `loop_pause_or_restart`, `actual_frame_delay`) 추가
  - `VISIBILITY_STATE_CHANGED` 집계 출력 추가
  - 시나리오 판정 플래그(`permissionRetryRecovered`, `visibilityRecoveryObserved`) 추가

## 9) 후속 액션 (Day2 전환)

1. Day 2~3 전환 시 visibility 구간 해석 규칙(`VISIBILITY_STATE_CHANGED` 우선 확인)을 체크리스트에 유지
2. 실패 코드 UI 확장(`LOW_LIGHT`, `MOTION_BLUR`, `UNSTABLE_POSE`) 전 권한/복구 이벤트 계약을 재사용

## 10) 최종 판정

- Day1 마무리 최종 완료: `권한 거부->재시도 성공`, `탭 비활성화->복귀`, `10분 연속 캡처 근거 유지`, `문서 3종 동기화`, `Chrome/Edge 시나리오 매트릭스 대칭 보강` 완료
