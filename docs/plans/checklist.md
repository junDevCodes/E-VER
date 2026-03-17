# Phase 0~2 점검 체크리스트 — 완료

## 1. Phase 0: dev 병합 + ever/ 마이그레이션

### 병합 + 코드 이동
- [x] `git merge origin/dev` 완료, 충돌 해소됨.
- [x] `ever/frontend/lib/vision/` 에 비전 모듈 전체가 존재한다 (42파일).
- [x] `ever/frontend/app/vision-harness/` 에 하네스 페이지가 존재한다 (6파일).
  - 라우트명: `/vision-harness` (dev의 `/(main)/fit-test` 충돌 회피)
- [x] 하네스 내부 import 경로가 `ever/frontend/lib/vision/`을 가리킨다.

### 설정 + 의존성 통합
- [x] `ever/frontend/package.json`에 `@mediapipe/tasks-vision`, `vitest` 추가됨.
- [x] `pnpm install` 성공, lock 파일 갱신됨.
- [x] `ever/frontend/vitest.config.ts` — `include: ['lib/**/*.test.ts']`.
- [x] `ever/frontend/tsconfig.json` — `strict: true`, `@/*` path alias 호환.
- [x] `.gitignore` — `lib/` → `/lib/` 스코프 변경 (Python만 제외).

### 빌드 + 테스트
- [x] `pnpm build` 통과.
- [x] `pnpm test:unit` 472건 통과, 회귀 없음.
- [x] `autofit/frontend/` 디렉토리 정리됨 (git rm -rf).

## 2. Phase 1: E3-03b (K-1~K-6 해소)

- [x] K-1: `sideMeasurementData`가 `measureBody()`에 전달됨 (detectSidePose → depth 추출 → ref).
- [x] K-2: `measureBody()` 반환 `provenance`를 직접 destructure (resolveProvenance 재호출 제거).
- [x] K-3: `measureBody(measureInput as any)` → `measureBody(measureInput)` 타입 정합.
- [x] K-6: `BODY_MEASUREMENT_COMPUTED` 이벤트에 확장 7필드 포함.
- [x] V-5: provenance 하드코딩 → destructured provenance 통일.
- [x] `QualityGateVerdictLike` 도입 (quality-gate/body-measurement 타입 디커플링).
- [x] 472건 테스트 통과, 빌드 통과.

## 3. Phase 2: E5 (payload + API 전송)

### measurement-api 모듈
- [x] `API_MEASUREMENT_FIELDS` 화이트리스트 11개 필드 정의.
- [x] `buildMeasurementPayload()` — 11필드 추출, 확장 7필드/camera_distance_m/depth_model_version 제외.
- [x] `mapMethodForApi()` — `silhouette_depth` → `silhouette_bmi` MVP 매핑.
- [x] `CONFIDENCE_MAX` 상수 재사용 (매직 넘버 없음).
- [x] 값 소수점 1자리 반올림, NaN/Infinity → null 방어.

### submitMeasurement
- [x] JWT Bearer 인증 헤더.
- [x] AbortController 15초 타임아웃.
- [x] `classifyError()` 7분류 (AUTH/CONSENT/VALIDATION/UNPROCESSABLE/SESSION_NOT_FOUND/SERVER/NETWORK).
- [x] 5xx 1회 자동 재시도 (1초 딜레이).

### 테스트
- [x] 29건 단위 테스트 (payload 10건, classifyError 8건, submit 5건, mapMethod 5건, 기타 1건).
- [x] 전체 501건 통과 (472 + 29), 빌드 통과.

## 4. Phase 3: 브라우저 실측 (대기)

- [ ] 시나리오 A: `user_only` baseline
- [ ] 시나리오 B: `silhouette_bmi` 성공
- [ ] 시나리오 C: `keypoint` fallback
- [ ] 시나리오 D: QualityGate reject → `user_only` fallback
- [ ] 시나리오 E: overlay off 동작 확인
