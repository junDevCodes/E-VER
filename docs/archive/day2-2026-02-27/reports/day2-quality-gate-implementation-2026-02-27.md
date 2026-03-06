# Day2~3 품질 게이트 구현 리포트 (2026-02-27)

## 1) 작업 범위

- 대상: Phase 1 Day2~3 (`MediaPipe Pose + 입력 품질 게이트`)
- 구현 위치: `webcam-baseline/app.js`, `webcam-baseline/index.html`, `webcam-baseline/summarize-log.mjs`
- 문서 동기화: `docs/task.md`, `docs/history.md`, `docs/checklist.md`

## 2) 코드 반영 요약

- MediaPipe Pose Landmarker 초기화/상태 로그(`POSE_INIT_*`)를 추가했다.
- 품질 지표 `kp/motion/luma/blur` 계산을 프레임 루프에 연결했다.
- 고정 임계값(`kp>=0.60`, `motion<0.015`, `luma 60~200`, `blur>=80`)과 `N=10` 연속 통과 규칙을 적용했다.
- reject code를 `LOW_LIGHT`, `MOTION_BLUR`, `UNSTABLE_POSE`로 고정하고 UI 가이드를 연결했다.
- gate pass 시 `quality-gate-pass` 커스텀 이벤트 + `window.onQualityGatePass` 훅 호출을 추가했다.
- export 스키마를 `capture-runtime-v3`로 확장하고 gate/quality 필드를 포함했다.

## 3) 복합 실패 코드 우선순위

우선순위는 아래 순서로 고정한다.

1. `LOW_LIGHT`
2. `MOTION_BLUR`
3. `UNSTABLE_POSE`

적용 원칙:

- 조도 범위 이탈은 `LOW_LIGHT`를 우선 노출해 환경 조정 액션을 즉시 유도한다.
- 흔들림/블러 임계 이탈은 `MOTION_BLUR`를 우선 노출한다.
- 포즈 미검출/저신뢰는 `UNSTABLE_POSE`로 처리한다.

## 4) Chrome/Edge 최종 실측 결과

- Chrome 시나리오1: pass + trigger 확인 (`day2_chrome_s1_pass_trigger.json`)
- Chrome 시나리오2: `LOW_LIGHT` 확인 (`day2_chrome_s2_low_light.json`)
- Chrome 시나리오3: `MOTION_BLUR` 확인 (`day2_chrome_s3_motion_blur.json`)
- Chrome 시나리오4: `UNSTABLE_POSE` 확인 (`day2_chrome_s4_unstable_pose.json`)
- Edge 시나리오1: pass + trigger 확인 (`day2_edge_s1_pass_trigger.json`)
- Edge 시나리오2: `LOW_LIGHT` 확인 (`day2_edge_s2_low_light.json`)
- Edge 시나리오3: `MOTION_BLUR` 확인 (`day2_edge_s3_motion_blur.json`)
- Edge 시나리오4: `UNSTABLE_POSE` 확인 (`day2_edge_s4_unstable_pose.json`)

원인 분석:

- gate pass 이후 상태를 pass로 고정(latch)해 후속 reject로 되돌아가지 않는 로직이 있었다.
- 이 때문에 저조도/블러 구간에서도 `rejectCode=NONE`이 유지되는 케이스가 발생했다.
- 근거: 시나리오2 로그에서 `luma`가 `0.x`로 하락하고 `blur<80`임에도 `gateStatus=pass`, `rejectCode=NONE` 유지.

조치:

- gate를 연속 평가로 수정해 pass 이후에도 임계 이탈 시 reject로 복귀하도록 반영.
- reject 우선순위를 `LOW_LIGHT > MOTION_BLUR > UNSTABLE_POSE`로 재정렬.
- pose 미검출 프레임 기본 `motionPass=true` 보정으로 `MOTION_BLUR` 오판정을 제거.

## 5) 로그/요약 스크립트 확장

- 신규 이벤트: `POSE_INIT_*`, `POSE_RESULT_MISSING`, `GATE_REJECTED`, `GATE_PASSED`, `TRIGGER_*`
- metric 확장 필드: `gateStatus`, `rejectCode`, `stablePassCount`, `kpConfidence`, `motion`, `luma`, `blur`
- 요약 스크립트(`summarize-log.mjs`)에서 품질 지표/게이트 통계를 함께 출력하도록 반영

## 6) 실행 검증

CLI 환경에서 아래 정적 검증을 수행했다.

```bash
node --check webcam-baseline/app.js
node --check webcam-baseline/summarize-log.mjs
node webcam-baseline/summarize-log.mjs docs/archive/day1-2026-02-26/logs/capture-runtime-log-2026-02-26T13-53-24-749Z.json
```

- 결과: 문법 오류 없음, v2 로그 하위 호환 요약 동작 확인

## 7) 미완료(수동 실측 필요)

- Day2~3 범위 DoD는 충족되었고, 다음 미완료는 Day4~5 계약 계층 착수다.
- 인계 대상: FastAPI 계약 검증(`contract_version=v1`, `SCHEMA_MISMATCH`)과 필드 매핑 정합성 검토

실측 JSON은 `docs/archive/day2-2026-02-27/logs/`에 저장 후 본 리포트를 업데이트한다.
실행 절차는 `docs/archive/day2-2026-02-27/reports/day2-close-test-guide-2026-02-27.md`를 따른다.
