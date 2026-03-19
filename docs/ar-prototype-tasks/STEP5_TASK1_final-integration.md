# STEP 5 - TASK 1: 최종 통합 및 최적화

## 메타정보
| 항목 | 값 |
|------|------|
| Task ID | STEP5_TASK1 |
| 선행 작업 | STEP4 전체 (TASK 1,2,3) 완료 |
| 병렬 그룹 | STEP 5 (단독) |
| 작업 디렉토리 | `C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104` |

## 프로젝트 컨텍스트
STEP 1~4에서 구축한 모든 모듈을 하나의 완전히 작동하는 AR 가상 피팅 애플리케이션으로 통합한다. 모듈 간 데이터 흐름을 연결하고, 에러 처리를 추가하고, 성능을 최적화하고, 엔드-투-엔드 테스트를 수행한다.

### 이전 STEP 산출물 요약
| STEP | 산출물 |
|------|--------|
| 1 | 프로젝트 구조, 패키지, 브랜치, 복사된 코드 |
| 2-1 | R3F Canvas, 웹캠 배경, GLB 로드 |
| 2-2 | Blender 리깅 스크립트, 리깅된 GLB, fallback 리깅 |
| 2-3 | FastAPI 서버, CRUD API, 정적 파일 서빙 |
| 2-4 | MediaPipe Pose, Kalidokit, 스무딩, 디버그 오버레이 |
| 3-1 | Pose→의류 본 매핑, 실시간 변형, 좌표 변환 |
| 4-1 | Cloth Physics (Spring-Mass), Body Colliders, leva GUI |
| 4-2 | 신체 측정 TS 모듈, 사이즈 추천, 의류 스케일링 |
| 4-3 | UI 컴포넌트 (상태바, 툴바, 의류선택, 디버그패널) |

## 작업 목표
1. 전체 모듈 연결 (데이터 흐름 와이어링)
2. ARScene 최종 통합 (모든 컴포넌트 조합)
3. 에러 처리 및 에지 케이스 대응
4. 성능 최적화 (FPS 목표: 25+)
5. GLB 최적화 (gltf-transform)
6. 엔드-투-엔드 동작 테스트
7. Frontend ↔ Backend 연동 테스트

## 상세 작업 지시

### 1. Zustand 스토어 최종 통합

`frontend/src/lib/store.ts`를 모든 모듈의 상태를 포함하도록 최종 정리:

```typescript
import { create } from 'zustand';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { PoseRig } from '@/types/pose';
import type { BodyMeasurements, GarmentScaleParams, SizeRecommendation } from '@/types/measurement';
import type { ClothParams } from '@/types/physics';
import { DEFAULT_CLOTH_PARAMS } from '@/types/physics';

interface AppState {
  // === 웹캠 ===
  webcamReady: boolean;
  setWebcamReady: (ready: boolean) => void;

  // === GLB 모델 ===
  garmentLoaded: boolean;
  setGarmentLoaded: (loaded: boolean) => void;
  garmentUrl: string;
  setGarmentUrl: (url: string) => void;

  // === 포즈 ===
  landmarks: NormalizedLandmark[] | null;
  setLandmarks: (landmarks: NormalizedLandmark[] | null) => void;
  poseRig: PoseRig | null;
  setPoseRig: (rig: PoseRig | null) => void;
  poseConfidence: number;
  setPoseConfidence: (conf: number) => void;
  poseFps: number;
  setPoseFps: (fps: number) => void;
  isTracking: boolean;
  setIsTracking: (tracking: boolean) => void;

  // === 측정 ===
  measurements: BodyMeasurements | null;
  setMeasurements: (m: BodyMeasurements | null) => void;
  sizeRecommendation: SizeRecommendation | null;
  setSizeRecommendation: (s: SizeRecommendation | null) => void;
  garmentScale: GarmentScaleParams | null;
  setGarmentScale: (s: GarmentScaleParams | null) => void;

  // === 물리 ===
  physicsEnabled: boolean;
  setPhysicsEnabled: (enabled: boolean) => void;
  clothParams: ClothParams;
  setClothParams: (params: Partial<ClothParams>) => void;

  // === UI ===
  debugMode: boolean;
  toggleDebug: () => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  measurementPanelOpen: boolean;
  setMeasurementPanelOpen: (open: boolean) => void;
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
  poseRig: null,
  setPoseRig: (rig) => set({ poseRig: rig }),
  poseConfidence: 0,
  setPoseConfidence: (conf) => set({ poseConfidence: conf }),
  poseFps: 0,
  setPoseFps: (fps) => set({ poseFps: fps }),
  isTracking: false,
  setIsTracking: (tracking) => set({ isTracking: tracking }),

  measurements: null,
  setMeasurements: (m) => set({ measurements: m }),
  sizeRecommendation: null,
  setSizeRecommendation: (s) => set({ sizeRecommendation: s }),
  garmentScale: null,
  setGarmentScale: (s) => set({ garmentScale: s }),

  physicsEnabled: true,
  setPhysicsEnabled: (enabled) => set({ physicsEnabled: enabled }),
  clothParams: { ...DEFAULT_CLOTH_PARAMS },
  setClothParams: (params) =>
    set((state) => ({ clothParams: { ...state.clothParams, ...params } })),

  debugMode: false,
  toggleDebug: () => set((s) => ({ debugMode: !s.debugMode })),
  sidebarOpen: false,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  measurementPanelOpen: false,
  setMeasurementPanelOpen: (open) => set({ measurementPanelOpen: open }),
}));
```

### 2. ARScene 최종 통합

`frontend/src/components/scene/ARScene.tsx` 최종 버전:

STEP 2-1의 R3F Canvas에 STEP 2-4(Pose), STEP 3-1(Animation), STEP 4-1(Physics), STEP 4-2(Measurement)를 모두 연결한다.

```typescript
'use client';

import { Canvas } from '@react-three/fiber';
import { OrthographicCamera, Stats } from '@react-three/drei';
import { Suspense, useRef, useCallback } from 'react';
import { WebcamBackground } from './WebcamBackground';
import { AnimatedGarment } from './AnimatedGarment';
import { ClothPhysicsEffect } from './ClothPhysicsEffect';
import { PoseDebugOverlay } from '../pose/PoseDebugOverlay';
import { DebugPanel } from '../ui/DebugPanel';
import { MeasurementPanel } from '../measurement/MeasurementPanel';
import { useWebcam } from '@/hooks/useWebcam';
import { usePoseTracker } from '@/hooks/usePoseTracker';
import { useMeasurement } from '@/hooks/useMeasurement';
import { usePhysicsControls } from '../ui/PhysicsControls';
import { useAppStore } from '@/lib/store';
import * as THREE from 'three';

export function ARScene() {
  const { videoRef } = useWebcam({ width: 1280, height: 720 });
  const garmentMeshRef = useRef<THREE.Mesh | null>(null);

  const debugMode = useAppStore((s) => s.debugMode);
  const garmentUrl = useAppStore((s) => s.garmentUrl);
  const physicsEnabled = useAppStore((s) => s.physicsEnabled);
  const measurementPanelOpen = useAppStore((s) => s.measurementPanelOpen);
  const setMeasurementPanelOpen = useAppStore((s) => s.setMeasurementPanelOpen);

  // 포즈 추적
  const {
    poseRig,
    confidence,
    fps,
    isTracking,
    drawLandmarks,
    landmarks,
  } = usePoseTracker(videoRef, {
    enabled: true,
    modelComplexity: 'lite',
  });

  // 물리 파라미터 (leva GUI)
  const { params: clothParams, enabled: physicsGuiEnabled } = usePhysicsControls();

  // 신체 측정
  const {
    measure,
    measurements,
    sizeRecommendation,
    garmentScale,
    isMeasuring,
    updateConfig,
    config,
  } = useMeasurement();

  // 리깅된 GLB 우선, 없으면 원본
  const modelUrl = garmentUrl.includes('rigged')
    ? garmentUrl
    : garmentUrl.replace('.glb', '_rigged.glb');

  // 측정 트리거
  const handleMeasure = useCallback(() => {
    if (landmarks && landmarks.length >= 33) {
      measure(landmarks);
    }
  }, [landmarks, measure]);

  return (
    <div className="relative w-full h-full">
      {/* Three.js Canvas */}
      <Canvas
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        }}
        style={{ width: '100%', height: '100%' }}
      >
        <OrthographicCamera
          makeDefault
          position={[0, 0, 100]}
          zoom={1}
          near={0.1}
          far={1000}
        />

        <ambientLight intensity={0.6} />
        <directionalLight position={[5, 5, 5]} intensity={0.8} />
        <directionalLight position={[-3, 3, 2]} intensity={0.3} />

        {/* 웹캠 배경 */}
        <WebcamBackground videoRef={videoRef} />

        {/* 의류 3D 모델 + 포즈 애니메이션 */}
        <Suspense fallback={null}>
          <AnimatedGarment
            url={modelUrl}
            poseRig={poseRig}
          />
        </Suspense>

        {/* Cloth Physics */}
        {physicsEnabled && physicsGuiEnabled && (
          <ClothPhysicsEffect
            meshRef={garmentMeshRef}
            enabled={true}
            params={clothParams}
          />
        )}

        {debugMode && <Stats />}
      </Canvas>

      {/* HTML 오버레이 (Three.js 밖) */}

      {/* 포즈 디버그 */}
      <PoseDebugOverlay
        drawLandmarks={drawLandmarks}
        visible={debugMode}
        fps={fps}
        confidence={confidence}
        isTracking={isTracking}
      />

      {/* 디버그 패널 */}
      <DebugPanel
        visible={debugMode}
        fps={fps}
        poseRig={poseRig}
        measurements={measurements}
      />

      {/* 측정 패널 */}
      {measurementPanelOpen && (
        <div className="absolute top-16 left-4 z-30">
          <MeasurementPanel
            measurements={measurements}
            sizeRecommendation={sizeRecommendation}
            referenceHeight={config.referenceHeightCm}
            onHeightChange={(cm) => updateConfig({ referenceHeightCm: cm })}
            weight={config.weightKg}
            onWeightChange={(kg) => updateConfig({ weightKg: kg })}
            onMeasure={handleMeasure}
            isMeasuring={isMeasuring}
          />
        </div>
      )}
    </div>
  );
}
```

### 3. 메인 페이지 최종 통합

`frontend/src/app/page.tsx`에서 모든 UI + 상태를 연결:

```typescript
'use client';

import dynamic from 'next/dynamic';
import { useAppStore } from '@/lib/store';
import { GarmentSelector } from '@/components/ui/GarmentSelector';
import { ControlToolbar } from '@/components/ui/ControlToolbar';
import { StatusBar } from '@/components/ui/StatusBar';
import { LoadingOverlay } from '@/components/ui/LoadingOverlay';

const ARScene = dynamic(
  () => import('@/components/scene/ARScene').then((mod) => ({ default: mod.ARScene })),
  { ssr: false, loading: () => <LoadingOverlay message="Initializing AR Engine..." /> }
);

export default function Home() {
  const webcamReady = useAppStore((s) => s.webcamReady);
  const garmentLoaded = useAppStore((s) => s.garmentLoaded);
  const debugMode = useAppStore((s) => s.debugMode);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);
  const isTracking = useAppStore((s) => s.isTracking);

  return (
    <main className="w-full h-screen bg-black relative overflow-hidden flex">
      {sidebarOpen && (
        <aside className="w-72 h-full bg-gray-900 border-r border-gray-800 z-30 flex-shrink-0 overflow-y-auto">
          <GarmentSelector onClose={() => setSidebarOpen(false)} />
        </aside>
      )}

      <div className="flex-1 relative">
        <ARScene />

        <StatusBar
          webcamReady={webcamReady}
          garmentLoaded={garmentLoaded}
          debugMode={debugMode}
        />

        <ControlToolbar
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          sidebarOpen={sidebarOpen}
        />
      </div>
    </main>
  );
}
```

### 4. Frontend ↔ Backend 연동

프론트엔드에서 Backend API를 호출하는 서비스 모듈:

`frontend/src/lib/api.ts`:

```typescript
const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export async function fetchGarments() {
  const res = await fetch(`${API_BASE}/api/v1/garment/`);
  if (!res.ok) throw new Error('Failed to fetch garments');
  return res.json();
}

export async function uploadGarment(name: string, image?: File) {
  const formData = new FormData();
  formData.append('name', name);
  if (image) formData.append('image', image);

  const res = await fetch(`${API_BASE}/api/v1/garment/upload`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) throw new Error('Failed to upload garment');
  return res.json();
}

export async function requestRigging(garmentId: string) {
  const res = await fetch(`${API_BASE}/api/v1/garment/${garmentId}/rig`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ use_blender: true }),
  });
  if (!res.ok) throw new Error('Failed to rig garment');
  return res.json();
}

export async function processMeasurement(heightCm: number, weightKg?: number) {
  const res = await fetch(`${API_BASE}/api/v1/measurement/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ height_cm: heightCm, weight_kg: weightKg }),
  });
  if (!res.ok) throw new Error('Failed to process measurement');
  return res.json();
}
```

### 5. 환경 변수

`frontend/.env.local`:

```
NEXT_PUBLIC_API_URL=http://localhost:8000
```

### 6. 에러 바운더리

`frontend/src/components/ui/ErrorBoundary.tsx`:

```typescript
'use client';

import { Component, ReactNode } from 'react';

interface Props { children: ReactNode; }
interface State { hasError: boolean; error: Error | null; }

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-screen bg-black flex flex-col items-center justify-center text-white">
          <h2 className="text-xl font-bold text-red-400">Something went wrong</h2>
          <p className="text-gray-400 mt-2 text-sm max-w-md text-center">
            {this.state.error?.message}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 px-4 py-2 bg-blue-600 rounded hover:bg-blue-500"
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
```

### 7. GLB 최적화 (선택사항)

gltf-transform을 사용하여 GLB 파일 최적화:

```bash
# gltf-transform 설치
npm install -g @gltf-transform/cli

# Draco 압축 + 텍스처 최적화
gltf-transform optimize \
  assets/rigged/sample_garment_rigged.glb \
  frontend/public/models/sample_garment_optimized.glb \
  --compress draco

# 정점 수 감소 (필요 시)
gltf-transform simplify \
  frontend/public/models/sample_garment_optimized.glb \
  frontend/public/models/sample_garment_optimized.glb \
  --ratio 0.5
```

### 8. 엔드-투-엔드 테스트 절차

다음 순서로 전체 파이프라인을 테스트한다:

#### 8-1. Backend 시작
```bash
cd C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

#### 8-2. Frontend 시작
```bash
cd C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/frontend
npm run dev
```

#### 8-3. 테스트 체크리스트

| # | 테스트 항목 | 예상 결과 | Pass/Fail |
|---|-----------|----------|-----------|
| 1 | `http://localhost:3000` 접속 | 로딩 후 AR 화면 표시 | |
| 2 | 웹캠 권한 요청 | 권한 팝업 나타남 | |
| 3 | 웹캠 승인 후 | 카메라 피드가 전체 배경으로 표시 | |
| 4 | 3D 모델 로드 | 의류 모델이 카메라 위에 표시 | |
| 5 | 포즈 감지 | 상체 움직임에 의류가 따라 움직임 | |
| 6 | 어깨 기울임 | 의류가 같은 각도로 기울어짐 | |
| 7 | 팔 움직임 (리깅된 GLB) | 소매가 팔에 맞게 변형 | |
| 8 | 물리 시뮬레이션 | 의류 하단이 자연스럽게 드레이프 | |
| 9 | DEBUG 버튼 | 랜드마크 오버레이 + 디버그 패널 | |
| 10 | 의류 선택 사이드바 | 열기/닫기 동작, 선택 시 모델 교체 | |
| 11 | 측정 패널 | 키/체중 입력, Measure 버튼 동작 | |
| 12 | 사이즈 추천 | 측정 후 S/M/L/XL/2XL 표시 | |
| 13 | 캡처 버튼 | PNG 파일 다운로드 | |
| 14 | FPS | 20 이상 유지 | |
| 15 | Backend API | `/health`, `/api/v1/garment/` 정상 응답 | |
| 16 | 의류 업로드 | POST API → 의류 등록 성공 | |
| 17 | 리깅 API | POST rig → 리깅 실행 (Blender 있는 경우) | |

#### 8-4. 성능 프로파일링
- Chrome DevTools → Performance 탭에서 프레임 타임 확인
- 병목: MediaPipe 추론 > 물리 시뮬레이션 > 렌더링
- 물리 시뮬레이션이 병목이면 iterations 축소 또는 프록시 메시 적용

### 9. 최종 코드 정리

- 사용되지 않는 import 제거
- console.log는 개발 모드에서만 출력되도록 조건부 처리
- TypeScript strict 에러 해결
- ESLint 에러 해결

### 10. 최종 커밋

```bash
cd C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104
git add frontend/ backend/ assets/ measurement/
git commit -m "feat(ar-prototype): AR 가상 피팅 프로토타입 전체 구현

- React Three Fiber 기반 3D AR 씬
- MediaPipe Pose + Kalidokit 실시간 포즈 추적
- Blender 자동 리깅 파이프라인
- Spring-Mass Cloth Physics 시뮬레이션
- 웹캠 기반 신체 측정 + 사이즈 추천
- FastAPI 백엔드 API
- TRELLIS.2 스킵 파이프라인 (사전 생성 GLB 사용)"
```

## 생성/수정 파일 목록

```
frontend/src/
├── lib/
│   ├── store.ts                     (수정 - 최종 통합)
│   └── api.ts                       (신규)
├── components/
│   ├── scene/
│   │   └── ARScene.tsx              (수정 - 최종 통합)
│   └── ui/
│       └── ErrorBoundary.tsx        (신규)
├── app/
│   └── page.tsx                     (수정 - 최종 통합)
└── .env.local                       (신규)
```

## 검증 체크리스트 (최종)

- [ ] Frontend `npm run build` 성공 (빌드 에러 없음)
- [ ] Backend `uvicorn` 시작 성공
- [ ] 브라우저에서 웹캠 피드 배경 표시
- [ ] 3D 의류 모델 로드 및 렌더링
- [ ] 포즈 추적 동작 (사용자 움직임 추적)
- [ ] 의류가 사용자 상체에 앵커링 (위치/스케일 추적)
- [ ] (리깅 GLB) 본 기반 변형 동작
- [ ] (물리 활성) 천 시뮬레이션 효과 확인
- [ ] 측정 기능 동작 (키 입력 → 측정 → 사이즈 추천)
- [ ] 의류 선택 UI 동작
- [ ] 디버그 모드 동작
- [ ] 캡처 기능 동작
- [ ] Backend API 전체 정상 응답
- [ ] FPS 20+ 유지
- [ ] 콘솔에 치명적 에러 없음
- [ ] Git 커밋 완료

## 주의사항
- 이 STEP은 모든 이전 STEP의 산출물에 의존한다. 누락된 파일이 있으면 해당 STEP부터 재실행해야 한다.
- store.ts를 수정할 때 이전 STEP에서 정의한 필드를 삭제하지 않도록 주의한다. 추가만 수행한다.
- `ErrorBoundary`를 `layout.tsx`에 감싸면 전체 앱의 크래시를 잡을 수 있다.
- 최종 커밋 전에 `.env.local`이 `.gitignore`에 포함되어 있는지 확인한다.
- 리깅된 GLB가 없는 경우에도 위치/스케일 추적만으로 기본 AR 오버레이가 동작해야 한다. 리깅 실패를 전체 파이프라인 중단 사유로 만들지 않는다.
- 성능 문제 발생 시 우선순위: (1) MediaPipe 모델을 'lite'로 (2) 물리 iterations 축소 (3) 물리 비활성화 (4) 메시 간소화.
