# 캡처 상태 전이 정의 (Phase 1 Day 1)

| 현재 상태 | 이벤트 | 다음 상태 | 동작 |
|---|---|---|---|
| `idle` | 초기화 시작 | `retrying` | 페이지 진입 시 권한/장치 확인 시작 |
| `retrying` | 스트림 확보 성공 | `ready` | 프리뷰 연결, 실제 해상도 표시 |
| `retrying` | 스트림 확보 실패 | `error` | 오류 코드 표시, 원인별 안내 노출 |
| `ready` | `캡처 시작` 클릭 | `running` | FPS/드롭률 계측 루프 시작 |
| `running` | `캡처 중지` 클릭 | `ready` | 계측 중단, 모든 트랙 `stop()` 호출 |
| `running` | 탭 비활성화 | `running` 유지 | 계측 루프 일시 정지(스트림 유지 시) |
| `running` | 탭 복귀 + 스트림 live | `running` | 계측 루프 자동 복원 |
| `running` | 탭 복귀 + 스트림 손실 | `retrying` | 스트림 재요청 시도 |
| `error` | `권한 재요청` 클릭 | `retrying` | 권한/장치 재확인 절차 재실행 |
| `error` | 재시도 성공 | `ready` | 오류코드 초기화, 정상 캡처 준비 |

## 오류 코드 목록

| 코드 | 의미 |
|---|---|
| `UNSUPPORTED_BROWSER` | `getUserMedia` 미지원 브라우저 |
| `UNSUPPORTED_CONTEXT` | HTTPS/localhost 아님 |
| `PERMISSION_DENIED` | 사용자 권한 거부 |
| `DEVICE_NOT_FOUND` | 사용 가능한 카메라 없음 |
| `DEVICE_BUSY` | 카메라 장치 점유/접근 실패 |
| `UNSUPPORTED_RESOLUTION` | 요청 해상도 제약조건 불만족 |
| `STREAM_ABORTED` | 스트림 중단 |
| `STREAM_START_FAILED` | 기타 시작 실패 |

## 런타임 로그 타입

| 타입 | 필드 | 설명 |
|---|---|---|
| `metric` | `windowFps`, `windowDropRate`, `cumulativeDropRate`, `stallCount`, `resolution`, `heapMb` | 1초 윈도우 기준 성능/상태 지표 |
| `event` | `event` + 이벤트별 상세 필드 | 상태 변화/특이 구간 추적용 이벤트 |

## 이벤트 로그 목록

| 이벤트 | 조건 | 주요 필드 |
|---|---|---|
| `STALL` | 인접 프레임 간격 `> 2000ms` | `startTs`, `endTs`, `gapMs`, `stateBefore`, `stateAfter` |
| `TRACKS_STOPPED` | `MediaStreamTrack.stop()`로 live 트랙 해제 | `stoppedTrackCount`, `stateBefore`, `stateAfter` |
