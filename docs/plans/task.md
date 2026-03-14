# E2 상세 작업 계획서

## 1. 대상 작업

- 기준 문서: `docs/plans/plan.md`
- 상세화 대상: `E2 실패 프레임 차단과 품질 게이트 구축`
- 목적: 오클루전, 역광, 프레이밍, 다중 인원, 해상도 등 품질 실패 조건을 측정 전 단계에서 차단하고 해상도별 `accuracy_grade` 상한을 적용한다.

## 2. 범위

### 포함

- E1 harness 구조 정리 (E2 선행 조건)
- QualityGate 모듈 설계 및 per-frame 판정 계약
- 해상도 기반 `accuracy_grade` 상한 적용 (`standard/estimate/reject`)
- 랜드마크 오클루전 판정 (visibility 기반)
- 역광 판정 (segmentation mask + luma 기반, 약한/강한 분류)
- 프레이밍 판정 (피사체 위치/크기 적절성)
- 다중 인원 감지 및 차단
- `/vision-bootstrap` harness에 품질 판정 UI/이벤트 연동

### 제외

- PersonLock 연속성 추적 (E4 범위)
- BodyMeasurement 계산 (E3 범위)
- BodyShapeProfile 계산 (E4 범위)
- API 전송 (E5 범위)
- 모션 블러 판정 (현재 Track W webcam 정지 자세 기준이므로 우선순위 밖)

## 3. 선행 조건

- `E1 웹캠 초기화 및 포즈 랜드마크 루프 안정화` 완료
- per-frame contract `E1_FRAME_V2` (`rawLandmarks`, `filteredLandmarks`, `segmentationMask`, `filterSummary`) 안정화 완료
- 해상도별 `gradeCap` 계산이 `camera.js`에서 제공되며, E2-00에서 actual resolution 기준 provenance를 다시 고정한다
- 요구사항 기준: `docs/REQUIREMENTS_SPECIFICATION.md` (FR-001-07, FR-001-11, FR-001-13, FR-001-14, NFR-002-05)
- E1 코드리뷰 후속 보강 범위(`camera ladder semantic drift`, `GPU 단일 delegate`, `pause 포함 FPS`, `mask retention`)를 E2 선행 작업으로 흡수한다

## 4. 참조 자산

- `frontend/src/ar/QualityGate.ts`, `contract_api/contracts.py`는 설계 문서상의 historical reference지만 현재 repo에는 존재하지 않는다. 따라서 E2 구현의 1차 기준은 아래 실제 존재 자산으로 고정한다.
- `docs/REQUIREMENTS_SPECIFICATION.md`: FR-001-07(오클루전 3-tier visibility), FR-001-11(Person Lock 책임 경계), FR-001-13(3+인 일시정지), FR-001-14(역광 luma ratio), NFR-002-05(반복 실패 3회 시 수동 입력 유도)
- `docs/archive/recovered-baseline/day2-2026-02-27/reports/day2-quality-gate-implementation-2026-02-27.md`: baseline 품질 게이트 reject 우선순위와 연속 평가 원칙
- `docs/archive/recovered-baseline/day2-2026-02-27/reports/day2-close-test-guide-2026-02-27.md`: `stableFrames` 기반 pass 진입 검증 절차
- `docs/WEBAR_ARCHITECTURE.md`: Person Lock / QualityGate / Measurement 책임 경계와 계약 연결 맥락

## 5. 세부 작업 단위

### E2-00. E1 harness 구조 및 E2 입력 신뢰도 정리 (E2 선행 조건)

- 배경: E1에서 `vision-bootstrap/page.js`가 2032행 monolith로 성장했고, 코드리뷰에서 `camera gradeCap provenance`, `GPU 단일 delegate`, `pause 포함 FPS`, `mask retention` 이슈가 추가로 식별됐다. E2에서 품질 판정 UI/로직을 얹기 전에 구조 분리와 입력 신뢰도 보강이 함께 선행되어야 한다.
- 목표: page.js를 커스텀 훅과 독립 컴포넌트로 분해하고, E2 QualityGate 입력으로 사용할 camera/pose/runtime metadata의 신뢰도를 고정한다.
- 구현 항목:
  - `useVisionHarness()` 커스텀 훅 추출: 카메라/포즈/루프 상태 관리, startHarness/stopHarness/cleanup, stream monitor, recovery 로직을 훅으로 이동
  - `OverlayRenderer` 컴포넌트 분리: canvas 동기화, skeleton draw, overlay 토글, overlay 이벤트를 독립 컴포넌트로 분리 (E2 품질 판정 시각 피드백을 같은 레이어에 추가하기 위한 준비)
  - `TaskLogExporter` 컴포넌트 분리: 로그 저장 UI/로직을 독립 컴포넌트로 분리
  - `events` 배열 상한 추가: 최대 500건으로 제한하고 초과 시 tail trim
  - `createAbortError` 중복 제거: `pose-lite-session.js`와 `page.js`의 동일 유틸을 `lib/vision/errors.js`로 통합
  - `attachStreamToVideo` race condition 방어: `readyState >= HAVE_METADATA` 분기에서 비동기 호출로 통일
  - `requestCameraStream()` ladder semantic hardening: ideal 요청이 낮은 actual resolution으로 만족돼도 `usingFallback=false`/`gradeCap=standard`로 오판정되지 않도록 actual-resolution 기준 provenance를 고정한다.
  - `enumerateDevices()` 사전 점검 완화: `videoInputCount=0|unknown`이어도 `getUserMedia()` 첫 시도는 진행하고, device count는 advisory 정보로만 사용한다.
  - Pose init delegate fallback: GPU delegate 실패 시 CPU delegate로 1회 재시도 후 최종 실패 판정한다.
  - pause 제외 성능 지표 추가: `activeElapsedMs`, `activeAverageFps`를 도입해 hidden 탭 pause가 FPS pass/fail에 섞이지 않게 한다.
  - segmentation mask freshness/retention 정책 추가: `maskTimestampMs`, `maskDimensions`, `frameAgeMs`를 노출하고, 장기 보관 버퍼에는 raw mask retention을 최소화한다.
- 산출물:
  - `autofit/frontend/lib/vision/errors.js` (공용 에러 유틸)
  - `autofit/frontend/app/vision-bootstrap/hooks/useVisionHarness.js`
  - `autofit/frontend/app/vision-bootstrap/components/OverlayRenderer.js`
  - `autofit/frontend/app/vision-bootstrap/components/TaskLogExporter.js`
  - `camera.js` actual-resolution provenance 보강 (`usingFallback`, `gradeCap`, optional `profileSatisfied|actualProfileId` equivalent contract)
  - `pose-lite-session.js` active FPS / mask freshness metadata
  - page.js 행수 1000행 이하로 축소
- 검증 기준:
  - 기존 E1 실측 시나리오(카메라 시작/중지, overlay on/off, 필터 모드 전환, 복구, 페이지 이탈)가 분리 후에도 동일하게 동작
  - 1순위 ideal 요청이 낮은 actual resolution으로 반환돼도 `gradeCap`과 `usingFallback`가 actual resolution 기준으로 기록된다
  - GPU delegate 실패 환경에서 CPU fallback 후 동일 이벤트 계약이 유지된다
  - hidden 탭 pause/resume 이후 active FPS가 불필요하게 하락하지 않는다
  - `npm run build` 컴파일 통과

### E2-01. QualityGate 모듈 설계 및 판정 계약

- 목표: per-frame 품질 판정의 입력/출력 계약과 판정 파이프라인 구조를 고정한다.
- 구현 항목:
  - `autofit/frontend/lib/vision/quality-gate.js` 모듈 생성
  - `QualityGateInput` 계약 정의: E1 frame contract에서 추출하는 입력 필드
    - `rawLandmarks`: raw landmark 배열 (visibility/presence source of truth)
    - `filteredLandmarks`: filtered landmark 배열 (geometry source of truth)
    - `segmentationMask`: segmentation mask 객체 (또는 null)
    - `maskTimestampMs`, `segmentationMaskWidth`, `segmentationMaskHeight`
    - `videoElement`: 현재 비디오 엘리먼트 (luma 계산용)
    - `videoWidth`, `videoHeight`
    - `gradeCap`: 해상도 기반 등급 상한 (`standard/estimate/reject`)
    - `frameTimestampMs`: 프레임 타임스탬프
    - `frameAgeMs`: 최신 frame freshness
    - 입력 사용 규칙:
      - 오클루전은 raw visibility/presence를 사용한다.
      - 프레이밍/기하 계산은 filtered 좌표를 사용한다.
      - segmentation mask가 stale/missing이면 판정 함수가 fallback 또는 `not_evaluated`를 명시한다.
  - `QualityGateVerdict` 계약 정의: per-frame 품질 판정 결과
    - `passed`: boolean (측정 파이프라인 진입 허용 여부)
    - `grade`: `standard | estimate | reject` (최종 등급)
    - `gradeCap`: 해상도 기반 상한 (입력 그대로 전달)
    - `gateState`: `pending | pass | warn | reject | stale | paused`
    - `rejectReasons`: `string[]` (reject 사유 코드 목록)
    - `warnings`: `string[]` (경고 사유 목록, 측정은 허용하되 등급 하향)
    - `recommendedAction`: `none | adjust_lighting | recenter_body | single_person_only | prompt_user_input | pause_measurement`
    - `checks`: 개별 판정 결과 객체
      - `resolution`: `{ passed, grade, gradeCap }`
      - `occlusion`: `{ passed, severity, visibleCoreCount, requiredCoreCount, recommendedGrade }`
      - `backlight`: `{ passed, severity, lumaRatio, recommendedGrade }`
      - `framing`: `{ passed, reason, boundingBox, recommendedGrade }`
      - `multiPerson`: `{ passed, detectedCount, method, pauseSuggested }`
    - `confidence`: 0~1 종합 신뢰도
    - `stablePassCount`: 연속 안정 통과 프레임 수
    - `consecutiveRejectCount`: 연속/반복 reject 누적 수
    - `userInputRecommended`: boolean (`QualityGate` 반복 실패 3회 기준)
    - `timestampMs`: 판정 시점
  - 판정 우선순위 정의: `resolution -> occlusion -> backlight -> framing -> multiPerson`
  - Track W grade lattice 고정: `standard > estimate > reject`
  - grade downgrade table 고정:
    - `gradeCap=standard`에서 `PARTIAL_OCCLUSION`, `WEAK_BACKLIGHT`, `FRAMING_SUBOPTIMAL`은 최종 grade를 최대 `estimate`까지 낮출 수 있다.
    - hard reject(`RESOLUTION_REJECT`, `SEVERE_OCCLUSION`, `STRONG_BACKLIGHT`, `OUT_OF_FRAME`, `MULTI_PERSON_DETECTED`)는 항상 `reject`다.
    - warning이 여러 개여도 Track W 최종 grade는 `estimate` 아래로 내려가지 않고, hard reject가 있으면 즉시 `reject`다.
  - confidence formula 고정: base `1.0`에서 check별 penalty를 차감하고 `0~1` clamp 한다.
  - `QualityGateState` 계약 정의:
    - `stablePassCount >= 10`일 때 `pass|warn` 진입
    - hard reject는 즉시 `reject` 전이
    - `frameAgeMs > 500` 또는 최신 verdict가 `1000ms` 이상 갱신되지 않으면 `stale`
    - reject 전이가 3회 누적되면 `userInputRecommended=true`, `recommendedAction=prompt_user_input`
  - reject 코드 상수 정의: `RESOLUTION_REJECT`, `SEVERE_OCCLUSION`, `STRONG_BACKLIGHT`, `OUT_OF_FRAME`, `MULTI_PERSON_DETECTED`
  - warning 코드 상수 정의: `PARTIAL_OCCLUSION`, `WEAK_BACKLIGHT`, `FRAMING_SUBOPTIMAL`
- 산출물:
  - `autofit/frontend/lib/vision/quality-gate.js` (모듈 + 계약 + 상수)
  - QualityGateVerdict 계약 문서화
  - 판정 우선순위 순서 문서
  - boundary fixture matrix (경계값 샘플: visibility 0.3/0.5, luma ratio 0.4/0.6, vertical coverage 0.4/0.6/0.95/0.98)
- 검증 기준:
  - 모듈 import/export가 정상 동작
  - 판정 결과 객체가 계약 형식을 충족
  - `npm run build` 컴파일 통과

### E2-02. 해상도 기반 accuracy_grade 상한 적용

- 목표: E1-02에서 계산한 `gradeCap`을 QualityGate 최상위 필터로 통합하고, `reject` 판정 시 측정 경로를 차단한다.
- 구현 항목:
  - `checkResolution(gradeCap)` 판정 함수 구현
  - `gradeCap` 입력은 requested profile이 아니라 actual resolution provenance 기준으로 사용한다.
  - `standard`: `>= 1280x720` — 측정 허용, 등급 제한 없음
  - `estimate`: `640x480 ~ 1279x719` — 측정 허용, 등급 상한 `estimate`
  - `reject`: `< 640x480` — 측정 차단, `RESOLUTION_REJECT` 코드, `user_input` 유도
  - QualityGate 파이프라인의 첫 번째 판정으로 배치 (resolution reject 시 후속 판정 생략)
- 산출물:
  - `checkResolution` 구현 및 단위 테스트
  - 판정 기준 표 (해상도 -> grade -> 허용 여부)
- 이벤트 계약:
  - `QUALITY_GATE_RESOLUTION_CHECK`: `gradeCap`, `passed`, `grade`, `reason`

### E2-03. 랜드마크 오클루전 판정

- 목표: 핵심 랜드마크의 visibility 기반으로 오클루전 심각도를 판정하고, 심한 오클루전 시 측정을 차단한다.
- 구현 항목:
  - 핵심 랜드마크 정의 (측정에 필수적인 랜드마크)
    - 어깨: landmark 11, 12
    - 엉덩이: landmark 23, 24
    - 무릎: landmark 25, 26
    - 발목: landmark 27, 28
    - 총 8개 핵심 점
  - `checkOcclusion(rawLandmarks)` 판정 함수 구현
  - raw visibility/presence를 기준으로 판정하고, filtered 좌표는 표시/후속 계산용으로만 사용
  - 3-tier visibility policy (FR-001-07 기준):
    - `visibility >= 0.5`: 정상 — 현재 값 사용
    - `0.3 <= visibility < 0.5`: 부분 오클루전 — 경고(`PARTIAL_OCCLUSION`), 측정 허용하되 confidence 감점
    - `visibility < 0.3`: 심한 오클루전 — 핵심 점 4개 이상 해당 시 reject(`SEVERE_OCCLUSION`)
  - `visibleCoreCount`, `requiredCoreCount` 집계
- 산출물:
  - `checkOcclusion` 구현
  - 핵심 랜드마크 목록 상수
  - 오클루전 판정 기준 표
- 이벤트 계약:
  - `QUALITY_GATE_OCCLUSION_CHECK`: `passed`, `severity` (`none/partial/severe`), `visibleCoreCount`, `requiredCoreCount`, `coreVisibilities`

### E2-04. 역광 판정

- 목표: segmentation mask와 비디오 프레임의 luma 정보로 역광을 판정하고, 강한 역광 시 측정을 차단한다.
- 구현 항목:
  - `checkBacklight(videoElement, filteredLandmarks, segmentationMask)` 판정 함수 구현
  - 판정 방식:
    - 얼굴 ROI 추출: landmark 0~10(얼굴)의 bounding box 기준
    - 전경 luma: 얼굴 ROI 영역의 평균 밝기
    - 배경 luma: 얼굴 ROI 외 영역의 평균 밝기 (segmentation mask 활용 가능 시)
    - luma ratio = 전경 / 배경
  - FR-001-14 기준 분류:
    - `ratio >= 0.6`: 정상 — 판정 통과
    - `0.4 <= ratio < 0.6`: 약한 역광 — 경고(`WEAK_BACKLIGHT`), 측정 허용, 등급 한 단계 하향
    - `ratio < 0.4`: 강한 역광 — reject(`STRONG_BACKLIGHT`), 측정 차단
  - luma 갱신 주기: 1Hz (매 프레임이 아닌 1초 간격으로 계산해 성능 보호)
  - segmentation mask stale/missing 시: landmark 기반 전경 영역 추정으로 fallback하고 `maskFresh=false`를 함께 기록
- 산출물:
  - `checkBacklight` 구현
  - luma 계산 유틸 (`extractLuma`, `computeRoiLuma`)
  - 역광 판정 기준 표
- 이벤트 계약:
  - `QUALITY_GATE_BACKLIGHT_CHECK`: `passed`, `severity` (`none/weak/strong`), `lumaRatio`, `foregroundLuma`, `backgroundLuma`

### E2-05. 프레이밍 판정

- 목표: 피사체가 측정에 적합한 위치와 크기로 프레임 안에 있는지 판정한다.
- 구현 항목:
  - `checkFraming(filteredLandmarks, videoWidth, videoHeight)` 판정 함수 구현
  - 판정 기준:
    - 랜드마크 bounding box를 normalized 좌표(0~1)로 계산
    - 수직 커버리지: 머리(landmark 0) ~ 발(landmark 27,28) 높이가 프레임의 60~95% 차지
    - 수평 중심: bounding box 중심 x가 0.2~0.8 범위
    - 프레임 이탈: 핵심 랜드마크(어깨~발목)가 normalized 좌표 0.02~0.98 범위 밖이면 이탈
  - reject 조건:
    - 수직 커버리지 < 40% (너무 멀음) 또는 > 98% (너무 가까움): `OUT_OF_FRAME`
    - 핵심 랜드마크 3개 이상 프레임 이탈: `OUT_OF_FRAME`
  - warning 조건:
    - 수직 커버리지 40~60% 또는 95~98%: `FRAMING_SUBOPTIMAL`
    - 수평 중심이 0.2~0.3 또는 0.7~0.8 범위: `FRAMING_SUBOPTIMAL`
- 산출물:
  - `checkFraming` 구현
  - 프레이밍 판정 기준 표
- 이벤트 계약:
  - `QUALITY_GATE_FRAMING_CHECK`: `passed`, `reason` (`ok/too_far/too_close/out_of_frame/off_center`), `verticalCoverage`, `horizontalCenter`, `boundingBox`

### E2-06. 다중 인원 감지

- 목표: 측정 대상 외 추가 인원이 감지되면 측정을 차단한다.
- 구현 항목:
  - `checkMultiPerson(normalizedLandmarks, segmentationMask)` 판정 함수 구현
  - 현재 Pose Lite 설정이 `numPoses=1`이므로 직접적인 다중 인원 감지가 제한됨
  - 대안 판정 방식:
    - segmentation mask 기반: mask에서 분리된 body-size 연결 영역(connected component)을 집계한다.
    - 작은 fragment/noise는 morphology + min area threshold로 제거한다.
    - landmark confidence 급락 패턴은 보조 신호로만 사용하고, 단독 결정 근거로 쓰지 않는다.
  - PersonLock(E4) 이전 임시 정책을 고정한다:
    - `detectedCount=1`: 통과
    - `detectedCount=2`: `MULTI_PERSON_DETECTED` reject + `recommendedAction=single_person_only`
    - `detectedCount>=3`: reject 유지 + `pauseSuggested=true` + FR-001-13 안내 메시지 표시
  - FR-001-11(Person Lock 연속 추적) 충족은 E4 범위이며, E2는 감지/차단만 담당한다.
  - reject 코드: `MULTI_PERSON_DETECTED`
  - 참고: PersonLock(IoU 기반 연속 추적)은 E4 범위로, E2에서는 감지/차단만 담당
- 산출물:
  - `checkMultiPerson` 구현
  - connected component 분석 유틸 (segmentation mask 기반)
- 이벤트 계약:
  - `QUALITY_GATE_MULTI_PERSON_CHECK`: `passed`, `detectedCount`, `method` (`segmentation_component/confidence_pattern`), `pauseSuggested`

### E2-07. QualityGate 통합 및 `/vision-bootstrap` 연동

- 목표: 개별 판정을 통합한 per-frame quality verdict를 생성하고, harness UI에 품질 상태를 표시한다.
- 구현 항목:
  - `evaluateFrame(input: QualityGateInput): QualityGateVerdict` 통합 판정 함수
    - 판정 순서: resolution -> occlusion -> backlight -> framing -> multiPerson
    - 최초 reject 발생 시 후속 판정은 선택적 실행 (성능 보호)
    - 최종 grade 결정: `min(gradeCap, 개별 판정 grade)`
    - confidence 계산: 개별 판정 결과의 가중 합산
  - `reduceQualityGateState(previous, verdict)` 상태 reducer 추가
    - `stablePassCount`, `consecutiveRejectCount`, `userInputRecommended`, `recommendedAction`를 관리
    - `stale/passed/warn/reject/paused` 전이 규칙과 hysteresis를 고정
  - `/vision-bootstrap` harness 연동:
    - `useVisionHarness` 훅에 QualityGate 판정 루프 통합
    - 추론 루프의 `onFrame` 콜백에서 `evaluateFrame` 호출
    - 품질 판정 결과를 상태 카드에 표시 (pass/fail, reject 사유, 경고)
    - 품질 판정 이벤트를 이벤트 로그에 기록
    - overlay에 품질 상태 힌트 표시 (reject 시 빨간색 테두리, 경고 시 노란색)
  - QualityGate 판정 이벤트 계약:
    - `QUALITY_GATE_EVALUATED`: `passed`, `grade`, `gradeCap`, `rejectReasons`, `warnings`, `checks`, `confidence`, `timestampMs`
    - `QUALITY_GATE_STATE_CHANGED`: `stateBefore`, `stateAfter`, `stablePassCount`, `consecutiveRejectCount`, `recommendedAction`
    - `QUALITY_GATE_USER_INPUT_RECOMMENDED`: `consecutiveRejectCount`, `lastRejectReasons`
    - 판정 이벤트 기록 주기: 1Hz (매 프레임이 아닌 1초 간격)
    - reject/state change/user_input recommendation 발생 시에는 즉시 기록
  - TASK 로그 payload에 `qualityGate` 블록 추가:
    - `state`: 현재 gate 상태 요약
    - `lastVerdict`: 마지막 판정 결과
    - `verdictHistory`: 최근 30초간 판정 요약 (pass/fail 비율, 주요 reject 사유)
    - `gateConfig`: 판정 파라미터 설정값
    - `transitionHistory`: 최근 상태 전이 요약
    - `userInputRecommendationCount`: 반복 실패 기반 유도 횟수
- 산출물:
  - `evaluateFrame` 통합 함수
  - `/vision-bootstrap` 품질 판정 UI 패널
  - 품질 판정 이벤트 계약 문서
  - 실측 로그 표준 파일 `docs/logs/E2-GATE-*.json`
- 검증 계획 (동작 순서):
  - 시나리오 A (정상 통과): 정상 자세 + 적절 조명 + 단독 + 적절 거리 -> `QUALITY_GATE_EVALUATED(passed=true, grade=standard/estimate)` 확인
  - 시나리오 B (오클루전 reject): 몸 일부를 가림 -> `SEVERE_OCCLUSION` reject 확인
  - 시나리오 C (역광 reject): 강한 역광 유도 -> `STRONG_BACKLIGHT` reject 확인
  - 시나리오 D (프레이밍 reject): 너무 가까이/멀리/프레임 밖 -> `OUT_OF_FRAME` reject 확인
  - 시나리오 E (다중 인원): 2인 이상 프레임 진입 -> `MULTI_PERSON_DETECTED` reject 확인
  - 시나리오 F (경고 + 등급 하향): 약한 역광 + 부분 오클루전 -> `passed=true` + `warnings` + grade 하향 확인
  - 시나리오 G (반복 실패 -> user_input): reject 전이를 3회 유도 -> `QUALITY_GATE_USER_INPUT_RECOMMENDED`와 `recommendedAction=prompt_user_input` 확인
  - 저장 검증: `docs/logs/E2-GATE-A.json` ~ `docs/logs/E2-GATE-G.json`에서 판정 이벤트와 verdict/state 필드가 누락 없이 기록되는지 확인

## 6. 완료 기준

- `evaluateFrame`이 per-frame contract를 입력으로 받아 `QualityGateVerdict`를 안정적으로 산출한다.
- 해상도별 등급 상한이 적용된다:
  - `>= 1280x720`: `standard` 가능
  - `640x480 ~ 1279x719`: `estimate` 상한
  - `< 640x480`: 측정 reject 후 `user_input` 유도
- 심한 오클루전 (핵심 점 4개 이상 visibility < 0.3) 시 측정이 차단된다.
- 강한 역광 (luma ratio < 0.4) 시 측정이 차단된다.
- 피사체가 프레임 밖이거나 너무 가까움/멀음일 때 측정이 차단된다.
- 다중 인원 감지 시 측정이 차단된다.
- 약한 역광, 부분 오클루전 시 경고와 함께 등급이 하향 적용된다.
- QualityGate 반복 실패 3회 시 `user_input` 유도 상태가 기록된다.
- `/vision-bootstrap`에서 품질 판정 결과를 실시간으로 확인할 수 있다.
- 판정 이벤트가 로그 계약으로 기록되어 실측 검증이 가능하다.
- E1 기존 기능(카메라, 루프, overlay, 복구)이 구조 정리 후에도 동일하게 동작한다.

## 7. 다음 연결 작업

- E2 출력(QualityGateVerdict)은 E3의 측정 게이트 입력이 된다. `passed=true`일 때만 측정 파이프라인이 실행된다.
- E2에서 정리한 품질 기준과 reject 코드는 E6 HW handoff 문서의 품질 기준 섹션으로 그대로 인계된다.
- 다중 인원 감지(E2-06)는 E4의 PersonLock으로 확장되며, E2에서는 감지/차단만 담당한다.
