This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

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
