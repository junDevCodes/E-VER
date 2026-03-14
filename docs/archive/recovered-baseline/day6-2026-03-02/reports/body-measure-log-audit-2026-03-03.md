# BodyScale 실측 로그 이상 분석 (2026-03-03)

대상 로그: `docs/archive/day6-2026-03-02/logs/body_measure_matrix_log.json`

## 1) 관찰된 이상 징후

1. `SESSION_RESTORED` 이벤트가 다수 반복 발생
   - 세션 복구 이벤트가 여러 시점에 누적되어 로그 해석 시 단일 런/다중 런이 혼재됨.
2. `BODYSCALE_BETA_MEASURED` 이벤트 스키마가 혼재
   - 구버전 필드(`assumedDistanceMm`, `refHeightCm`)와 신버전 필드(`scaleCmPerPx`, `scaleSource`, `mode`)가 같은 파일에 공존.
3. 품질 게이트 reject 구간 인접 시점에도 BodyScale pass 이벤트가 기록
   - `gateStatus=reject(UNSTABLE_POSE)` 직후에 `BODYSCALE_BETA_MEASURED: pass` 케이스 관찰.
4. 측정 이벤트에 신규 치수 필드 부재
   - 어깨/허리 너비·둘레가 UI/서버에는 존재하나 `BODYSCALE_BETA_MEASURED` 이벤트 payload에 미기록.

## 2) 원인 분석

### A. 세션 누적/혼재

- `app.js`는 `sessionStorage`에서 이전 런타임 로그를 복원(`restoreRuntimeLogs`)한 뒤 `SESSION_RESTORED`를 다시 적재한다.
- 로그 export 시 현재 세션 로그와 복원 로그를 구분하지 않고 동일 배열(`logs`)로 내보낸다.
- 결과적으로 단일 실측 파일 안에 서로 다른 코드 버전/시나리오의 이벤트가 섞인다.

### B. stale 랜드마크 측정 가능성

- 포즈 미검출(`NO_LANDMARKS`) 시 품질 스냅샷은 reject 방향으로 가지만, BodyScale 상태는 매 프레임 초기화되지 않는다.
- `triggerBodyScaleMeasurement()`는 측정 시점에 최신 랜드마크 신선도(freshness) 검증이 없다.
- 따라서 랜드마크가 순간 소실된 상태에서 직전 프레임 값을 재사용해 측정될 수 있다.

### C. ref 입력 자동 초기화 부작용

- 측정 성공 후 `refHeightCm`를 자동으로 null 초기화한다.
- 사용자가 의도하지 않아도 다음 측정이 `world_landmark` 또는 fallback 소스로 바뀌어 값이 급변할 수 있다.

### D. 이벤트 스키마 운영 부채

- `BODYSCALE_BETA_MEASURED`에 schema/version 필드가 없어, 과거/현재 이벤트 구조를 파싱 시 구분하기 어렵다.

## 3) 수정 방향

1. 세션 누적 제어
   - 세션 시작 시 기본값은 로그 클리어(또는 `includeRestoredLogs` 토글)로 단일 런 보장.
   - export payload에 `sessionId`, `logSchemaVersion`, `restoredLogCount`를 분리 기록.
2. 측정 신선도 가드
   - BodyScale 상태에 `lastLandmarkTsMs` 추가.
   - 측정 시 `now - lastLandmarkTsMs <= threshold` 조건 미충족이면 측정 차단.
   - 포즈 미검출 프레임에서 BodyScale 상태를 즉시 reset.
3. ref 초기화 정책 변경
   - 자동 초기화 제거(명시적 사용자 액션으로만 초기화).
4. 이벤트 스키마 통일
   - `BODYSCALE_BETA_MEASURED` payload에 최소 공통 필드 고정:
     - `logSchemaVersion`
     - `mode`
     - `scaleSource`
     - `scaleCmPerPx`
     - `shoulderWidthCm`, `waistWidthCm`
     - `shoulderCircumferenceCm`, `waistCircumferenceCm`
     - `alignmentSnapshot`(head/foot/span/stableFrames)

## 4) 결론

- 이번 로그의 "이상"은 단일 알고리즘 오류라기보다,
  1) 세션 복원 누적으로 인한 로그 혼재,
  2) 포즈 미검출 시 stale 상태 방어 부족,
  3) ref 자동 초기화로 인한 scale source 변경
  이 복합적으로 겹친 운영/계측 문제다.
- 따라서 다음 구현 우선순위는 **측정 안정성 가드 + 로그 스키마 단일화**다.
