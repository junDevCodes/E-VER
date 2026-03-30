# 05. Frontend and SDK Porting

이 문서는 Next.js frontend와 `@ssafy-mhk/e-ver` SDK의 구조, 빌드 방식, 환경변수, 테스트, tarball 연동 구조를 실제 코드 기준으로 정리한다.

---

## 1. frontend 개요

frontend 루트는 `ever/frontend/`다.

실제 역할:

- 메인 랜딩 및 소개 페이지
- 업체용 의류 업로드/카탈로그 관리 UI
- WebAR 피팅 화면
- backend API 호출
- SDK 문서/설치 예시 노출

`ever/frontend/README.md`도 일부 개요를 제공하지만, 이 문서는 실제 package/config/도커 파일 기준으로 정리한 포팅 문서다.

---

## 2. frontend 실제 스택

`ever/frontend/package.json` 기준:

| 항목 | 값 |
| --- | --- |
| `next` | `16.1.6` |
| `react` | `19.2.3` |
| `react-dom` | `19.2.3` |
| `typescript` | `^5.9.3` |
| `tailwindcss` | `^4.2.2` |
| `@playwright/test` | `^1.58.2` |
| `vitest` | `^3.2.1` |
| `packageManager` | `pnpm@9.15.9` |

3D/WebAR 관련 주요 dependency:

- `three`
- `@react-three/fiber`
- `@react-three/drei`
- `@pixiv/three-vrm`
- `@mediapipe/tasks-vision`
- `zustand`
- `leva`

---

## 3. Dockerfile 구조

### 3.1 실제 stage

`ever/frontend/Dockerfile` 기준 stage는 아래 6개다.

1. `base`
2. `sdk-build`
3. `deps`
4. `build`
5. `dev`
6. `prod`

### 3.2 왜 build context가 `ever/` 루트여야 하나

Dockerfile은 `frontend/`만 복사하지 않고 `sdk/`도 함께 복사한다.

실제 동작:

- `sdk-build` stage에서 `sdk` 먼저 설치/빌드
- `deps` stage에서 frontend install 시 `file:../sdk/.tarballs/...` 참조 해결

즉 아래처럼 `ever/` 루트에서 build해야 한다.

```bash
cd ever
docker build --target prod -f frontend/Dockerfile .
```

`ever/frontend/` 디렉터리 자체를 build context로 쓰면 SDK 참조가 깨질 수 있다.

### 3.3 dev stage

실행 명령:

```bash
pnpm dev
```

### 3.4 prod stage

실행 명령:

```bash
node server.js
```

prod stage는 `.next/standalone`과 `.next/static`, `public/`를 복사해 standalone 서버로 실행한다.

---

## 4. Next.js 설정

### 4.1 `next.config.ts` 핵심값

| 항목 | 값 |
| --- | --- |
| `output` | `standalone` |
| `experimental.externalDir` | `true` |
| `transpilePackages` | SDK + `three` + `@pixiv/*` 계열 |

### 4.2 rewrite 규칙

실제 rewrite는 다음과 같다.

```text
/api/v1/:path* -> http://localhost:8000/api/v1/:path*
/assets/:path* -> /api/assets/:path*
/static/:path* -> /api/static/:path*
```

이 rewrite는 frontend 단독 로컬 실행 시 의미가 크다. Docker Compose 개발 환경에서는 대개 `http://localhost`로 Nginx를 통하기 때문에 Nginx proxy가 먼저 적용된다.

### 4.3 이미지 remotePatterns

현재 `via.placeholder.com`만 허용되어 있다. 외부 이미지 소스를 늘릴 경우 `next.config.ts` 수정이 필요하다.

---

## 5. frontend 환경변수

### 5.1 공식 예제 파일 기준

`ever/frontend/.env.example`:

- `NEXT_PUBLIC_TEST_API_HOST`
- `NEXT_PUBLIC_EVER_API_BASE_URL`
- `NEXT_PUBLIC_ENABLE_AVATAR_TRYON`
- `NEXT_PUBLIC_ENABLE_RUNTIME_BONE_FALLBACK`
- `NEXT_PUBLIC_DEFAULT_BODY_GENDER`
- `NEXT_PUBLIC_BODY_PRESET_RENDER_MODE`
- `NEXT_PUBLIC_E2E_MOCKS`

### 5.2 코드 grep 기준 추가 사용 변수

- `NEXT_PUBLIC_EVER_API_KEY`
- `NEXT_PUBLIC_PROMO_VIDEO_URL`
- `INTERNAL_ASSET_LAB_ENABLED`

### 5.3 값별 의미

| 변수 | 사용 의미 |
| --- | --- |
| `NEXT_PUBLIC_EVER_API_BASE_URL` | backend API base |
| `NEXT_PUBLIC_ENABLE_AVATAR_TRYON` | 아바타 렌더링 경로 on/off |
| `NEXT_PUBLIC_ENABLE_RUNTIME_BONE_FALLBACK` | bone fallback 활성화 |
| `NEXT_PUBLIC_DEFAULT_BODY_GENDER` | 기본 body preset 성별 |
| `NEXT_PUBLIC_BODY_PRESET_RENDER_MODE` | `rigged_avatar` vs `preset-native` |
| `NEXT_PUBLIC_E2E_MOCKS` | E2E mock 모드 사용 |
| `NEXT_PUBLIC_EVER_API_KEY` | SDK 공개 API key 예시/가이드 |
| `NEXT_PUBLIC_PROMO_VIDEO_URL` | 메인 페이지 프로모 영상 |
| `INTERNAL_ASSET_LAB_ENABLED` | 내부 asset lab route 접근 허용 |

---

## 6. SDK 연동 구조

### 6.1 실제 dependency 방식

frontend는 SDK를 registry package가 아니라 tarball file dependency로 참조한다.

```json
"@ssafy-mhk/e-ver": "file:../sdk/.tarballs/ssafy-mhk-e-ver-1.0.8.tgz"
```

### 6.2 실제 tarball 파일

검증 시점 파일 존재:

- `ever/sdk/.tarballs/ssafy-mhk-e-ver-1.0.8.tgz`

### 6.3 tarball 갱신 스크립트

frontend에서 제공하는 스크립트:

- `pnpm run sdk:use-tarball`
- `pnpm run sdk:use-version -- <version>`

`sdk:use-tarball`의 실제 동작:

1. `sdk` 디렉터리에서 `pnpm build`
2. `pnpm pack --pack-destination .tarballs`
3. frontend에 해당 tarball을 `pnpm add --save-exact`

즉 SDK 소스를 고쳤으면 frontend lockfile과 dependency path도 같이 갱신될 수 있다.

---

## 7. SDK 자체 구조

### 7.1 실제 패키지 정보

`ever/sdk/package.json` 기준:

| 항목 | 값 |
| --- | --- |
| 패키지명 | `@ssafy-mhk/e-ver` |
| 버전 | `1.0.8` |
| 타입 | `module` |
| main/module | `./dist/index.es.js` |
| types | `./dist/index.d.ts` |

### 7.2 SDK build

```bash
vite build && tsc -p tsconfig.app.json
```

### 7.3 peer dependency

SDK는 다음을 consumer가 제공한다고 가정한다.

- react
- react-dom
- three
- `@react-three/fiber`
- `@react-three/drei`
- zustand
- `@mediapipe/tasks-vision`

즉 SDK 자체만 설치해도 앱이 바로 동작하는 구조는 아니며, frontend가 해당 peer를 함께 설치해야 한다.

### 7.4 SDK README 기준 핵심 모듈

- `EverClient`
- `useEverGeneration`
- `EverFittingScene`
- `EverTrackedGarment`
- `useEverFitting`
- `useBodyPresetSelection`
- `EverCanvas`

---

## 8. 테스트 구조

### 8.1 frontend test script

| script | 의미 |
| --- | --- |
| `pnpm test` | Vitest run |
| `pnpm test:unit` | Vitest run |
| `pnpm test:watch` | Vitest watch |
| `pnpm tsc` | type check |
| `pnpm lint` | eslint |

### 8.2 frontend Vitest 특징

`ever/frontend/vitest.config.ts` 기준:

- `environment: 'jsdom'`
- `setupFiles: ['./tests/general/setup.ts']`
- `include: ['lib/**/*.test.ts', 'tests/unit/**/*.test.ts']`

중요 포인트:

Vitest alias가 `@ssafy-mhk/e-ver`를 tarball이 아니라 `../sdk/src/index.ts`로 직접 바라본다.

즉 frontend unit test 성공이 곧 tarball packaging 성공을 보장하지는 않는다.

### 8.3 Playwright 상태

실제 저장소에는 아래가 존재한다.

- dependency: `@playwright/test`
- spec: `ever/frontend/tests/e2e/ar-workflow.spec.ts`

하지만 다음은 확인되지 않는다.

- `playwright.config.ts`
- npm script for Playwright

따라서 frontend 디렉터리만으로 즉시 Playwright E2E를 실행할 수 있는 완성형 구조는 아니다.

---

## 9. frontend 로컬 실행 절차

### 9.1 네이티브 실행

```bash
cd ever/frontend
corepack enable
corepack prepare pnpm@9.15.9 --activate
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

### 9.2 Docker Compose 개발 실행

```bash
cd ever
docker compose -p ever-app up -d --build frontend nginx backend
```

실제로는 `docker compose up -d --build` 전체가 더 일반적이다.

### 9.3 프로덕션 build 검증

```bash
cd ever/frontend
pnpm build
pnpm start
```

또는 Docker build 기반으로:

```bash
cd ever
docker build --target prod -f frontend/Dockerfile .
```

---

## 10. 실제로 자주 깨지는 지점

### 10.1 SDK tarball 없음

증상:

- `pnpm install --frozen-lockfile` 실패
- Docker build 실패

해결:

```bash
cd ever/frontend
pnpm run sdk:use-tarball
```

### 10.2 build context 잘못 지정

증상:

- Docker build 중 `sdk` 경로 관련 복사 실패

해결:

- 반드시 `ever/` 루트에서 `frontend/Dockerfile`을 빌드한다.

### 10.3 pnpm 버전 차이

실제 package는 `pnpm@9.15.9`를 선언하지만 Dockerfile은 `pnpm@latest`를 활성화한다. 장기적으로 재현성 이슈가 생길 수 있다.

이관 후 안정성을 높이려면 Dockerfile의 pnpm 버전을 packageManager와 맞추는 개선을 권장한다.

### 10.4 hidden env mismatch

`.env.example`에 없는 `NEXT_PUBLIC_EVER_API_KEY`, `NEXT_PUBLIC_PROMO_VIDEO_URL`, `INTERNAL_ASSET_LAB_ENABLED`가 실제 코드에서 사용된다.

즉 단순히 예제 파일만 복사하면 일부 기능/페이지가 기대대로 동작하지 않을 수 있다.

---

## 11. 프론트엔드 인수인계 체크리스트

- [ ] `pnpm install --frozen-lockfile` 성공
- [ ] SDK tarball 존재 확인
- [ ] `pnpm build` 성공
- [ ] `pnpm test` 성공
- [ ] backend API base와 CORS origin 검증 완료
- [ ] 필요 시 숨은 env 값까지 문서화 완료

---

## 12. 다음 단계

- 외부 GPU 파이프라인 상세: `06-ai-pipeline-porting.md`
- nginx/monitoring/jenkins: `07-monitoring-nginx-cicd.md`
