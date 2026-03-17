# Phase 0 점검 체크리스트 — dev 병합 + ever/ 마이그레이션

## 1. 대상 작업

- 기준 문서: `docs/plans/task.md`
- 점검 대상: Phase 0 (dev 병합 + ever/ 마이그레이션)
- 점검 원칙: 비전 코드가 `ever/frontend/`에서 빌드/테스트 통과하고, `/fit-test` 라우트에서 동작해야 한다.

## 2. 병합 + 코드 이동

- [ ] `git merge origin/dev` 완료, 충돌 해소됨.
- [ ] `ever/frontend/lib/vision/` 에 비전 모듈 전체가 존재한다 (body-measurement, quality-gate, camera 등).
- [ ] `ever/frontend/app/fit-test/` 에 하네스 페이지가 존재한다 (page.tsx, hooks/, components/).
- [ ] 하네스 내부 import 경로가 `ever/frontend/lib/vision/`을 가리킨다.

## 3. 설정 + 의존성 통합

- [ ] `ever/frontend/package.json`에 `@mediapipe/tasks-vision`, `vitest` 등 비전 의존성이 추가되었다.
- [ ] `pnpm install` 성공, lock 파일 갱신됨.
- [ ] `ever/frontend/vitest.config.ts`가 `include: ['lib/**/*.test.ts']`를 포함한다.
- [ ] `ever/frontend/tsconfig.json`의 `strict: true`, path alias `@/*` 설정이 비전 코드와 호환된다.

## 4. 라우트 + UI 전환

- [ ] `/fit-test` 라우트에서 카메라 → 포즈 → QualityGate → 측정 플로우가 동작한다.
- [ ] FPS, landmark count, gate verdict 등 디버그 수치가 **오버레이 패널**로 표시된다.
- [ ] 오버레이 패널이 접힘/펼침 토글 동작한다 (기본: 접힘).
- [ ] 카메라 피드가 메인 영역 전체에 표시된다.

## 5. 빌드 + 테스트

- [ ] `pnpm build` 통과 (ever/frontend/).
- [ ] `pnpm test` 통과, 기존 472건 unit test 회귀 없음.
- [ ] `autofit/frontend/` 디렉토리가 정리되었다 (잔여 비전 코드 없음).
