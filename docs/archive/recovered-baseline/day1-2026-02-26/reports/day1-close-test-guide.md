# Day1 마무리 실측 가이드 (사용자 테스트용)

## 1) 실행 준비

```bash
python -m http.server 8080
```

- 접속: `http://localhost:8080/webcam-baseline/`
- 브라우저: Chrome Desktop, Edge Desktop 각각 1회 권장
- 주의: 과거 샘플 로그(`2026-02-26T13-53...`, `2026-02-26T14-21...`)는 시나리오 이벤트가 없어 DoD 증적으로 사용하지 않음

## 2) 시나리오 A: 권한 거부 -> 재시도 성공

1. 페이지 새로고침 후 권한 요청 팝업에서 `차단` 선택
2. 화면에 `PERMISSION_DENIED` 노출 확인
3. 브라우저 주소창 권한을 `허용`으로 변경 (브라우저 정책상 권한 팝업이 다시 뜨지 않을 수 있음)
4. 페이지의 `재시도` 버튼 클릭
5. 카메라 프리뷰가 다시 보이면 `로그 내보내기`

참고:

- 주소창 권한 변경 과정에서 페이지가 새로고침되더라도 같은 탭이면 로그가 자동 복원된다.

### 기대 이벤트 순서(핵심)

- `CAMERA_REQUEST_FAILED` (`errorCode=PERMISSION_DENIED`)
- `RETRY_REQUESTED`
- `CAMERA_STREAM_READY` (`trigger=RETRY_BUTTON`)

## 3) 시나리오 B: running 중 탭 비활성화(10초+) -> 복귀

1. `캡처 시작` 클릭 후 5초 이상 유지
2. 다른 탭으로 이동해 10초 이상 대기
3. 원래 탭으로 복귀
4. 메시지가 `복원` 또는 `복구`로 바뀌는지 확인
5. 5초 정도 더 유지 후 `로그 내보내기`

### 기대 이벤트 순서(핵심)

- `VISIBILITY_PAUSED`
- `VISIBILITY_RESUMED` (`resumePath=LOOP_RESTORED` 또는 `STREAM_RETRY`)
- 재요청 경로일 때: `STREAM_RECOVERED` 또는 `STREAM_RECOVER_FAILED`

## 4) 로컬 요약 확인 명령

```bash
node webcam-baseline/summarize-log.mjs <다운로드한_로그파일>.json --show-stalls
```

확인 포인트:

- `scenario flags(permissionRetryRecovered/visibilityRecoveryObserved)`
- `permission denied failures / retry requests`
- `visibility state changed events`
- `visibility pause/resume events`

## 5) 저에게 공유해줄 내용

아래 2개만 보내주시면 제가 바로 문서 3종(`task/history/checklist`) 최종 마감 반영하겠습니다.

1. 시나리오 A 로그 파일명 + 요약 출력 상단 10~15줄
2. 시나리오 B 로그 파일명 + 요약 출력 상단 10~15줄
