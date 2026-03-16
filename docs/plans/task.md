# E3-A 상세 작업 계획서

## 1. 대상 작업

- 기준 문서: `docs/plans/plan.md`
- 상세화 대상: `E3-A 추천 핵심 측정 계약 안정화와 fallback 재정렬`
- 목적: Launch MVP에서 `정밀 계측 데모`보다 `사이즈 추천 입력 안정성`을 먼저 확보한다. 자동 측정은 추천 정확도를 보강하는 경로로 취급하고, 자동 측정 실패가 곧 추천 실패가 되지 않도록 한다.

## 2. 범위

### 포함

- 추천 핵심 필드 계약 재정의
  - `shoulder_width_cm`
  - `chest_circumference_cm`
  - `waist_circumference_cm`
  - `hip_circumference_cm`
  - `height_cm`
  - `measurement_method`
  - `accuracy_grade`
  - `confidence_score`
- 기존 `BodyMeasurement` 11필드 object shape 호환 유지 여부 점검
- `structured user_input baseline` 정리
  - 필수: `height_cm`
  - 선택: `weight_kg`
  - 확장(비차단): `body_shape_hint`
- 자동 측정 경로 재정렬
  - 알고리즘 fallback: `silhouette_bmi -> keypoint`
  - 제품 fallback: `auto_plus_user -> user_only`
- `measurement_method`와 내부 `measurement_provenance` 분리
- `/vision-bootstrap` harness 기준 추천 핵심 필드 안정성 검증
- MASK/WIDTH 추출의 런타임 비용 정리
  - overlay는 dev/debug 전용
  - overlay off 상태 계산 제거
  - width 추출 row scan 중복 제거
- 서비스 관점 로그/판정 기준 정리

### 제외

- `11개 수동 치수 입력 폼` 구축
- `silhouette_depth` 경로 (P2)
- GT 기반 상수 튜닝과 정밀 캘리브레이션
- BodyShapeProfile 계산 (E4)
- API 전송/저장 검증 (E5)
- HW handoff용 확장 필드 상세 검증 (E3-B/E6)
- 서비스 본선 UI 전체 통합

## 3. 선행 조건

- `E2 QualityGate` 완료
- per-frame contract가 `filteredLandmarks`, `rawLandmarks`, `segmentationMask`, `maskTimestampMs`, `gradeCap`를 안정적으로 제공한다.
- 현재 브랜치에는 아래 선행 구현이 이미 존재한다.
  - `autofit/frontend/lib/vision/body-measurement/`
  - `autofit/frontend/app/vision-bootstrap/hooks/useVisionHarness.js`
  - `autofit/frontend/app/vision-bootstrap/components/OverlayRenderer.js`
- E3-A에서는 위 구현을 완료 증거로 간주하지 않고, `서비스 우선순위 기준으로 재검증/축소/재분류`한다.

## 4. 참조 자산

- `docs/plan.md`가 아니라 `docs/plans/plan.md`의 E3-A 정의를 1차 기준으로 사용한다.
- `docs/BUSINESS_PLANNING_DOCUMENT.md` §5.2: Launch 추천은 `user input + pose scale` 중심이다.
- `docs/FINAL_PLANNING_DOCUMENT.md` FR-001-09, FR-009: 측정 경로 canonical name과 핏 평가 연결 기준
- `docs/REQUIREMENTS_SPECIFICATION.md` FR-001-09, FR-007-01, FR-009-01, FR-009-03
- `docs/API_SPECIFICATION.md` §POST `/api/v1/body-measurements`
- `docs/AR_BODY_TRACKING.md` §4.3: 3-Path 측정 경로와 historical formula

## 5. 핵심 결정

### 5-1. 서비스 기준 재정의

- Launch MVP의 1차 성공 기준은 `11개 자동 실측치 완성`이 아니라 `사이즈 추천 입력이 끊기지 않는 것`이다.
- 자동 측정 성공 시 추천 정확도를 올리고, 실패 시에는 `structured user_input baseline`으로 즉시 이어간다.
- `standard/estimate`는 계약 등급으로 유지하되, E3-A 완료 판정은 `추천 일관성`, `fallback 동작`, `입력 마찰`을 함께 본다.

### 5-2. 추천 핵심 필드와 확장 필드 분리

#### 추천 핵심 필드

- `shoulder_width_cm`
- `chest_circumference_cm`
- `waist_circumference_cm`
- `hip_circumference_cm`
- `height_cm`
- `measurement_method`
- `accuracy_grade`
- `confidence_score`

#### 확장 필드

- `arm_length_left_cm`
- `arm_length_right_cm`
- `inseam_left_cm`
- `inseam_right_cm`
- `torso_length_cm`
- `neck_to_hip_cm`

- 구현 메모:
  - 기존 runtime이 11필드를 계속 계산해도 괜찮다.
  - 다만 E3-A 완료 판정은 `추천 핵심 필드` 안정성을 기준으로 한다.
  - 확장 필드는 `object shape 호환 유지 + 비차단 검증`으로 관리하고, 정식 안정화는 `E3-B`로 넘긴다.

### 5-3. structured user_input baseline

- Launch 기본 경로에서 `user_input`는 `11개 수동 치수 입력`이 아니다.
- E3-A 기준 입력 계약:
  - `height_cm`: 필수
  - `weight_kg`: 선택
  - `body_shape_hint`: 확장(선택, 비차단)
- 입력 규칙:
  - `height_cm`: `100 <= value <= 250`
  - `weight_kg`: `20 <= value <= 300`
- 자동 측정이 실패해도 `height_cm`만 있으면 추천 파이프라인은 계속 동작할 수 있어야 한다.

### 5-4. 자동 측정 경로와 제품 fallback 분리

#### 알고리즘 fallback

```text
silhouette_bmi -> keypoint
```

- `silhouette_bmi`: mask usable + frontal pose stable일 때 사용
- `keypoint`: mask unusable/stale/occluded일 때 사용

#### 제품 fallback

```text
auto_plus_user -> user_only
```

- `auto_plus_user`: 자동 측정값 + structured user_input을 함께 사용
- `user_only`: 자동 측정이 unusable이어도 structured user_input baseline으로 추천 유지

- `QualityGate reject`는 추천 중단 신호가 아니라 `자동 측정 경로 중단 + user guidance` 신호로 해석한다.
- `userInputRecommended` 플래그는 참고 신호로만 사용하고, 최종 분기는 측정 경로 선택 결과와 product fallback 상태를 함께 본다.

### 5-5. `measurement_method` vs `measurement_provenance`

- API/계약 canonical 값은 기존대로 유지한다.
  - `silhouette_bmi`
  - `keypoint`
  - `user_input`
- 내부 runtime/log 전용으로 아래 provenance를 추가한다.
  - `auto`
  - `auto_plus_user`
  - `user_only`

- 해석 원칙:
  - `measurement_method`는 어떤 측정 알고리즘이 core field를 산출했는지 나타낸다.
  - `measurement_provenance`는 제품 UX 관점에서 현재 추천이 `자동`, `자동+입력`, `입력 전용` 중 무엇으로 유지되는지 나타낸다.

### 5-6. MASK/WIDTH 최적화 원칙

- WIDTH overlay는 `서비스 기능`이 아니라 `개발 검증 도구`다.
- overlay off 상태에서는 아래가 모두 실행되지 않아야 한다.
  - silhouette overlay data 생성
  - width row scan
  - overlay draw
- width 추출은 측정 모듈과 overlay가 같은 helper를 공유해야 한다.
- chest/waist/hip 너비 추출은 `single-row hard lock`이 아니라 `band 기반 안정화`를 우선 검토한다.

### 5-7. 실측/로그 기준

- E3-A에서는 unit test 외에 아래 서비스 관점 로그를 함께 본다.
  - `coreFieldStability`
  - `pathDistribution`
  - `userOnlyFallbackRate`
  - `lastGoodMeasurementAgeMs`
- 목표는 `자동 측정 성공률 최대화`보다 `추천 연속성 보장`이다.

## 6. 세부 작업 단위

### E3-A00. 계획/계약 재베이스 ✅

- 목표: 기존 E3 문서를 `11개 자동 실측치 중심`에서 `추천 핵심 필드 중심`으로 재정렬한다.
- 산출물:
  - `docs/plans/plan.md`
  - `docs/plans/task.md`
  - `docs/plans/checklist.md`
  - `docs/plans/history.md`
- 검증 기준:
  - Launch 기준이 `추천 핵심 필드 + structured user_input baseline`으로 통일된다.
  - `11개 수동 치수 입력 폼` 요구가 제거된다.

### E3-A00b. TypeScript 전면 전환 ← **현재 착수 대상**

- 목표: `autofit/frontend/` 전체를 JS → TS로 전환한다. 동작 변경 없는 순수 리팩토링이다.
- 근거:
  - `TECH_STACK_AND_ARCHITECTURE.md`는 `TypeScript (strict)`를 명시하나, 검증 하네스가 순수 JS로 운영 중이었다.
  - I-1~I-5 로직 수정이 계약 변경/새 함수 추가/리턴 타입 수정을 포함하므로, 변경 전(현재 가장 단순한 상태)에서 전환하는 것이 가장 효율적이다.
  - I-2(completeness gate), I-1(user_input result shape) 등은 타입 시스템이 직접 보호하는 영역이다.
- 구현 포인트:
  - `tsconfig.json` 추가 (strict 모드)
  - `package.json`에 `typescript` devDependency 추가
  - `lib/vision/**/*.js` → `*.ts` 전환 (JSDoc → interface/type 승격)
  - `app/vision-bootstrap/**/*.js` → `*.ts`/`*.tsx` 전환
  - `__tests__/**/*.test.js` → `*.test.ts` 전환
  - `vitest.config.js` → `vitest.config.ts` TS 대응
  - `next.config.js` → `next.config.ts` (선택, Next.js 14 호환 확인)
- 전환 원칙:
  - **동작 변경 없음**: 기존 로직, 리턴 값, 함수 시그니처를 그대로 유지한다.
  - **any 최소화**: 외부 라이브러리 경계(MediaPipe 등)만 예외적으로 허용하고, 내부 코드는 strict 타입을 적용한다.
  - **export 구조 유지**: 기존 import/export 경로가 깨지지 않도록 barrel export(index.ts)를 유지한다.
- 검증 기준:
  - `npm run build` 통과 (tsc + next build)
  - `npm run test:unit` 전체 통과 (기존 테스트 케이스 수 유지)
  - git diff에 로직 변경이 없음 (타입 추가, 확장자 변경만)

### E3-A01. 추천 핵심 필드 안정화 + 이슈 I-1/I-2/I-3 수정

- 목표: 추천에 직접 쓰이는 core 5필드와 metadata를 우선 안정화한다. 코드 검증에서 식별된 I-1~I-3을 함께 처리한다.
- 구현 포인트:
  - **(I-1)** `user_input` 경로에서 structured baseline result 생성 ✅ 완료 (2026-03-16)
    - `index.ts:80-98`에서 `createUserInputBaseline()` 호출 (height_cm + BMI 기반 ANTHROPOMETRIC_RATIOS 추정)
    - `measurement_method: 'user_input'`, `accuracy_grade: 'estimate'`
    - measure-body.test.ts I-1 전용 10건 통과
  - **(I-2)** core 5필드 completeness gate 추가 ✅ 완료 (2026-03-16)
    - `CORE_FIELDS` 상수 (constants.ts L139-147) + `validateCoreFields()` (contracts.ts L232-248)
    - `measureBody()` 반환 직전 gate 호출 (index.ts L166-173), 미달 시 result: null + 누락 필드 명시
    - measure-body.test.ts I-2 전용 3건 통과, 전체 411건 회귀 없음
  - **(I-3)** fallback 시 stale result 정리
    - `useVisionHarness.ts`에서 `userInputRequired=true` 진입 시 `setMeasurementResult(null)`, `setMeasurementSmoothed(null)`, provenance를 `user_only`로 전환
  - 기존 11필드 계산 로직은 유지하되, core 5필드를 acceptance gate로 승격한다.
  - 확장 6필드는 `non-blocking`으로 분류한다.
- 검증 기준:
  - `shoulder/chest/waist/hip/height`가 안정적으로 산출된다.
  - 추천 핵심 필드가 없는 상태에서는 자동 측정 성공으로 간주하지 않는다.
  - `user_input` 경로에서 structured baseline result가 생성된다.
  - fallback 전환 시 이전 auto result가 즉시 clear된다.

### E3-A02. structured input / provenance 정리 ✅ 코드 검증 완료 (2026-03-16)

- 목표: 자동 측정 경로와 제품 fallback 경로를 분리한다.
- 구현 포인트:
  - `user_input`를 `height_cm` 필수 + `weight_kg` 선택 구조로 고정한다. ✅ `UserInput` 인터페이스
  - 11개 수동 치수 폼 요구를 제거한다. ✅
  - runtime/log에 `measurement_provenance`를 추가한다. ✅ `MEASUREMENT_PROVENANCES` 타입, `resolveProvenance()`, `MeasureBodyOutput.provenance`
  - `QualityGate reject -> user_only fallback` 경로를 명시적으로 기록한다. ✅ 이벤트에 `measurement_provenance` 필드 추가
- 추가 구현:
  - `body_shape_hint` 확장 포인트 선언 (`UserInput.body_shape_hint?: string | null`)
  - `USER_INPUT_RANGES` 검증 범위를 측정 모듈 계약으로 승격 (constants.ts)
  - `validateUserInput()` 함수 추가 (contracts.ts)
  - `BodyMeasurementTaskLog`에 `provenance` 필드 추가
  - `useVisionHarness` 전체 provenance를 정식 `MeasurementProvenance` 타입으로 전환
- 검증 기준:
  - 자동 측정 실패 시에도 추천은 `user_only`로 유지된다. ✅ 437건 통과 (신규 25건)
  - `measurement_method`와 `measurement_provenance`가 서로 다른 목적을 갖고 기록된다. ✅ 값 집합 교집합 없음 검증
- 코드 검증 소견 (비차단):
  - V-3 (낮음): harness에서 measureBody 반환 provenance 미사용, 별도 resolveProvenance() 재계산. 결과 동일, E3-A04에서 통일 검토.
  - V-4 (낮음): `measureBody(measureInput as any)` 타입 우회. E3-A04에서 타입 어댑터 검토.
  - V-5 (정보): QG reject 경로 provenance 하드코딩. resolveProvenance(null, ...) 호출로 통일 가능.

### E3-A03. MASK/WIDTH 비용 정리 + 이슈 I-5 수정 ✅ (코드 검증 완료 2026-03-16)

- 목표: WIDTH/MASK 디버그 기능이 본선 측정 루프를 오염시키지 않도록 정리한다.
- 구현 포인트:
  - overlay off 상태 계산 제거
  - 측정 모듈과 overlay 간 width scan helper 공유
  - **(I-5)** ~~`extractSilhouetteBounds()` multi-row median 방식으로 변경~~ ✅ 완료
    - `SILHOUETTE_MULTI_ROW_RADIUS=2` (총 5 row 스캔), `scanRowBounds` 헬퍼 분리, left/right 각각 median 적용
    - 가장자리 클램핑, 빈 row 내성, 짝수/홀수 row 처리 모두 검증 완료
    - 34건 단위 테스트 통과, 전체 411건 회귀 없음
- 검증 기준: ✅ 전항 코드 검증 완료 (2026-03-16)
  - overlay off 시 관련 계산과 이벤트가 발생하지 않는다. ✅ useVisionHarness.ts:1248-1275
  - ~~동일 row scan 로직이 중복 구현되지 않는다.~~ ✅ `extractSilhouetteBounds`를 overlay(useVisionHarness.ts)와 측정 모듈이 공유
  - ~~width 추출이 single-row 대비 프레임간 변동 CV%가 개선된다.~~ ✅ multi-row median으로 outlier 억제 확인
  - 코드 검증 소견: V-1(median in-place sort, 안전), V-2(waist Y 로직 인라인 중복, 상수 공유로 값 일치)

### E3-A04. harness / 로그 기반 서비스 검증 + 이슈 I-4 수정 ✅ 코드 구현 완료 (2026-03-16)

- 목표: `/vision-bootstrap`에서 서비스 관점 시나리오를 검증한다.
- 구현 포인트:
  - **(I-4)** `bodyMeasurementTaskLog`에 서비스 지표 추가 ✅
    - `provenanceDistribution`: provenance 분포 (auto/auto_plus_user/user_only 각 누적 횟수)
    - `userOnlyFallbackRate`: user_only 진입 빈도 (0~1)
    - `lastGoodMeasurementAgeMs`: 마지막 유효 auto result 이후 경과 시간 (ms)
    - `coreFieldStability`: core 5필드 프레임간 변동 CV% (필드별, 최소 3건 이력)
    - `coreFieldCompleteness`: core 5필드 중 non-null 비율 (0~1)
  - 추적 refs: `lastGoodMeasurementTsRef`, `provenanceCountsRef`, `coreFieldValuesRef`, `provenanceTotalRef`
  - user_only fallback 진입 2곳(QualityGate reject, measureBody userInputRequired) 모두 provenance 카운트 반영
  - 빌드 통과, 437건 테스트 전체 통과, 회귀 없음
- 검증 시나리오:
  - A. `user_only` baseline: 키 입력만으로 추천 입력이 유지된다.
  - B. `silhouette_bmi` 성공: core 5필드가 자동 보강되고 `provenance=auto_plus_user`가 기록된다.
  - C. `keypoint` fallback: mask unusable 시 추천은 유지되고 method가 `keypoint`로 하향된다.
  - D. QualityGate reject: 자동 측정은 멈추지만 추천은 `user_only`로 이어진다.
  - E. WIDTH overlay off: 측정 결과는 유지되고 overlay 관련 계산/이벤트는 비활성화된다.
- 검증 기준:
  - `BODY_MEASUREMENT_PATH_SELECTED`, `BODY_MEASUREMENT_COMPUTED`, `BODY_MEASUREMENT_USER_INPUT_REQUIRED`에 서비스 판정 필드가 누락 없이 기록된다.
  - TASK 로그에 provenance/fallback/stability 지표가 포함된다.

### E3-03. 측면 포즈 캡처 ✅ 코드 구현 + 코드 검증 완료 (2026-03-16)

- 목표: 사용자 회전 → 측면 실루엣에서 몸통 깊이(chest/waist/hip depth) 직접 측정. 정면+측면 타원 결합으로 둘레 정확도 ±1~2cm 달성.
- 구현:
  - `side-pose-detector.ts`: 3중 앙상블 측면 감지 (어깨 회전각 + visibility 비대칭 + nose-ear 겹침, 2/3 합의)
  - `constants.ts`: `MEASUREMENT_METHODS.silhouette_depth`, `ACCURACY_GRADES.premium`, `LANDMARK.LEFT_EAR/RIGHT_EAR`, 측면 임계값 상수, `EXTENDED_MEASUREMENT_FIELDS` 7개
  - `contracts.ts`: `SideMeasurementData` 인터페이스, `MeasurementResult` 18+α 필드, `MeasurementInputRaw.sideMeasurementData`
  - `circumference.ts`: `silhouette_depth` 경로 — 정면 너비(cm) + 측면 깊이(cm) → Ramanujan II
  - `path-selector.ts`: `silhouette_depth` 경로 (mask + sideDepth → premium 등급)
  - `measure-linear.ts`: `measureShoulderSlope()` — 정면 keypoint 기울기(deg)
  - `index.ts`: 파이프라인 확장 (측면 데이터 통합, 확장 필드 산출, 부위별 depth fallback)
  - `quality-gate/constants.ts`: premium 등급 추가
  - `camera.ts`: getAccuracyGradeCap에서 >= 1280x720 → premium 상한
- 테스트:
  - `side-pose-detector.test.ts`: 11건 (정면/측면/개별시그널/2of3 합의/귀 미가용/기본값)
  - `side-measurement.test.ts`: 24건 (경로 선택/결합 둘레/통합 파이프라인/premium 등급/fallback)
  - 전체 472건 통과 (기존 437 + 신규 35), 빌드 통과
- fallback: 측면 데이터 미가용 시 기존 silhouette_bmi 경로 자동 유지. 개별 부위 depth null 시 해당 부위만 BMI 추정.
- 코드 검증 (2026-03-16):
  - premium 등급 전파 경로, 부위별 개별 fallback, Ramanujan II 정합성, 확장 필드 정규화 등 10항목 확인.
  - 식별 이슈 J-1~J-6 (높음 없음, 중간 2개, 낮음 2개, 정보 2개). 전부 비차단.
  - J-1: circumference.ts widthPx 파라미터명 혼동 (동작 정확, 네이밍만)
  - J-2: silhouette_depth 부위별 fallback 시 measurement_method 통일 기록 (observability 개선 여지)
  - J-3: detectSidePose frontalShoulderWidth 음수 가드 부재 (발생 불가, 방어 코드 권장)
  - J-4: check-resolution.ts JSDoc 미갱신 (실제 구현 정확)
  - J-5: 테스트 수 표기 불일치 (12→11, 23→24, 합계 정확)
  - J-6: SideDepthExtractionInput/SideDepthResult dead export (harness 계약용)

### E3-B. 후속 백로그 (현재 상세화 제외)

- 확장 6필드 정식 안정화
- GT 기반 상수 튜닝
- HW handoff용 확장 필드 근거 정리
- `silhouette_depth` 확장 포인트 정리

## 7. 실행 순서

```text
E3-A00  (계획/계약 재베이스) ✅
  -> E3-A00b (TS 전면 전환 — 순수 리팩토링, 동작 변경 없음) ✅
  -> E3-A01  (추천 핵심 필드 안정화 + I-1/I-2/I-3) ✅
  -> E3-A02  (structured input / provenance) ✅ (2026-03-16)
  -> E3-A03  (MASK/WIDTH 비용 정리 + I-5) ✅ (I-5 코드 검증 완료)
  -> E3-A04  (harness / 로그 검증 + I-4) ✅ 코드 구현 완료 (2026-03-16)
  -> E3-03   (측면 포즈 캡처) ✅ 코드 구현 + 코드 검증 완료 (2026-03-16)
  -> E3-B    backlog 정리
```

## 8. 완료 기준

- `autofit/frontend/` 전체가 TypeScript strict 모드로 전환되어 있다.
- Launch 기준이 `추천 핵심 필드 + structured user_input baseline`으로 통일된다.
- 자동 측정 실패가 곧 추천 실패가 되지 않는다.
- `user_input` 경로에서 structured baseline result가 생성된다.
- core 5필드 completeness gate가 적용되어 부분 결과가 성공으로 저장되지 않는다.
- fallback 전환 시 stale result가 즉시 clear된다.
- `measurement_method`와 `measurement_provenance`가 로그에서 분리된다.
- core 5필드와 metadata가 추천 입력으로 안정적으로 사용된다.
- TASK 로그에 provenance/fallback/stability 서비스 지표가 포함된다.
- WIDTH overlay가 dev 도구로 격리되고, off 상태 계산 비용이 제거된다.
- width 추출이 multi-row median 방식으로 jitter가 개선된다.
- `11개 수동 치수 입력 폼`이 Launch 기본 경로에서 제거된다.
- 실측 로그 A~E 시나리오가 재현 가능하다.

## 9. 다음 연결 작업

- E3-B에서 확장 6필드와 HW handoff 근거를 보강한다.
- E4는 E3-A의 `recommendation core + provenance`를 받아 BodyShapeProfile과 PersonLock 보강으로 연결한다.
- E5는 `auth + consent` 전제를 만족한 세션에서 저장 검증을 수행한다.
