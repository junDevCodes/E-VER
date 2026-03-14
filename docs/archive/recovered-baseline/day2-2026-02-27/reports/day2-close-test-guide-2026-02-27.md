# Day2~3 실측 테스트 가이드 (사용자 실행용)

## 1) 목표/통과 기준

이번 실측의 최소 통과 기준은 아래 3개다.

1. 정상 구간에서 `GATE_PASSED` + `TRIGGER_FIRED` 1건 이상
2. 실패 코드 3종 각각 1건 이상
   - `LOW_LIGHT`
   - `MOTION_BLUR`
   - `UNSTABLE_POSE`
3. Chrome/Edge 각각 스모크 1회 이상

## 2) 실행 준비

```bash
python -m http.server 8080
```

- 접속: `http://localhost:8080/webcam-baseline/`
- 브라우저: Chrome Desktop, Edge Desktop
- 권장: 시나리오마다 `로그 내보내기`를 눌러 파일을 분리 저장
- 중요: 시나리오를 바꿀 때마다 `캡처 중지 -> 캡처 시작`으로 세션을 초기화
- 저장 경로(권장): `docs/archive/day2-2026-02-27/logs/`

권장 파일명 예시:

- `day2_chrome_s1_pass_trigger.json`
- `day2_chrome_s2_low_light.json`
- `day2_chrome_s3_motion_blur.json`
- `day2_chrome_s4_unstable_pose.json`
- `day2_edge_s1_pass_trigger.json`

## 3) 시나리오별 실행 방법

### 시나리오 1: 정상 자세 -> gate pass + trigger

1. 조명이 충분한 환경에서 정면 자세로 선다.
2. 어깨/골반이 프리뷰 안에 모두 들어오게 맞춘다.
3. `캡처 시작` 후 2~3초 정도 거의 움직이지 않는다.
4. `Gate 상태=pass`, `Reject 코드=NONE` 확인.
5. `로그 내보내기`.

기대 근거:

- UI: `stableFrames`가 `10/10` 이상으로 도달
- 이벤트: `GATE_PASSED`, `TRIGGER_FIRED`

### 시나리오 2: 저조도 -> `LOW_LIGHT`

1. 캡처 중 조명을 낮추거나 렌즈를 부분적으로 가린다.
2. `luma`가 `60` 미만(또는 과노출로 `200` 초과)으로 내려가게 만든다.
3. `Reject 코드=LOW_LIGHT` 확인.
4. `로그 내보내기`.

기대 근거:

- UI: `Gate 상태=reject`, `Reject 코드=LOW_LIGHT`
- 이벤트: `GATE_REJECTED` (`rejectCode=LOW_LIGHT`)

### 시나리오 3: 흔들림/블러 -> `MOTION_BLUR`

1. 캡처 중 카메라 또는 상체를 빠르게 흔든다.
2. `motion`이 `0.015` 이상으로 올라가거나 `blur`가 `80` 미만이 되도록 유도한다.
3. `Reject 코드=MOTION_BLUR` 확인.
4. `로그 내보내기`.

기대 근거:

- UI: `Gate 상태=reject`, `Reject 코드=MOTION_BLUR`
- 이벤트: `GATE_REJECTED` (`rejectCode=MOTION_BLUR`)

### 시나리오 4: 자세 불안정 -> `UNSTABLE_POSE`

1. 캡처 중 화면 밖으로 일부 이탈하거나 옆으로 크게 돌아선다.
2. 어깨/골반 일부가 프레임 밖으로 나가게 하거나 랜드마크 검출이 불안정해지게 만든다.
3. `Reject 코드=UNSTABLE_POSE` 확인.
4. `로그 내보내기`.

기대 근거:

- UI: `Gate 상태=reject`, `Reject 코드=UNSTABLE_POSE`
- 이벤트: `POSE_RESULT_MISSING` 또는 `GATE_REJECTED` (`rejectCode=UNSTABLE_POSE`)

## 4) 브라우저 매트릭스 최소 수행 순서

- Chrome: 시나리오 1, 2, 3, 4 모두 수행
- Edge: 시나리오 1 최소 1회 수행(스모크)

시간이 허용되면 Edge에서도 시나리오 2~4를 추가 수행한다.

## 5) 로그 요약 확인 명령

```bash
node webcam-baseline/summarize-log.mjs docs/archive/day2-2026-02-27/logs/<로그파일>.json
```

상세 확인이 필요하면:

```bash
node webcam-baseline/summarize-log.mjs docs/archive/day2-2026-02-27/logs/<로그파일>.json --show-stalls
```

각 로그에서 확인할 핵심 라인:

- `gate events(rejected/passed/trigger/handlerFail)`
- `reject counts(LOW_LIGHT/MOTION_BLUR/UNSTABLE_POSE)`
- `latest gate(status/reject/stable)`
- `pose init(started/ready/failed) + missing result`

## 6) 실행 체크리스트 (복붙해서 사용)

- [ ] Chrome에서 Pose 초기화 `ready` 확인
- [ ] Edge에서 Pose 초기화 `ready` 확인
- [ ] Chrome 시나리오1: `GATE_PASSED` + `TRIGGER_FIRED` 확보
- [ ] Chrome 시나리오2: `LOW_LIGHT` 확보
- [ ] Chrome 시나리오3: `MOTION_BLUR` 확보
- [ ] Chrome 시나리오4: `UNSTABLE_POSE` 확보
- [ ] Edge 시나리오1: gate pass 스모크 확보
- [ ] 로그 파일 5건 이상 `docs/archive/day2-2026-02-27/logs/` 저장
- [ ] 요약 명령 실행 결과에서 이상치(초기화 실패, trigger handler 실패) 없음 확인

## 7) 공유 포맷 (저한테 전달할 때)

아래 형식으로 보내주면 내가 `task/history/checklist` 최종 마감까지 바로 반영한다.

1. 로그 파일명 목록(Chrome/Edge 구분)
2. 각 파일 요약 출력의 상단 15~20줄
3. 실패 코드 3종과 pass+trigger가 어느 파일에서 확인됐는지 한 줄 매핑
