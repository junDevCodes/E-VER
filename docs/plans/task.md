# Phase 0~3 상세 작업 계획서

## 1. 대상 작업

- 기준 문서: `docs/plans/plan.md`
- 상세화 대상: `dev 병합 + ever/ 마이그레이션` → `E3-03b` → `E5` → `브라우저 실측`
- 목적:
  - Phase 0: dev 브랜치 병합 후 비전 코드를 `ever/frontend/`로 이동하고, `/fit-test` 라우트에서 동작하게 한다.
  - Phase 1: E3-03b K-1~K-6 해소로 side pose 경로를 브라우저에서 동작시킨다.
  - Phase 2: E5 payload 구성 + API 전송 성공(2xx)까지 확인한다.
  - Phase 3: 브라우저 실측 A~E 시나리오를 수행한다.

## 2. 범위

### 포함

**Phase 0 (병합 + 마이그레이션)**:
- `git merge origin/dev` — `autofit/` → `ever/` 리네이밍 반영
- 비전 코드 이동: `autofit/frontend/lib/vision/` → `ever/frontend/lib/vision/`
- 하네스 이동: `autofit/frontend/app/vision-bootstrap/` → `ever/frontend/app/fit-test/`
- 설정 통합: vitest.config, tsconfig.json을 `ever/frontend/` 기준으로 통합
- 의존성 통합: `@mediapipe/tasks-vision` 등을 `ever/frontend/package.json` (pnpm)에 추가
- 디버그 수치(FPS, landmark count 등) → 오버레이 패널 UI로 전환
- `autofit/frontend/` 잔여 파일 정리
- `pnpm build` + `pnpm test` 통과 확인

**Phase 1 (E3-03b: K-1/K-2/K-3/K-6 해소)**:
- `useVisionHarness.ts`에 side pose 캡처 상태 머신 추가
- `measureInput` 객체에 `sideMeasurementData` 전달 (K-1)
- `measureBody()` 반환 provenance destructure 통일 (K-2)
- `measureInput as any` 타입 우회 제거 (K-3)
- `BODY_MEASUREMENT_COMPUTED` 이벤트에 확장 7필드 추가 (K-6)

**Phase 2 (E5: API 전송)**:
- MeasurementResult → API request body 매핑 (화이트리스트 11필드)
- measurement_method MVP 호환 매핑 (`silhouette_depth` → `silhouette_bmi`)
- fetch 기반 전송 모듈 (JWT Bearer, AbortController 15초 타임아웃)
- 에러 분류 7가지 + 5xx 1회 재시도
- `/fit-test` 전송 UI + 이벤트 로깅
- 단위 테스트 + 통합 검증

**Phase 3 (브라우저 실측 A~E)**:
- `/fit-test` 페이지에서 시나리오별 이벤트 로그 캡처 + 판정

### 제외

- side pose UX 고도화 (애니메이션, 음성 안내 등)
- `fitting_sessions` 생성/관리 (백엔드 소유)
- JWT 토큰 발급/갱신, `body_data_consent` UI
- K-4~K-12 낮음/정보 이슈 (코드 정리 시 일괄)
- E6 HW handoff 패키지
- `ever/frontend/` 서비스 페이지 개발 (프론트엔드 담당)

## 3. 선행 조건

- E3 코드 구현 + 코드 검증 완료 (472건 unit test, 빌드 통과)
- `SideMeasurementData`, `MeasurementInputRaw.sideMeasurementData` 정의 완료
- `detectSidePose()` 함수 구현 완료
- `silhouette_depth` 경로 + Ramanujan II 결합 둘레 구현 완료

## 4. 참조 자산

- `docs/API_SPECIFICATION.md` §POST `/api/v1/body-measurements` (L1390-1502)
- `ever/frontend/lib/vision/body-measurement/contracts.ts` — MeasurementResult, SideMeasurementData, MeasurementInputRaw
- `ever/frontend/lib/vision/body-measurement/constants.ts` — MEASUREMENT_METHODS, ACCURACY_GRADES, CORE_FIELDS, CONFIDENCE_MAX
- `ever/frontend/lib/vision/body-measurement/side-pose-detector.ts` — detectSidePose()
- `ever/frontend/app/fit-test/hooks/useVisionHarness.ts` — 측정 루프
- `ever/frontend/package.json` — pnpm 의존성 기준

> 참조 경로는 Phase 0 마이그레이션 완료 후 기준. 마이그레이션 전에는 `autofit/frontend/` 접두사.

## 5. 핵심 결정

### Phase 0 결정

#### 0-1. 디렉토리 매핑

| 이동 전 (autofit/) | 이동 후 (ever/) |
|---|---|
| `autofit/frontend/lib/vision/` | `ever/frontend/lib/vision/` |
| `autofit/frontend/lib/api/` | `ever/frontend/lib/api/` (E5에서 생성) |
| `autofit/frontend/app/vision-bootstrap/` | `ever/frontend/app/fit-test/` |
| `autofit/frontend/vitest.config.ts` | `ever/frontend/vitest.config.ts` |

#### 0-2. 패키지 매니저 + Next.js 버전

- dev: pnpm + Next.js 16. 현재 브랜치: npm + Next.js 14.
- 마이그레이션 시 `ever/frontend/package.json`에 비전 의존성 추가:
  - `@mediapipe/tasks-vision`
  - `vitest` (devDependencies)
- `pnpm install` 후 lock 파일 갱신.

#### 0-3. Next.js 14 → 16 호환

- 비전 코드(`lib/vision/`)는 순수 TS 모듈이므로 Next.js 버전 무관.
- 하네스 페이지(`app/fit-test/`)는 React Client Component. Next 16의 주요 breaking change 확인:
  - `next.config.js` → `next.config.ts` (이미 dev에서 전환됨)
  - App Router 구조는 동일. `'use client'` 디렉티브 유지.
  - `output: 'standalone'` 설정이 이미 적용됨.

#### 0-4. FPS/디버그 수치 오버레이 전환

- 기존 `/vision-bootstrap`의 디버그 섹션(FPS, landmark count, gate verdict, measurement result 등)을 **접이식 오버레이 패널**로 전환.
- 오버레이 패널 사양:
  - 기본: 접힌 상태 (FPS + 측정 상태 한 줄 요약만 표시)
  - 펼침: 전체 디버그 수치 (기존과 동일한 정보량)
  - 토글: 화면 우상단 버튼 또는 키보드 단축키
- 카메라 피드를 메인 영역에 전체 표시, 오버레이는 반투명 배경으로 위에 떠 있는 구조.

#### 0-5. 충돌 해소 전략

- dev에서 `autofit/` 삭제 vs 우리 브랜치에서 `autofit/` 수정 → 충돌 예상.
- 전략: 병합 시 dev의 삭제를 수용하되, 우리 비전 코드를 `ever/frontend/`로 복사 후 커밋.
- 구체적 순서:
  1. 비전 코드를 임시 위치에 백업 (`cp -r`)
  2. `git merge origin/dev` — 충돌 시 dev 측 수용 (autofit 삭제)
  3. 백업에서 `ever/frontend/lib/vision/`, `ever/frontend/app/fit-test/`로 복원
  4. 설정/의존성 통합 후 커밋

### Phase 1 결정 (E3-03b)

#### 1-1. side pose 캡처 상태 머신 (K-1 해소)

- 하네스에 side pose 캡처 4단계 상태:
  - `frontal_stable`: 정면 측정 안정화 완료, 측면 전환 가능
  - `awaiting_side`: 사용자에게 측면 전환 안내 표시 중
  - `side_captured`: 측면 프레임에서 depth 추출 완료
  - `disabled`: 측면 캡처 스킵 (사용자 선택 또는 자동 fallback)
- `detectSidePose()` → `SideMeasurementData` → `measureInput.sideMeasurementData` 전달.
- 측면 캡처 실패/스킵 시 `sideMeasurementData: null` → 기존 `silhouette_bmi` fallback 유지.

#### 1-2. provenance destructure 통일 (K-2 해소)

```typescript
const { result, userInputRequired, pathInfo, provenance } = measureBody(measureInput)
```
- 별도 `resolveProvenance()` 재호출 제거.

#### 1-3. as any 타입 우회 제거 (K-3 해소)

- `measureInput` 객체를 `MeasurementInputRaw` 타입에 맞게 직접 구성.
- K-1 해소(`sideMeasurementData` 추가) 후 `as any` 자동 제거 가능.

#### 1-4. COMPUTED 이벤트 확장 필드 (K-6 해소)

- `BODY_MEASUREMENT_COMPUTED` 이벤트에 7필드 추가:
  - `chest_depth_cm`, `waist_depth_cm`, `hip_depth_cm`
  - `chest_width_cm`, `waist_width_cm`, `hip_width_cm`
  - `shoulder_slope_deg`

### Phase 2 결정 (E5)

#### 2-1. measurement_method MVP 매핑

- `mapMethodForApi()`: `silhouette_depth` → `silhouette_bmi` 매핑 격리.
- 나머지(`silhouette_bmi`/`keypoint`/`user_input`)는 변환 없음.

#### 2-2. API 필드 화이트리스트

- API 명세 기존 11개 측정 필드만 포함.
- 확장 7필드, `camera_distance_m`, `depth_model_version`은 명시적 제외.

```typescript
const API_MEASUREMENT_FIELDS = [
  'shoulder_width_cm', 'chest_circumference_cm', 'waist_circumference_cm',
  'hip_circumference_cm', 'height_cm', 'arm_length_left_cm', 'arm_length_right_cm',
  'inseam_left_cm', 'inseam_right_cm', 'torso_length_cm', 'neck_to_hip_cm',
] as const
```

#### 2-3. 에러 처리 전략

| HTTP 상태 | 분류 | 대응 |
|-----------|------|------|
| 201 | 성공 | 결과 ID 표시, 전송 완료 상태 |
| 401 | `AUTH_FAILED` | 토큰 재입력 안내 |
| 403 | `CONSENT_REQUIRED` | body_data_consent 안내 |
| 400 | `VALIDATION_ERROR` | 상세 필드 에러 로깅 |
| 422 | `UNPROCESSABLE` | method 매핑 확인 안내 |
| 404 | `SESSION_NOT_FOUND` | session_id 확인 안내 |
| 5xx | `SERVER_ERROR` | 1회 자동 재시도(1초) 후 실패 표시 |
| 네트워크/타임아웃 | `NETWORK_ERROR` | AbortController 15초 타임아웃 포함 |

#### 2-4. 응답/에러 타입

```typescript
export interface MeasurementApiResponse {
  id: string              // UUID
  session_id: string
  measurement_method: string
  // ...11 measurement fields (number | null)...
  accuracy_grade: string
  confidence_score: number
  created_at: string      // ISO 8601
}

export interface MeasurementApiError {
  errorClass: SubmitErrorClass
  httpStatus: number | null   // null = 네트워크/타임아웃
  message: string
  details?: unknown
}
```

#### 2-5. 파일 구조

```text
ever/frontend/lib/api/
  measurement-api.ts            — payload 매퍼 + submitMeasurement() + 타입
  __tests__/
    measurement-api.test.ts     — 단위 테스트
```

#### 2-6. 기존 상수 재사용

- `CONFIDENCE_MAX` (constants.ts, 값 0.99) import 재사용. 매직 넘버 금지.
- `MEASUREMENT_METHODS`, `ACCURACY_GRADES` 동일 import.

#### 2-7. vitest include 패턴 확장

- `vitest.config.ts` include: `['lib/**/*.test.ts']` (lib/api/ 포함)

## 6. 세부 작업 단위

### Phase 0: dev 병합 + ever/ 마이그레이션

- 0-1. docs 변경사항 커밋 + 백업 브랜치 생성
- 0-2. `git merge origin/dev` + 충돌 해소
- 0-3. 비전 코드 `ever/frontend/lib/vision/`으로 이동
- 0-4. 하네스 `ever/frontend/app/fit-test/`로 이동 + 라우트명 변경
- 0-5. vitest.config.ts, tsconfig.json 통합
- 0-6. `ever/frontend/package.json`에 비전 의존성 추가 + `pnpm install`
- 0-7. FPS/디버그 수치 오버레이 패널 전환
- 0-8. `pnpm build` + `pnpm test` 통과 확인
- 0-9. `autofit/frontend/` 잔여 파일 정리 + 커밋

### Phase 1: E3-03b (K-1/K-2/K-3/K-6 해소)

- 1-1. side pose 캡처 상태 머신 구현 (§1-1)
- 1-2. `detectSidePose()` 프레임 루프 호출 + depth 추출
- 1-3. `sideMeasurementData` → `measureInput` 전달 (K-1)
- 1-4. provenance destructure 통일 (K-2) + as any 제거 (K-3)
- 1-5. COMPUTED 이벤트 확장 7필드 추가 (K-6)
- 1-6. 빌드 + 기존 테스트 회귀 없음 확인

### Phase 2: E5 (payload + API 전송)

- 2-1. vitest include 패턴 확장 (선행)
- 2-2. `API_MEASUREMENT_FIELDS` 화이트리스트 + `mapMethodForApi()` + `buildMeasurementPayload()`
- 2-3. `MeasurementApiResponse`/`MeasurementApiError` 타입 정의
- 2-4. `submitMeasurement()` + `classifyError()` + 5xx 재시도
- 2-5. `/fit-test` 전송 UI (endpoint/sessionId/token 입력, 전송 버튼, payload preview, 결과 표시)
- 2-6. 전송 이벤트 로깅 (SUBMITTED/SUCCESS/FAILED)
- 2-7. 단위 테스트 ~21건 + 통합 검증

### Phase 3: 브라우저 실측 A~E

- 3-1. 시나리오 A: `user_only` baseline
- 3-2. 시나리오 B: `silhouette_bmi` 성공
- 3-3. 시나리오 C: `keypoint` fallback
- 3-4. 시나리오 D: QualityGate reject → `user_only` fallback
- 3-5. 시나리오 E: overlay off 동작 확인

## 7. 실행 순서

```text
Phase 0 (병합 + 마이그레이션) ← 현재
  → Phase 1 (E3-03b: K-1~K-6 해소)
  → Phase 2 (E5: payload + API 전송)
  → Phase 3 (브라우저 실측 A~E)
```

## 8. 완료 기준

**Phase 0**:
- `ever/frontend/lib/vision/` 에서 비전 모듈이 import 정상 동작한다.
- `/fit-test` 라우트에서 카메라 → 포즈 → 측정 플로우가 동작한다.
- FPS/디버그 수치가 오버레이 패널로 표시된다.
- `pnpm build` + `pnpm test` 통과. 기존 472건 테스트 회귀 없음.
- `autofit/frontend/` 디렉토리가 정리되었다.

**Phase 1 (E3-03b)**:
- `sideMeasurementData`가 `measureBody()`에 전달되어 `silhouette_depth` 경로가 동작한다.
- `as any` 캐스팅 0건, `MeasurementInputRaw` 타입 정합.
- `measureBody()` 반환 provenance가 직접 destructure된다.
- COMPUTED 이벤트에 확장 7필드가 기록된다.

**Phase 2 (E5)**:
- `buildMeasurementPayload()`가 화이트리스트(11필드) 기반으로 정확히 변환한다.
- 확장 7필드, `camera_distance_m`, `depth_model_version`이 payload에서 제외된다.
- `silhouette_depth` → `silhouette_bmi` 매핑 동작.
- `CONFIDENCE_MAX` 상수 재사용 (매직 넘버 없음).
- `submitMeasurement()`가 JWT Bearer + AbortController 15초 타임아웃 동작.
- 에러 7분류 + 5xx 재시도 정확 동작.
- `/fit-test` 전송 UI에서 stable 결과만 전송, 이벤트 로깅 동작.
- 단위 테스트 ~21건 + 기존 테스트 통과, 빌드 통과.
- mock/실서버 대상 2xx 전송 성공.

**Phase 3 (실측)**:
- 시나리오 A~E 전체 통과, 이벤트 로그 판정 완료.

## 9. 이월 이슈 (비차단)

| ID | 우선순위 | 내용 | 처리 시점 |
|----|---------|------|----------|
| K-4 | 중간 | widthPx 파라미터명 혼동 | 코드 정리 |
| K-5 | 중간 | smoothing 확장 필드 미포함 | E3-B |
| K-7 | 낮음 | median() in-place sort | 코드 정리 |
| K-8 | 낮음 | waist Y 보간 인라인 중복 | 코드 정리 |
| K-9 | 낮음 | detectSidePose 음수 가드 | 코드 정리 |
| K-10 | 낮음 | check-resolution JSDoc stale | 코드 정리 |
| K-11 | 낮음 | QG reject provenance 하드코딩 | 코드 정리 |
| K-12 | 낮음 | dead export | 코드 정리 |

## 10. 다음 연결 작업

- E6에서 GT 로그, 예시 payload, 실패 조건, 품질 기준을 정리해 HW Track S handoff 패키지를 준비한다.
- E4는 PersonLock + BodyShapeProfile 보강으로, 독립 착수 가능.
