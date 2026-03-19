# STEP 4 - TASK 3: UI 컴포넌트 구성

## 메타정보
| 항목 | 값 |
|------|------|
| Task ID | STEP4_TASK3 |
| 선행 작업 | STEP3_TASK1 완료 |
| 병렬 그룹 | STEP 4 (TASK 1,2와 동시 실행 가능) |
| 작업 디렉토리 | `C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/frontend` |

## 프로젝트 컨텍스트
AR 가상 피팅 프로토타입의 사용자 인터페이스를 구성한다. 메인 AR 뷰 위에 컨트롤 패널, 의류 선택 UI, 디버그 도구, 캡처 기능 등을 추가하여 완전한 사용자 경험을 만든다.

STEP 4의 다른 TASK(물리 엔진, 측정 모듈)와 병렬 작업이 가능하다. 이 TASK에서는 UI 컴포넌트 자체만 구현하고, 실제 데이터 연결은 STEP 5에서 통합한다. 각 컴포넌트는 props 인터페이스로 독립적으로 동작하도록 설계한다.

## 작업 목표
1. 메인 페이지 레이아웃 (AR 뷰 + 사이드바)
2. 의류 선택 패널
3. 디버그 오버레이 패널 (FPS, 랜드마크, 본, 물리 시각화)
4. 컨트롤 툴바 (측정, 캡처, 물리 토글)
5. 스크린샷 캡처 기능
6. 로딩/상태 표시

## 상세 작업 지시

### 1. 메인 페이지 레이아웃

`frontend/src/app/page.tsx` 전체 재구성:

```typescript
'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { GarmentSelector } from '@/components/ui/GarmentSelector';
import { ControlToolbar } from '@/components/ui/ControlToolbar';
import { StatusBar } from '@/components/ui/StatusBar';
import { LoadingOverlay } from '@/components/ui/LoadingOverlay';
import { useAppStore } from '@/lib/store';

const ARScene = dynamic(
  () => import('@/components/scene/ARScene').then((mod) => ({ default: mod.ARScene })),
  {
    ssr: false,
    loading: () => <LoadingOverlay message="Loading 3D Engine..." />,
  }
);

export default function Home() {
  const webcamReady = useAppStore((s) => s.webcamReady);
  const garmentLoaded = useAppStore((s) => s.garmentLoaded);
  const debugMode = useAppStore((s) => s.debugMode);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <main className="w-full h-screen bg-black relative overflow-hidden flex">
      {/* 사이드바: 의류 선택 */}
      {sidebarOpen && (
        <aside className="w-72 h-full bg-gray-900 border-r border-gray-800 z-30 flex-shrink-0 overflow-y-auto">
          <GarmentSelector onClose={() => setSidebarOpen(false)} />
        </aside>
      )}

      {/* 메인 AR 뷰 */}
      <div className="flex-1 relative">
        <ARScene />

        {/* 상단 상태 바 */}
        <StatusBar
          webcamReady={webcamReady}
          garmentLoaded={garmentLoaded}
          debugMode={debugMode}
        />

        {/* 하단 컨트롤 툴바 */}
        <ControlToolbar
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          sidebarOpen={sidebarOpen}
        />
      </div>
    </main>
  );
}
```

### 2. 상태 바

`frontend/src/components/ui/StatusBar.tsx`:

```typescript
'use client';

import { useAppStore } from '@/lib/store';

interface StatusBarProps {
  webcamReady: boolean;
  garmentLoaded: boolean;
  debugMode: boolean;
}

export function StatusBar({ webcamReady, garmentLoaded, debugMode }: StatusBarProps) {
  const toggleDebug = useAppStore((s) => s.toggleDebug);

  return (
    <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-4 py-2 bg-gradient-to-b from-black/60 to-transparent">
      {/* 좌측: 상태 배지 */}
      <div className="flex gap-2">
        <Badge active={webcamReady} label="CAM" />
        <Badge active={garmentLoaded} label="3D" />
      </div>

      {/* 중앙: 타이틀 */}
      <h1 className="text-white text-sm font-semibold tracking-wide">
        AR Virtual Try-On
      </h1>

      {/* 우측: 디버그 토글 */}
      <button
        onClick={toggleDebug}
        className={`px-3 py-1 rounded text-xs font-mono transition-colors ${
          debugMode
            ? 'bg-yellow-500 text-black'
            : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
        }`}
      >
        DEBUG
      </button>
    </div>
  );
}

function Badge({ active, label }: { active: boolean; label: string }) {
  return (
    <span
      className={`px-2 py-0.5 rounded text-xs font-mono ${
        active ? 'bg-green-600 text-white' : 'bg-red-800 text-gray-300'
      }`}
    >
      {label}
    </span>
  );
}
```

### 3. 컨트롤 툴바

`frontend/src/components/ui/ControlToolbar.tsx`:

```typescript
'use client';

import { useState } from 'react';

interface ControlToolbarProps {
  onToggleSidebar: () => void;
  sidebarOpen: boolean;
}

export function ControlToolbar({ onToggleSidebar, sidebarOpen }: ControlToolbarProps) {
  const [physicsEnabled, setPhysicsEnabled] = useState(true);

  const handleCapture = () => {
    // Canvas 캡처
    const canvas = document.querySelector('canvas');
    if (!canvas) return;

    const link = document.createElement('a');
    link.download = `ar-vton-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="absolute bottom-0 left-0 right-0 z-20 flex items-center justify-center gap-3 px-4 py-3 bg-gradient-to-t from-black/60 to-transparent">
      {/* 의류 선택 */}
      <ToolButton
        icon="👕"
        label="Garment"
        active={sidebarOpen}
        onClick={onToggleSidebar}
      />

      {/* 측정 (STEP4_TASK2에서 연결) */}
      <ToolButton
        icon="📏"
        label="Measure"
        onClick={() => {
          // STEP5에서 측정 모달/패널 연결
          console.log('[UI] Measure clicked');
        }}
      />

      {/* 물리 토글 */}
      <ToolButton
        icon="🌊"
        label="Physics"
        active={physicsEnabled}
        onClick={() => setPhysicsEnabled(!physicsEnabled)}
      />

      {/* 캡처 버튼 (중앙, 크게) */}
      <button
        onClick={handleCapture}
        className="w-14 h-14 rounded-full bg-white hover:bg-gray-200 flex items-center justify-center shadow-lg transition-transform hover:scale-105"
        title="Capture"
      >
        <span className="text-2xl">📸</span>
      </button>

      {/* 리셋 */}
      <ToolButton
        icon="🔄"
        label="Reset"
        onClick={() => window.location.reload()}
      />
    </div>
  );
}

function ToolButton({
  icon,
  label,
  active = false,
  onClick,
}: {
  icon: string;
  label: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-1 px-3 py-2 rounded-lg transition-colors ${
        active
          ? 'bg-blue-600/80 text-white'
          : 'bg-gray-800/60 text-gray-300 hover:bg-gray-700/60'
      }`}
    >
      <span className="text-lg">{icon}</span>
      <span className="text-[10px] font-medium">{label}</span>
    </button>
  );
}
```

### 4. 의류 선택 패널

`frontend/src/components/ui/GarmentSelector.tsx`:

```typescript
'use client';

import { useState, useEffect } from 'react';
import { useAppStore } from '@/lib/store';

interface GarmentItem {
  id: string;
  name: string;
  thumbnail: string;
  glbUrl: string;
}

interface GarmentSelectorProps {
  onClose: () => void;
}

export function GarmentSelector({ onClose }: GarmentSelectorProps) {
  const [garments, setGarments] = useState<GarmentItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const setGarmentUrl = useAppStore((s) => s.setGarmentUrl);

  // 의류 목록 로드 (API 또는 정적 데이터)
  useEffect(() => {
    // 프로토타입: 하드코딩된 목록
    const staticGarments: GarmentItem[] = [
      {
        id: 'sample-001',
        name: 'Sample T-Shirt',
        thumbnail: '/models/sample_garment.glb', // 실제로는 이미지
        glbUrl: '/models/sample_garment_rigged.glb',
      },
    ];

    // API에서도 시도
    fetch('http://localhost:8000/api/v1/garment/')
      .then((res) => res.json())
      .then((data) => {
        if (data.items && data.items.length > 0) {
          const apiGarments = data.items.map((item: any) => ({
            id: item.id,
            name: item.name,
            thumbnail: item.original_image_url || '',
            glbUrl: item.rigged_glb_url
              ? `http://localhost:8000${item.rigged_glb_url}`
              : item.glb_url
              ? `http://localhost:8000${item.glb_url}`
              : '',
          }));
          setGarments([...staticGarments, ...apiGarments]);
        } else {
          setGarments(staticGarments);
        }
      })
      .catch(() => {
        setGarments(staticGarments);
      });

    setSelectedId('sample-001');
  }, []);

  const handleSelect = (garment: GarmentItem) => {
    setSelectedId(garment.id);
    setGarmentUrl(garment.glbUrl);
  };

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-white font-bold">Select Garment</h2>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-white text-xl"
        >
          ×
        </button>
      </div>

      <div className="space-y-2">
        {garments.map((garment) => (
          <button
            key={garment.id}
            onClick={() => handleSelect(garment)}
            className={`w-full p-3 rounded-lg text-left transition-colors ${
              selectedId === garment.id
                ? 'bg-blue-600 text-white'
                : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
            }`}
          >
            <div className="font-medium text-sm">{garment.name}</div>
            <div className="text-xs text-gray-400 mt-1">ID: {garment.id}</div>
          </button>
        ))}
      </div>

      {garments.length === 0 && (
        <p className="text-gray-500 text-sm text-center py-8">
          No garments available
        </p>
      )}

      {/* TRELLIS.2 파이프라인 자리 표시 */}
      <div className="border border-dashed border-gray-700 rounded-lg p-4 text-center">
        <p className="text-gray-500 text-xs">TRELLIS.2 Pipeline</p>
        <p className="text-gray-600 text-[10px] mt-1">(Not available - using pre-generated GLB)</p>
      </div>
    </div>
  );
}
```

### 5. 로딩 오버레이

`frontend/src/components/ui/LoadingOverlay.tsx`:

```typescript
'use client';

interface LoadingOverlayProps {
  message?: string;
}

export function LoadingOverlay({ message = 'Loading...' }: LoadingOverlayProps) {
  return (
    <div className="w-full h-screen bg-black flex flex-col items-center justify-center">
      <div className="w-10 h-10 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      <p className="text-gray-400 text-sm mt-4">{message}</p>
    </div>
  );
}
```

### 6. 디버그 정보 패널

`frontend/src/components/ui/DebugPanel.tsx`:

```typescript
/**
 * 디버그 정보 패널.
 * 물리 파라미터, 포즈 데이터, 모델 정보를 실시간 표시한다.
 */
'use client';

import type { PoseRig } from '@/types/pose';
import type { BodyMeasurements } from '@/types/measurement';

interface DebugPanelProps {
  visible: boolean;
  fps: number;
  poseRig: PoseRig | null;
  measurements: BodyMeasurements | null;
  particleCount?: number;
  constraintCount?: number;
}

export function DebugPanel({
  visible,
  fps,
  poseRig,
  measurements,
  particleCount,
  constraintCount,
}: DebugPanelProps) {
  if (!visible) return null;

  return (
    <div className="absolute top-12 right-4 z-30 bg-black/80 text-green-400 p-3 rounded font-mono text-[10px] leading-relaxed w-56 max-h-[80vh] overflow-y-auto">
      <div className="text-yellow-400 font-bold mb-1">== DEBUG ==</div>

      {/* FPS */}
      <div>FPS: {fps}</div>

      {/* 포즈 */}
      <div className="mt-2 text-yellow-400">-- Pose --</div>
      {poseRig ? (
        <>
          <div>Hips: ({fmt(poseRig.hips.rotation.x)}, {fmt(poseRig.hips.rotation.y)}, {fmt(poseRig.hips.rotation.z)})</div>
          <div>Spine: ({fmt(poseRig.spine.x)}, {fmt(poseRig.spine.y)}, {fmt(poseRig.spine.z)})</div>
          <div>L.Arm: ({fmt(poseRig.leftUpperArm.x)}, {fmt(poseRig.leftUpperArm.y)})</div>
          <div>R.Arm: ({fmt(poseRig.rightUpperArm.x)}, {fmt(poseRig.rightUpperArm.y)})</div>
        </>
      ) : (
        <div className="text-red-400">No pose data</div>
      )}

      {/* 물리 */}
      {(particleCount !== undefined) && (
        <>
          <div className="mt-2 text-yellow-400">-- Physics --</div>
          <div>Particles: {particleCount}</div>
          <div>Constraints: {constraintCount}</div>
        </>
      )}

      {/* 측정 */}
      {measurements && (
        <>
          <div className="mt-2 text-yellow-400">-- Measurement --</div>
          <div>Shoulder: {measurements.shoulderWidthCm} cm</div>
          <div>Chest: {measurements.chestCircumferenceCm} cm</div>
          <div>Waist: {measurements.waistCircumferenceCm} cm</div>
        </>
      )}
    </div>
  );
}

function fmt(n: number): string {
  return n.toFixed(2);
}
```

## 생성/수정 파일 목록

```
frontend/src/
├── app/
│   └── page.tsx                     (수정 - 전체 레이아웃)
├── components/ui/
│   ├── StatusBar.tsx                (신규)
│   ├── ControlToolbar.tsx           (신규)
│   ├── GarmentSelector.tsx          (신규)
│   ├── LoadingOverlay.tsx           (신규)
│   └── DebugPanel.tsx               (신규)
```

## 검증 체크리스트

- [ ] 메인 페이지가 전체 화면 AR 뷰 + 오버레이 UI로 구성됨
- [ ] 상단 상태 바에 CAM/3D 상태 배지 표시
- [ ] DEBUG 버튼 동작 (토글)
- [ ] 하단 컨트롤 툴바에 Garment/Measure/Physics/Capture/Reset 버튼
- [ ] 의류 선택 사이드바 열기/닫기 동작
- [ ] 의류 선택 시 GLB URL이 변경되어 모델 교체
- [ ] 캡처 버튼 클릭 시 PNG 파일 다운로드
- [ ] 로딩 오버레이 표시 (Canvas 로드 중)
- [ ] 디버그 패널에 포즈/물리/측정 데이터 실시간 표시
- [ ] 모든 UI가 모바일/데스크톱에서 깨지지 않음

## 주의사항
- UI 컴포넌트는 기능 모듈과 느슨하게 결합되어야 한다. props로 데이터를 받고, 콜백으로 이벤트를 전달하는 구조.
- 캡처 기능은 `Canvas.toDataURL()`을 사용하므로 Canvas의 `preserveDrawingBuffer: true` 설정이 필수 (STEP2_TASK1의 ARScene에서 설정됨).
- 의류 선택 시 API 호출이 실패해도 정적 목록으로 폴백한다.
- leva GUI와 커스텀 디버그 패널이 겹칠 수 있다. leva는 물리 파라미터 조정용, DebugPanel은 읽기 전용 정보 표시용으로 역할을 분리한다.
- 이모지 아이콘은 프로토타입용이다. 프로덕션에서는 lucide-react 등 아이콘 라이브러리로 교체한다.
