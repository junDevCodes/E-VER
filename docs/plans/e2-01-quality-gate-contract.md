# E2-01 QualityGate 계약 고정 메모

## 1. QualityGateInput

- 필드: `rawLandmarks`, `filteredLandmarks`, `segmentationMask`, `maskTimestampMs`, `segmentationMaskWidth`, `segmentationMaskHeight`, `videoElement`, `videoWidth`, `videoHeight`, `gradeCap`, `frameTimestampMs`, `frameAgeMs`
- 사용 규칙:
  - 오클루전은 `rawLandmarks` visibility/presence를 source of truth로 사용한다.
  - 프레이밍/기하 계산은 `filteredLandmarks`를 사용한다.
  - segmentation mask가 null/stale이면 판정 함수는 fallback 경로 또는 `evaluated=false`를 명시한다.

## 2. QualityGateVerdict

- 최상위 필드: `passed`, `grade`, `gradeCap`, `gateState`, `rejectReasons`, `warnings`, `recommendedAction`, `checks`, `confidence`, `stablePassCount`, `consecutiveRejectCount`, `userInputRecommended`, `timestampMs`
- `checks` 계약:
  - `resolution`: `{ evaluated, passed, grade, gradeCap }`
  - `occlusion`: `{ evaluated, passed, severity, visibleCoreCount, requiredCoreCount, recommendedGrade }`
  - `backlight`: `{ evaluated, passed, severity, lumaRatio, maskFresh, dataSource, recommendedGrade }`
  - `framing`: `{ evaluated, passed, reason, boundingBox, recommendedGrade }`
  - `multiPerson`: `{ evaluated, passed, detectedCount, method, pauseSuggested }`
- `evaluated` 규칙:
  - `resolution`, `occlusion`, `framing`: 항상 `true`
  - `backlight`: mask null/stale여도 landmark fallback을 사용하므로 항상 `true`
  - `multiPerson`: mask null/stale 시 `false` (`method=skipped_no_mask|skipped_stale_mask`)

## 3. 우선순위/등급/신뢰도

- 판정 우선순위: `resolution -> occlusion -> backlight -> framing -> multiPerson`
- Track W grade lattice: `standard > estimate > reject`
- warning downgrade: `PARTIAL_OCCLUSION`, `WEAK_BACKLIGHT`, `FRAMING_SUBOPTIMAL`는 최저 `estimate`까지 하향
- hard reject: `RESOLUTION_REJECT`, `SEVERE_OCCLUSION`, `STRONG_BACKLIGHT`, `OUT_OF_FRAME`, `MULTI_PERSON_DETECTED`는 즉시 `reject`
- confidence penalty:
  - `PARTIAL_OCCLUSION`: `-0.15`
  - `WEAK_BACKLIGHT`: `-0.10`
  - `FRAMING_SUBOPTIMAL`: `-0.10`
  - hard reject: `0.0`

## 4. QualityGateState / reducer action 모델

- 상태: `pending`, `pass`, `warn`, `reject`, `stale`, `paused`
- 상태 우선순위: `paused > reject > stale > warn > pass > pending`
- reducer action: `VERDICT`, `TICK`, `PAUSE`, `RESUME`
- stale 기준: `timestampMs - lastVerdictMs > 1000ms`
- 카운터 규칙:
  - `stablePassCount`: reject verdict, stale 전이, paused 전이 시 0 리셋
  - `consecutiveRejectCount`: `TICK(1Hz)`에서만 증감, stale/paused 전이 시 0 리셋
  - `consecutiveRejectCount >= 3`이면 `userInputRecommended=true`, `recommendedAction=prompt_user_input`

## 5. Boundary fixture matrix

| 항목 | 경계값 |
|------|--------|
| visibility | `0.3`, `0.5` |
| luma ratio | `0.4`, `0.6` |
| vertical coverage | `0.4`, `0.6`, `0.95`, `0.98` |
| horizontal center | `0.2`, `0.3`, `0.7`, `0.8` |
