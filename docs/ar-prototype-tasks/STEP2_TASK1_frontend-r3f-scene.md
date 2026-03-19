# STEP 2 - TASK 1: Frontend R3F 기본 씬 구축

## 메타정보
| 항목 | 값 |
|------|------|
| Task ID | STEP2_TASK1 |
| 선행 작업 | STEP1_TASK1 완료 |
| 병렬 그룹 | STEP 2 (TASK 2,3,4와 동시 실행 가능) |
| 작업 디렉토리 | `C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/frontend` |

## 프로젝트 컨텍스트
AR 가상 피팅 웹 앱의 프론트엔드 3D 렌더링 기초를 구축한다. React Three Fiber(R3F) 기반 Canvas에 웹캠 비디오를 배경으로 깔고, 그 위에 3D 의류 GLB 모델을 렌더링하는 기본 씬을 만든다. 이 씬은 이후 STEP 3에서 포즈 추적과 연동되고, STEP 4에서 물리 시뮬레이션이 추가된다.

## 작업 목표
1. R3F Canvas + OrthographicCamera 씬 구성
2. 웹캠 비디오를 배경 평면에 텍스처로 렌더링
3. GLB 의류 모델을 로드하여 씬에 정적 배치
4. 적절한 라이팅 설정
5. 기본 페이지 레이아웃

## 상세 작업 지시

### 1. Zustand 글로벌 상태 스토어 생성

`frontend/src/lib/store.ts`:

이 스토어는 전체 앱에서 공유되는 상태를 관리한다. 이후 STEP에서 pose 데이터, measurement 데이터 등이 추가될 예정이므로 확장 가능한 구조로 설계한다.

```typescript
import { create } from 'zustand';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

interface AppState {
  // 웹캠
  webcamReady: boolean;
  setWebcamReady: (ready: boolean) => void;

  // GLB 모델
  garmentLoaded: boolean;
  setGarmentLoaded: (loaded: boolean) => void;
  garmentUrl: string;
  setGarmentUrl: (url: string) => void;

  // 포즈 (STEP 2-4에서 구현, 여기서는 타입만 정의)
  landmarks: NormalizedLandmark[] | null;
  setLandmarks: (landmarks: NormalizedLandmark[] | null) => void;

  // 디버그
  debugMode: boolean;
  toggleDebug: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  webcamReady: false,
  setWebcamReady: (ready) => set({ webcamReady: ready }),

  garmentLoaded: false,
  setGarmentLoaded: (loaded) => set({ garmentLoaded: loaded }),
  garmentUrl: '/models/sample_garment.glb',
  setGarmentUrl: (url) => set({ garmentUrl: url }),

  landmarks: null,
  setLandmarks: (landmarks) => set({ landmarks }),

  debugMode: false,
  toggleDebug: () => set((state) => ({ debugMode: !state.debugMode })),
}));
```

### 2. 웹캠 비디오 훅 생성

`frontend/src/hooks/useWebcam.ts`:

웹캠 스트림을 관리하는 커스텀 훅. `<video>` 엘리먼트를 생성하고 스트림을 연결한다.

```typescript
import { useEffect, useRef, useCallback } from 'react';
import { useAppStore } from '@/lib/store';

interface UseWebcamOptions {
  width?: number;
  height?: number;
  facingMode?: 'user' | 'environment';
}

export function useWebcam(options: UseWebcamOptions = {}) {
  const { width = 1280, height = 720, facingMode = 'user' } = options;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const setWebcamReady = useAppStore((s) => s.setWebcamReady);

  const start = useCallback(async () => {
    try {
      // 비디오 엘리먼트 생성 (DOM에 직접 추가하지 않음 — 텍스처용)
      if (!videoRef.current) {
        const video = document.createElement('video');
        video.setAttribute('playsinline', '');
        video.setAttribute('autoplay', '');
        video.muted = true;
        videoRef.current = video;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width, height, facingMode },
        audio: false,
      });

      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setWebcamReady(true);
    } catch (err) {
      console.error('Webcam access failed:', err);
      setWebcamReady(false);
    }
  }, [width, height, facingMode, setWebcamReady]);

  const stop = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setWebcamReady(false);
  }, [setWebcamReady]);

  useEffect(() => {
    start();
    return () => stop();
  }, [start, stop]);

  return { videoRef, start, stop };
}
```

### 3. WebcamBackground 컴포넌트

`frontend/src/components/scene/WebcamBackground.tsx`:

웹캠 비디오를 Three.js 배경 평면으로 렌더링한다. OrthographicCamera의 뷰포트를 완전히 채운다.

```typescript
'use client';

import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

interface WebcamBackgroundProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

export function WebcamBackground({ videoRef }: WebcamBackgroundProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const textureRef = useRef<THREE.VideoTexture | null>(null);
  const { viewport } = useThree();

  useFrame(() => {
    if (!videoRef.current || videoRef.current.readyState < 2) return;

    // VideoTexture 생성 (최초 1회)
    if (!textureRef.current) {
      textureRef.current = new THREE.VideoTexture(videoRef.current);
      textureRef.current.minFilter = THREE.LinearFilter;
      textureRef.current.magFilter = THREE.LinearFilter;
      textureRef.current.colorSpace = THREE.SRGBColorSpace;

      if (meshRef.current) {
        (meshRef.current.material as THREE.MeshBasicMaterial).map = textureRef.current;
        (meshRef.current.material as THREE.MeshBasicMaterial).needsUpdate = true;
      }
    }

    // 텍스처 업데이트는 VideoTexture가 자동 처리
  });

  return (
    <mesh ref={meshRef} position={[0, 0, -10]} renderOrder={-1}>
      <planeGeometry args={[viewport.width, viewport.height]} />
      <meshBasicMaterial depthWrite={false} depthTest={false} />
    </mesh>
  );
}
```

### 4. GarmentModel 컴포넌트

`frontend/src/components/scene/GarmentModel.tsx`:

GLB 의류 모델을 로드하고 씬에 배치한다. 이 단계에서는 정적 배치만 수행한다. 포즈 추적 연동은 STEP 3에서 추가된다.

```typescript
'use client';

import { useRef, useEffect } from 'react';
import { useGLTF } from '@react-three/drei';
import { useAppStore } from '@/lib/store';
import * as THREE from 'three';

interface GarmentModelProps {
  url: string;
  position?: [number, number, number];
  scale?: number;
  visible?: boolean;
}

export function GarmentModel({
  url,
  position = [0, 0, 0],
  scale = 1,
  visible = true,
}: GarmentModelProps) {
  const groupRef = useRef<THREE.Group>(null);
  const { scene } = useGLTF(url);
  const setGarmentLoaded = useAppStore((s) => s.setGarmentLoaded);

  useEffect(() => {
    if (scene) {
      setGarmentLoaded(true);

      // 모델 정보 로깅 (디버그용)
      let vertexCount = 0;
      let meshCount = 0;
      scene.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          meshCount++;
          const geo = child.geometry;
          if (geo.attributes.position) {
            vertexCount += geo.attributes.position.count;
          }
          // 양면 렌더링 (의류 메시는 양면이 필요할 수 있음)
          if (child.material) {
            (child.material as THREE.Material).side = THREE.DoubleSide;
          }
        }
      });
      console.log(`[GarmentModel] Loaded: ${meshCount} meshes, ${vertexCount} vertices`);
    }

    return () => setGarmentLoaded(false);
  }, [scene, setGarmentLoaded]);

  return (
    <group ref={groupRef} position={position} scale={scale} visible={visible}>
      <primitive object={scene.clone()} />
    </group>
  );
}

// GLB 프리로드
useGLTF.preload('/models/sample_garment.glb');
```

### 5. ARScene 컨테이너 컴포넌트

`frontend/src/components/scene/ARScene.tsx`:

R3F Canvas와 모든 3D 컴포넌트를 조합하는 메인 씬 컨테이너.

```typescript
'use client';

import { Canvas } from '@react-three/fiber';
import { OrthographicCamera, Stats } from '@react-three/drei';
import { Suspense } from 'react';
import { WebcamBackground } from './WebcamBackground';
import { GarmentModel } from './GarmentModel';
import { useWebcam } from '@/hooks/useWebcam';
import { useAppStore } from '@/lib/store';

export function ARScene() {
  const { videoRef } = useWebcam({ width: 1280, height: 720 });
  const debugMode = useAppStore((s) => s.debugMode);
  const garmentUrl = useAppStore((s) => s.garmentUrl);

  return (
    <div className="relative w-full h-full">
      <Canvas
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        }}
        style={{ width: '100%', height: '100%' }}
      >
        {/* 직교 카메라: AR 오버레이에 적합 (원근 왜곡 없음) */}
        <OrthographicCamera
          makeDefault
          position={[0, 0, 100]}
          zoom={1}
          near={0.1}
          far={1000}
        />

        {/* 조명 */}
        <ambientLight intensity={0.6} />
        <directionalLight position={[5, 5, 5]} intensity={0.8} />
        <directionalLight position={[-3, 3, 2]} intensity={0.3} />

        {/* 웹캠 배경 */}
        <WebcamBackground videoRef={videoRef} />

        {/* 의류 3D 모델 */}
        <Suspense fallback={null}>
          <GarmentModel
            url={garmentUrl}
            position={[0, 0, 0]}
            scale={1}
          />
        </Suspense>

        {/* 디버그 통계 */}
        {debugMode && <Stats />}
      </Canvas>
    </div>
  );
}
```

### 6. 메인 페이지 구성

`frontend/src/app/page.tsx`:

```typescript
'use client';

import dynamic from 'next/dynamic';
import { useAppStore } from '@/lib/store';

// R3F Canvas는 SSR 불가 → dynamic import
const ARScene = dynamic(
  () => import('@/components/scene/ARScene').then((mod) => ({ default: mod.ARScene })),
  { ssr: false }
);

export default function Home() {
  const debugMode = useAppStore((s) => s.debugMode);
  const toggleDebug = useAppStore((s) => s.toggleDebug);
  const webcamReady = useAppStore((s) => s.webcamReady);
  const garmentLoaded = useAppStore((s) => s.garmentLoaded);

  return (
    <main className="w-full h-screen bg-black relative overflow-hidden">
      {/* 3D AR 씬 */}
      <ARScene />

      {/* 상태 표시 바 */}
      <div className="absolute top-4 left-4 flex gap-2 z-10">
        <span className={`px-2 py-1 rounded text-xs font-mono ${
          webcamReady ? 'bg-green-600 text-white' : 'bg-red-600 text-white'
        }`}>
          CAM {webcamReady ? 'ON' : 'OFF'}
        </span>
        <span className={`px-2 py-1 rounded text-xs font-mono ${
          garmentLoaded ? 'bg-green-600 text-white' : 'bg-yellow-600 text-white'
        }`}>
          GLB {garmentLoaded ? 'OK' : '...'}
        </span>
      </div>

      {/* 디버그 토글 */}
      <button
        onClick={toggleDebug}
        className="absolute top-4 right-4 z-10 px-3 py-1 bg-gray-800 text-white text-xs rounded hover:bg-gray-700"
      >
        {debugMode ? 'Debug ON' : 'Debug OFF'}
      </button>
    </main>
  );
}
```

### 7. 앱 레이아웃

`frontend/src/app/layout.tsx` (create-next-app이 생성했으면 수정, 없으면 생성):

```typescript
import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AR-VTON Prototype',
  description: 'Web-based AR Virtual Try-On',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body className="antialiased">{children}</body>
    </html>
  );
}
```

### 8. 글로벌 CSS 수정

`frontend/src/app/globals.css`에 다음 추가 (기존 Tailwind 지시자 유지):

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #000;
}
```

## 생성/수정 파일 목록

```
frontend/src/
├── app/
│   ├── page.tsx                 (수정)
│   ├── layout.tsx               (수정)
│   └── globals.css              (수정)
├── components/scene/
│   ├── ARScene.tsx              (신규)
│   ├── WebcamBackground.tsx     (신규)
│   └── GarmentModel.tsx         (신규)
├── hooks/
│   └── useWebcam.ts             (신규)
├── lib/
│   └── store.ts                 (신규)
└── types/                       (비어있음, 이후 STEP에서 사용)
```

## 검증 체크리스트

- [ ] `npm run dev`로 개발 서버 시작 시 에러 없음
- [ ] 브라우저에서 `http://localhost:3000` 접속 시 웹캠 권한 요청 팝업 나타남
- [ ] 웹캠 허용 후 카메라 피드가 전체 화면 배경으로 표시됨
- [ ] 웹캠 배경 위에 3D GLB 모델이 렌더링됨 (위치/크기 대략적으로 OK)
- [ ] 상단 좌측에 "CAM ON", "GLB OK" 상태 배지 표시됨
- [ ] "Debug OFF" 버튼 클릭 시 Three.js Stats(FPS) 표시됨
- [ ] 콘솔에 GLB 모델 정보 출력됨 (메시 수, 정점 수)
- [ ] 에러 없이 Hot Reload 정상 동작

## 주의사항
- R3F Canvas는 SSR과 호환되지 않으므로 반드시 `dynamic import`로 클라이언트 전용 로드한다.
- `useGLTF`는 내부적으로 `GLTFLoader`를 사용하며, Draco 압축된 GLB는 `DRACOLoader` 설정이 필요할 수 있다. TRELLIS.2 생성 GLB는 Draco 미적용이므로 기본 설정으로 충분하다.
- OrthographicCamera의 zoom 값은 viewport 크기에 따라 조정이 필요할 수 있다. STEP 3에서 좌표계를 정밀 맞출 때 재조정한다.
- `scene.clone()`을 사용하여 원본 씬 오브젝트를 보호한다. 같은 GLB를 여러 번 로드해도 충돌하지 않는다.
