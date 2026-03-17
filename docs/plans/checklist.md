# E3-A 상세 점검 체크리스트

## 1. 대상 작업

- 기준 문서: `docs/plans/plan.md`
- 점검 대상: `E3-A 추천 핵심 측정 계약 안정화와 fallback 재정렬`
- 점검 원칙: 기존 선행 구현은 `자동 완료`로 인정하지 않고, 서비스 우선순위 기준으로 다시 점검한다.

## 2. 계획/계약 재베이스 (E3-A00) ✅

- [x] `plan.md`의 현재 상세화 대상이 `E3-A 추천 핵심 측정 계약 안정화와 fallback 재정렬`로 바뀌었다.
- [x] `plan.md`에 `E3-A / E3-B` 역할 분리가 반영되어 있다.
- [x] `plan.md`에 Launch 기본 경로가 `structured user_input baseline + auto enhancement`로 정리되어 있다.
- [x] `plan.md`에 `11개 수동 치수 입력 폼`이 Launch 기본 경로가 아님이 명시되어 있다.
- [x] `plan.md`에 `measurement_method`와 내부 `measurement_provenance` 분리 원칙이 반영되어 있다.
- [x] `plan.md`에 E5 저장 전제(`auth + body_data_consent`)가 반영되어 있다.
- [x] `task.md`와 `checklist.md`가 E3-A 기준으로 갱신되어 있다.
- [x] `history.md`에 이번 재정렬 배경과 결정 사항이 기록되어 있다.
- [x] `plan.md`에 E3-A 코드 검증 이슈(I-1~I-5)가 기록되어 있다.
- [x] `plan.md`에 TS 전환 결정이 기록되어 있다.

## 3. TypeScript 전면 전환 (E3-A00b) ✅

- [x] `tsconfig.json`이 strict 모드로 추가되어 있다. ✅ strict: true
- [x] `package.json`에 `typescript` devDependency가 추가되어 있다. ✅ typescript 5.9.3
- [x] `lib/vision/body-measurement/*.js` → `*.ts` 전환 완료 (JSDoc → interface/type) ✅ 10파일
- [x] `lib/vision/body-measurement/__tests__/*.test.js` → `*.test.ts` 전환 완료 ✅ 11파일
- [x] `lib/vision/quality-gate/*.js` → `*.ts` 전환 완료 ✅ 10파일
- [x] `lib/vision/quality-gate/__tests__/*.test.js` → `*.test.ts` 전환 완료 ✅ 8파일
- [x] `lib/vision/camera.js` → `camera.ts` 전환 완료 ✅
- [x] `lib/vision/pose-lite-session.js` → `pose-lite-session.ts` 전환 완료 ✅
- [x] `lib/vision/errors.js` → `errors.ts` 전환 완료 ✅
- [x] `app/vision-bootstrap/page.js` → `page.tsx` 전환 완료 ✅
- [x] `app/vision-bootstrap/hooks/*.js` → `*.ts` 전환 완료 ✅ useVisionHarness.ts
- [x] `app/vision-bootstrap/components/*.js` → `*.tsx` 전환 완료 ✅ OverlayRenderer.tsx, TaskLogExporter.tsx
- [x] `app/vision-bootstrap/constants.js` → `constants.ts` 전환 완료 ✅
- [x] `vitest.config.js` → `vitest.config.ts` 전환 완료 ✅
- [x] any 사용이 외부 라이브러리 경계(MediaPipe 등)로만 한정되어 있다. ✅
- [x] 기존 export 구조가 유지된다 (import 경로 깨짐 없음). ✅ .js 잔존 0건
- [x] `npm run build` 통과 ✅
- [x] `npm run test:unit` 전체 통과 (기존 테스트 케이스 수 유지) ✅ 472건
- [x] 로직 변경 없음 확인 (타입 추가, 확장자 변경만) ✅

## 4. 추천 핵심 필드 계약 + I-1/I-2/I-3 (E3-A01)

- [x] 추천 핵심 필드가 `shoulder/chest/waist/hip/height + method/grade/confidence`로 정의되어 있다. ✅ constants.ts CORE_FIELDS + contracts.ts MeasurementResult
- [x] 확장 6필드(`arm/inseam/torso/neck_to_hip`)가 `E3-B` 후속 검증 항목으로 분리되어 있다. ✅ plan.md E3-B 섹션
- [x] 기존 11필드 object shape를 유지할지 여부와 유지 시 비차단 범위가 문서에 명확하다. ✅ contracts.ts 11필드 유지, CORE_FIELDS만 blocking
- [x] E3-A 완료 판정이 `11개 자동 실측치 완성`이 아니라 `추천 핵심 필드 안정화` 기준으로 바뀌었다. ✅ plan.md §E3-A 정의
- [x] **(I-1)** `user_input` 경로에서 structured baseline result가 생성된다 (`measurement_method: 'user_input'`, height_cm + BMI 기반 추정 둘레). ✅ 코드 검증 완료 (2026-03-16)
- [x] **(I-1)** `path-selector.test.ts`, `measure-body.test.ts`가 새 동작 기준으로 업데이트됐다. ✅ I-1 전용 10건 통과
- [x] **(I-2)** `CORE_FIELDS` 상수가 정의되어 있다. ✅ constants.ts L139-147
- [x] **(I-2)** `measureBody()` 반환 직전 core 5필드 completeness 검증이 적용된다 (null 필드 → result: null). ✅ index.ts L166-173
- [x] **(I-3)** `userInputRequired=true` 진입 시 `measurementResult`/`measurementSmoothed`가 null로 clear된다. ✅ 2026-03-16
- [x] **(I-3)** fallback 전환 시 provenance가 `user_only`로 전환된다. ✅ 2026-03-16

## 5. structured user_input baseline (E3-A02) ✅ 코드 검증 완료 (2026-03-16)

- [x] `user_input`가 `11개 수동 치수 입력`이 아니라 `structured input baseline`으로 정의되어 있다. ✅ contracts.ts `UserInput` 인터페이스
- [x] `height_cm`가 필수 입력으로 정의되어 있다. ✅ `UserInput.height_cm: number`
- [x] `weight_kg`가 선택 입력으로 정의되어 있다. ✅ `UserInput.weight_kg?: number | null`
- [x] `body_shape_hint`는 확장(비차단) 항목으로 분리되어 있다. ✅ `UserInput.body_shape_hint?: string | null`
- [x] 입력 검증 범위가 명시되어 있다 (`height_cm: 100~250`, `weight_kg: 20~300`). ✅ constants.ts `USER_INPUT_RANGES` + contracts.ts `validateUserInput()`
- [x] 자동 측정 실패 시에도 `structured user_input baseline`만으로 추천이 이어지는 것이 완료 기준에 반영되어 있다. ✅ measureBody() user_input 경로 + provenance=user_only
- [x] `11개 수동 치수 폼` 요구가 task/checklist에서 제거되어 있다. ✅ task.md §5-3
- [x] 알고리즘 fallback이 `silhouette_bmi -> keypoint`로 정의되어 있다. ✅ path-selector.ts
- [x] 제품 fallback이 `auto_plus_user -> user_only`로 정의되어 있다. ✅ constants.ts `MEASUREMENT_PROVENANCES` + contracts.ts `resolveProvenance()`
- [x] `QualityGate reject`가 `추천 중단`이 아니라 `자동 측정 중단 + user guidance`로 해석된다. ✅ useVisionHarness.ts L1307-1327
- [x] `measurement_method`와 `measurement_provenance`의 역할 차이가 문서에 명확히 적혀 있다. ✅ constants.ts JSDoc, measure-body.test.ts 교집합 검증
- [x] `user_only` 상태에서도 추천 입력이 끊기지 않는 시나리오가 포함되어 있다. ✅ measure-body.test.ts E3-A02 provenance 7건

코드 검증 소견:
- V-3 (낮음): useVisionHarness.ts:1355에서 `measureBody` 반환값의 `provenance`를 destructure하지 않고 L1401에서 `resolveProvenance()`를 별도 호출. 두 경로의 결과는 항상 동일하나, measureBody의 provenance 로직 변경 시 불일치 가능. E3-A04 harness 정비 시 destructure 통일 검토.
- V-4 (낮음): useVisionHarness.ts:1355에서 `measureBody(measureInput as any)` 타입 우회. 런타임 정상 동작하나 계약 변경 시 컴파일 타임 보호 누락. E3-A04에서 타입 어댑터 검토.
- V-5 (정보): useVisionHarness.ts:1313, 1379에서 QG reject/userInputRequired 경로에 `MEASUREMENT_PROVENANCES.user_only` 하드코딩. `resolveProvenance(null, ...)` 호출과 결과 동일. 통일하면 유지보수성 개선.

## 6. MASK/WIDTH 최적화 + I-5 (E3-A03) ✅ 코드 검증 완료 (2026-03-16)

- [x] WIDTH overlay가 `서비스 기능`이 아니라 `dev/debug 도구`로 정의되어 있다. ✅ OverlayRenderer.tsx:213-223 JSDoc 명시
- [x] overlay off 상태에서 silhouette overlay data 계산이 비활성화된다. ✅ useVisionHarness.ts:1248-1275 anyOverlayActive 분기
- [x] overlay off 상태에서 width row scan이 비활성화된다. ✅ needsMaskPixels 플래그로 조건부
- [x] overlay off 상태에서 overlay draw/event가 비활성화된다. ✅ drawFrame 호출 자체 생략 + OverlayRenderer.tsx:353-356 이중 안전
- [x] 측정 모듈과 overlay가 width scan helper를 공유하도록 계획되어 있다. ✅ silhouette-width.ts → 측정(index.ts:302-316) + overlay(useVisionHarness.ts:441) 단일 소스
- [x] **(I-5)** `extractSilhouetteBounds()`가 multi-row median 방식으로 변경되어 있다 (±1~2 row, 3~5 row의 width 중 median). ✅ SILHOUETTE_MULTI_ROW_RADIUS=2, 총 5 row
- [x] width 추출이 single-row 대비 프레임간 변동 CV%가 개선된다. ✅ silhouette-width.test.ts:404-490 30% 이상 개선 정량 검증

코드 검증 소견:
- V-1 (낮음): median() 함수가 입력 배열 in-place sort. 현재 호출 지점 안전, 코드 정리 시 .slice() 검토.
- V-2 (낮음): waist Y 보간 로직이 silhouette-width.ts와 useVisionHarness.ts에 각각 인라인. WAIST_Y_INTERPOLATION_RATIO 상수 공유로 값 불일치 없음.

## 7. harness / 로그 검증 + I-4 (E3-A04)

- [x] `/vision-bootstrap` 검증 시나리오가 서비스 관점 A~E로 재정의되어 있다. ✅ task.md §E3-A04
- [ ] 시나리오 A: `user_only` baseline으로 추천 입력 유지 확인 (실측 대기)
- [ ] 시나리오 B: `silhouette_bmi` 성공 + `auto_plus_user` 기록 확인 (실측 대기)
- [ ] 시나리오 C: `keypoint` fallback + 추천 유지 확인 (실측 대기)
- [ ] 시나리오 D: QualityGate reject + `user_only` fallback 확인 (실측 대기)
- [ ] 시나리오 E: WIDTH overlay off + 측정 유지/계산 비활성 확인 (실측 대기)
- [x] `BODY_MEASUREMENT_PATH_SELECTED` 이벤트에 `method`, `reason`, `confidencePenalty`가 기록된다. ✅ useVisionHarness.ts:1379-1383
- [x] `BODY_MEASUREMENT_COMPUTED` 이벤트가 추천 핵심 필드 중심으로 판정 가능하다. ✅ useVisionHarness.ts:1461-1478 (core 5 + metadata + provenance)
- [x] `BODY_MEASUREMENT_USER_INPUT_REQUIRED` 이벤트가 `user_only` 전환 맥락을 설명할 수 있다. ✅ useVisionHarness.ts:1336-1345, 1406-1413 (reason + lastAttemptedPath + consecutiveRejectCount)
- [x] **(I-4)** TASK 로그에 `measurementProvenance` 분포가 포함된다. ✅ provenanceDistribution (auto/auto_plus_user/user_only 카운트)
- [x] **(I-4)** TASK 로그에 `userOnlyFallbackRate`가 포함된다. ✅ user_only / total 비율
- [x] **(I-4)** TASK 로그에 `lastGoodMeasurementAgeMs`가 포함된다. ✅ performance.now() - lastGoodTs
- [x] **(I-4)** TASK 로그에 `coreFieldStability` CV%가 포함된다. ✅ core 5필드별 stddev/mean * 100 (최소 3건 이력)
- [x] **(I-4)** TASK 로그에 `coreFieldCompleteness`가 포함된다. ✅ non-null core fields / 5

## 8. 완료 체크

- [x] `autofit/frontend/` 전체가 TypeScript strict 모드다. ✅ tsconfig.json strict: true, .js 잔존 0건
- [x] Launch 기준이 `추천 핵심 필드 + structured user_input baseline`으로 통일되었다. ✅ plan.md §8 + task.md §5-1
- [x] 자동 측정 실패가 곧 추천 실패가 되지 않는다. ✅ index.ts user_input fallback + useVisionHarness user_only 경로
- [x] `user_input` 경로에서 structured baseline result가 생성된다. ✅ createUserInputBaseline() (I-1 해결)
- [x] core 5필드 completeness gate가 적용되어 부분 결과가 성공으로 저장되지 않는다. ✅ validateCoreFields() (I-2 해결)
- [x] fallback 전환 시 stale result가 즉시 clear된다. ✅ useVisionHarness setMeasurementResult(null) (I-3 해결)
- [x] `measurement_method`와 `measurement_provenance`가 분리되어 기록된다. ✅ MEASUREMENT_METHODS vs MEASUREMENT_PROVENANCES
- [ ] 추천 핵심 필드가 안정적으로 산출된다. (실측 확인 후 판정)
- [x] 확장 6필드는 `E3-B` 후속 범위로 명확히 분리되었다. ✅ plan.md E3-B 섹션
- [x] TASK 로그에 provenance/fallback/stability 서비스 지표가 포함된다. ✅ useVisionHarness bodyMeasurementTaskLog (I-4 해결)
- [x] WIDTH overlay가 dev 도구로 격리되었다. ✅ 코드 검증 완료
- [x] width 추출이 multi-row median으로 개선되었다. ✅ 코드 검증 완료
- [x] `11개 수동 치수 입력 폼`이 Launch 기본 경로에서 제거되었다. ✅ structured input baseline (height_cm + weight_kg)만 사용
- [ ] E3-A 실측 로그가 재현 가능하다. (실측 수행 후 판정)

## 9. E3-03 측면 포즈 캡처 코드 검증 ✅ (2026-03-16)

- [x] 3중 앙상블 측면 감지 (shoulderRotation + visibilityAsymmetry + noseEarOverlap, 2/3 합의) 정상. ✅
- [x] premium 등급 전파 경로: camera.ts → evaluateFrame → checkResolution → verdict → measureBody → pickLowerAccuracyGrade. ✅
- [x] silhouette_depth 경로 선택: maskUsable && hasSideDepth → method=silhouette_depth, grade=premium. ✅
- [x] Ramanujan II 타원 근사 수학적 정합. ✅
- [x] 부위별 개별 fallback: depth null 부위만 silhouette_bmi 재귀, 무한 재귀 없음. ✅
- [x] 측면 depth pass-through → MeasurementResult 포함. ✅
- [x] 어깨 기울기: atan2(|dy|, |dx|) → 0~90도 보장. ✅
- [x] 확장 7필드: createMeasurementResult에서 정규화 (depth normalizePositiveNumber, slope normalizeNonNegativeNumber). ✅
- [x] hasSideMeasurementData: depth 하나라도 양수→true, 전부 null→false. ✅
- [x] gradeCap 상한: pickLowerAccuracyGrade(gradeCap, pathGrade) → min 선택. ✅
- [x] 472건 unit test 전체 통과 + npm run build 통과. ✅
- [x] 식별 이슈: J-1~J-6 (높음 0, 중간 2, 낮음 2, 정보 2). 전부 비차단. ✅

## 10. 후속 백로그 확인

- [x] E3-B 범위(확장 6필드 정식 안정화, GT 튜닝, HW handoff 근거)가 문서에 별도 남아 있다. ✅ plan.md E3-B + task.md §E3-B
- [x] E4 연결점(`recommendation core + provenance`)이 task/plan에 명시되어 있다. ✅ plan.md E4 트랙 + task.md §9
- [x] E5 연결점(`auth + consent` 전제)이 task/plan에 명시되어 있다. ✅ plan.md E5 트랙 + §8 Transmission Precondition
- [x] E3-03 코드 검증 이슈 J-1~J-6이 plan.md에 기록되어 있다. ✅ plan.md §E3-03 코드 검증 이슈 (J-1~J-6)
