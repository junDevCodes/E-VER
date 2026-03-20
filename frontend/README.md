## 프론트엔드 개요

- 프레임워크: `Next.js 16.1.6`
- UI 런타임: `React 19.2.3`, `react-dom 19.2.3`
- 언어: `TypeScript 5`
- 런타임 요구사항: `Node.js 20.9+` (`.nvmrc`는 `20.19.0`)

## 실행 명령

```bash
pnpm install
pnpm dev
pnpm build
pnpm lint
pnpm test
pnpm test:e2e
```

개발 서버는 기본적으로 `http://localhost:3000`에서 실행됩니다.

## 주요 경로

- `src/app/layout.tsx`: 루트 레이아웃
- `src/app/page.tsx`: 시착 메인 페이지
- `src/app/favorites/page.tsx`: 즐겨찾기 페이지
- `src/components/scene/`: R3F 씬 구성 요소
- `src/hooks/`: 웹캠, 포즈 추적, 측정, 피팅 세션 훅
- `src/lib/`: 포즈, 측정, 물리, 스토어 유틸리티

## 성능 프로파일링 가이드

### Chrome DevTools Performance 측정

1. 개발 서버를 실행하고 최적화 대상 GLB를 로딩합니다.
2. Chrome DevTools의 `Performance` 탭에서 녹화를 시작합니다.
3. 포즈 추적과 의류 애니메이션을 10초 이상 동시에 동작시킵니다.
4. 녹화를 멈춘 뒤 `FPS`, `Main`, `GPU` 트랙에서 프레임 드롭과 Long Task를 확인합니다.
5. `Bottom-Up`에서 `detectForVideo`, 물리 시뮬레이션, 텍스처 갱신 구간 비중을 비교합니다.

### 확인 포인트

- `debugMode`에서 `Stats` 패널 FPS가 25 이상으로 유지되는지 확인합니다.
- 측정 패널을 닫았을 때 segmentation 관련 비용이 줄어드는지 비교합니다.
- 물리 활성화/비활성화 상태에서 `Scripting` 비중 차이를 확인합니다.

### Three.js renderer.info 확인

`src/components/scene/ARScene.tsx`의 `onCreated` 로그에서 renderer 정보를 바로 확인할 수 있습니다.

```ts
console.info('[ARScene] Canvas 초기화 완료 - renderer:', state.gl.info);
```

콘솔에서는 아래 값을 우선 확인합니다.

- `render.calls`
- `render.triangles`
- `memory.geometries`
- `memory.textures`
