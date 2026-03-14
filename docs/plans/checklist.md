# E2 상세 점검 체크리스트

## 1. 대상 작업

- 기준 문서: `docs/plans/plan.md`
- 점검 대상: `E2 실패 프레임 차단과 품질 게이트 구축`

## 2. E2-00 E1 harness 구조 및 E2 입력 신뢰도 정리

### 훅/컴포넌트 분리

- [ ] `useVisionHarness()` 커스텀 훅이 카메라/포즈/루프 상태를 관리한다.
- [ ] `useVisionHarness()`에서 startHarness/stopHarness/cleanup이 동작한다.
- [ ] `OverlayRenderer` 컴포넌트가 canvas 동기화와 skeleton draw를 수행한다.
- [ ] `OverlayRenderer`의 overlay on/off 토글이 기존과 동일하게 동작한다.
- [ ] `TaskLogExporter` 컴포넌트가 로그 저장 UI/로직을 담당한다.
- [ ] `page.js` 행수가 1000행 이하로 축소된다.

### 버그/방어 보강

- [ ] `events` 배열이 500건 상한으로 제한된다.
- [ ] `createAbortError`가 `lib/vision/errors.js`로 통합되어 중복이 제거된다.
- [ ] `attachStreamToVideo`의 `readyState` 분기가 비동기로 통일된다.
- [ ] `requestCameraStream()`의 `usingFallback`/`gradeCap` provenance가 actual resolution 기준으로 고정된다.
- [ ] 1순위 ideal 요청이 낮은 actual resolution으로 반환돼도 `gradeCap` 오판정이 발생하지 않는다.
- [ ] `enumerateDevices()` 결과가 `0|unknown`이어도 `getUserMedia()` 첫 시도가 진행된다.
- [ ] Pose init에서 GPU 실패 시 CPU fallback이 1회 시도된다.
- [ ] pause 구간 제외 active FPS 지표가 기록된다.
- [ ] segmentation mask freshness/dimensions가 contract로 노출된다.

### 기존 기능 보존 검증

- [ ] 카메라 시작/중지가 정상 동작한다.
- [ ] overlay on/off 토글이 정상 동작한다.
- [ ] LITE_LIVE/LITE_MEASURE 모드 전환이 정상 동작한다.
- [ ] 세션 복구/재시작이 정상 동작한다.
- [ ] 페이지 이탈 시 cleanup이 정상 동작한다.
- [ ] 로그 저장이 정상 동작한다.
- [ ] `npm run build` 컴파일이 통과한다.

## 3. E2-01 QualityGate 모듈 설계 및 판정 계약

- [ ] `autofit/frontend/lib/vision/quality-gate.js` 모듈이 생성되어 있다.
- [ ] `QualityGateInput` 계약이 정의되어 있다 (`rawLandmarks`, `filteredLandmarks`, `segmentationMask`, `maskTimestampMs`, `segmentationMaskWidth`, `segmentationMaskHeight`, `videoElement`, `videoWidth`, `videoHeight`, `gradeCap`, `frameTimestampMs`, `frameAgeMs`).
- [ ] 오클루전은 raw visibility/presence, 프레이밍/기하는 filtered 좌표를 사용한다는 규칙이 문서화되어 있다.
- [ ] `QualityGateVerdict` 계약이 정의되어 있다 (`passed`, `grade`, `gradeCap`, `gateState`, `rejectReasons`, `warnings`, `recommendedAction`, `checks`, `confidence`, `stablePassCount`, `consecutiveRejectCount`, `userInputRecommended`, `timestampMs`).
- [ ] reject 코드 상수가 정의되어 있다 (`RESOLUTION_REJECT`, `SEVERE_OCCLUSION`, `STRONG_BACKLIGHT`, `OUT_OF_FRAME`, `MULTI_PERSON_DETECTED`).
- [ ] warning 코드 상수가 정의되어 있다 (`PARTIAL_OCCLUSION`, `WEAK_BACKLIGHT`, `FRAMING_SUBOPTIMAL`).
- [ ] 판정 우선순위가 `resolution -> occlusion -> backlight -> framing -> multiPerson`으로 고정되어 있다.
- [ ] Track W grade lattice(`standard > estimate > reject`)가 고정되어 있다.
- [ ] warning downgrade table과 hard reject 우선 규칙이 고정되어 있다.
- [ ] confidence formula가 고정되어 있다.
- [ ] `stablePassCount >= 10`, stale 판정, 반복 실패 3회 -> `user_input` 유도 규칙이 고정되어 있다.

## 4. E2-02 해상도 기반 accuracy_grade 상한 적용

- [ ] `checkResolution(gradeCap)` 판정 함수가 구현되어 있다.
- [ ] `gradeCap`이 requested profile이 아니라 actual resolution provenance 기준으로 사용된다.
- [ ] `>= 1280x720`에서 `standard` 등급이 반환된다.
- [ ] `640x480 ~ 1279x719`에서 `estimate` 상한이 적용된다.
- [ ] `< 640x480`에서 `reject`가 반환되고 `RESOLUTION_REJECT` 코드가 설정된다.
- [ ] `reject` 시 후속 판정이 생략된다.

## 5. E2-03 랜드마크 오클루전 판정

- [ ] 핵심 랜드마크 8개(어깨 11,12 / 엉덩이 23,24 / 무릎 25,26 / 발목 27,28)가 정의되어 있다.
- [ ] `checkOcclusion(rawLandmarks)` 판정 함수가 구현되어 있다.
- [ ] `visibility >= 0.5`이면 정상 판정된다.
- [ ] `0.3 <= visibility < 0.5`이면 `PARTIAL_OCCLUSION` 경고가 발생한다.
- [ ] `visibility < 0.3`인 핵심 점이 4개 이상이면 `SEVERE_OCCLUSION` reject가 발생한다.
- [ ] `visibleCoreCount`, `requiredCoreCount`가 판정 결과에 포함된다.

## 6. E2-04 역광 판정

- [ ] `checkBacklight(videoElement, filteredLandmarks, segmentationMask)` 판정 함수가 구현되어 있다.
- [ ] 얼굴 ROI(landmark 0~10)의 전경 luma가 계산된다.
- [ ] 배경 luma가 계산된다.
- [ ] luma ratio `>= 0.6`이면 정상 판정된다.
- [ ] luma ratio `0.4 ~ 0.6`이면 `WEAK_BACKLIGHT` 경고가 발생한다.
- [ ] luma ratio `< 0.4`이면 `STRONG_BACKLIGHT` reject가 발생한다.
- [ ] luma 갱신 주기가 1Hz로 제한된다.
- [ ] segmentation mask 미가용 시 fallback이 동작한다.
- [ ] segmentation mask stale 시 fallback과 `maskFresh=false` 구분이 동작한다.

## 7. E2-05 프레이밍 판정

- [ ] `checkFraming(filteredLandmarks, videoWidth, videoHeight)` 판정 함수가 구현되어 있다.
- [ ] 수직 커버리지(머리~발)가 계산된다.
- [ ] 수직 커버리지 `< 40%` 또는 `> 98%`이면 `OUT_OF_FRAME` reject가 발생한다.
- [ ] 핵심 랜드마크 3개 이상 프레임 이탈 시 `OUT_OF_FRAME` reject가 발생한다.
- [ ] 수직 커버리지 `40~60%` 또는 `95~98%`이면 `FRAMING_SUBOPTIMAL` 경고가 발생한다.
- [ ] 수평 중심이 `0.2 ~ 0.8` 범위인지 확인된다.

## 8. E2-06 다중 인원 감지

- [ ] `checkMultiPerson(normalizedLandmarks, segmentationMask)` 판정 함수가 구현되어 있다.
- [ ] segmentation mask 기반 connected component 분석이 구현되어 있다.
- [ ] 작은 fragment/noise를 제거하는 min area threshold 또는 morphology가 적용된다.
- [ ] 2인 감지 시 `MULTI_PERSON_DETECTED` reject + `single_person_only` 액션이 발생한다.
- [ ] 3인 이상 감지 시 `pauseSuggested=true`와 안내 메시지 정책이 연결된다.
- [ ] 감지 결과에 `detectedCount`, `method`, `pauseSuggested`가 포함된다.

## 9. E2-07 QualityGate 통합 및 harness 연동

### 통합 판정

- [ ] `evaluateFrame(input)` 통합 함수가 모든 개별 판정을 순서대로 실행한다.
- [ ] 최초 reject 발생 시 후속 판정이 선택적으로 생략된다.
- [ ] 최종 grade가 `min(gradeCap, 개별 판정 grade)`로 결정된다.
- [ ] confidence가 개별 판정 결과 기반으로 계산된다.
- [ ] `reduceQualityGateState(previous, verdict)`가 hysteresis와 repeated-fail 규칙을 관리한다.
- [ ] `stablePassCount >= 10`일 때만 `pass|warn` 상태로 진입한다.
- [ ] 최신 verdict가 stale 조건을 만족하면 `stale` 상태로 전이한다.
- [ ] reject 전이 3회 시 `userInputRecommended=true`가 기록된다.

### harness 연동

- [ ] 추론 루프의 `onFrame`에서 `evaluateFrame`이 호출된다.
- [ ] 품질 판정 결과가 상태 카드에 표시된다 (pass/fail, reject 사유, 경고).
- [ ] reject 시 overlay에 시각적 힌트(빨간색 테두리)가 표시된다.
- [ ] 경고 시 overlay에 시각적 힌트(노란색 테두리)가 표시된다.
- [ ] 판정 이벤트가 이벤트 로그에 기록된다.
- [ ] 판정 이벤트 기록 주기가 1Hz로 제한된다.
- [ ] reject/state change/user_input recommendation 시에는 즉시 기록된다.
- [ ] `QUALITY_GATE_STATE_CHANGED` 이벤트가 기록된다.
- [ ] `QUALITY_GATE_USER_INPUT_RECOMMENDED` 이벤트가 기록된다.

### TASK 로그

- [ ] TASK 로그 payload에 `qualityGate` 블록이 포함된다.
- [ ] `qualityGate.state`에 현재 gate 상태가 기록된다.
- [ ] `qualityGate.lastVerdict`에 마지막 판정 결과가 기록된다.
- [ ] `qualityGate.verdictHistory`에 최근 30초간 판정 요약이 기록된다.
- [ ] `qualityGate.transitionHistory`에 최근 상태 전이 요약이 기록된다.
- [ ] `qualityGate.userInputRecommendationCount`가 기록된다.

### 실측 로그 검증

- [ ] 시나리오 A(정상 통과): `QUALITY_GATE_EVALUATED(passed=true, grade=standard/estimate)` 확인
- [ ] 시나리오 B(오클루전 reject): `SEVERE_OCCLUSION` reject 확인
- [ ] 시나리오 C(역광 reject): `STRONG_BACKLIGHT` reject 확인
- [ ] 시나리오 D(프레이밍 reject): `OUT_OF_FRAME` reject 확인
- [ ] 시나리오 E(다중 인원): `MULTI_PERSON_DETECTED` reject 확인
- [ ] 시나리오 F(경고 + 등급 하향): `passed=true` + `warnings` + grade 하향 확인
- [ ] 시나리오 G(반복 실패 -> user_input): `QUALITY_GATE_USER_INPUT_RECOMMENDED` 확인
- [ ] `docs/logs/E2-GATE-A.json` ~ `docs/logs/E2-GATE-G.json`에서 판정 이벤트와 state 전이가 확인된다.

## 10. 완료 체크

- [ ] `evaluateFrame`이 per-frame contract 입력으로 `QualityGateVerdict`를 산출한다.
- [ ] 해상도별 등급 상한이 적용된다.
- [ ] 심한 오클루전 시 측정이 차단된다.
- [ ] 강한 역광 시 측정이 차단된다.
- [ ] 프레이밍 부적절 시 측정이 차단된다.
- [ ] 다중 인원 시 측정이 차단된다.
- [ ] 경고 조건에서 등급 하향이 적용된다.
- [ ] QualityGate 반복 실패 3회 시 `user_input` 유도 상태가 기록된다.
- [ ] `/vision-bootstrap`에서 품질 판정이 실시간 표시된다.
- [ ] E1 기능(카메라, 루프, overlay, 복구)이 구조 정리 후에도 동작한다.
- [ ] `npm run build` 컴파일이 통과한다.
