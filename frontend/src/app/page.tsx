'use client';

import dynamic from 'next/dynamic';
import { Leva } from 'leva';
import { useGarmentSelector } from '@/hooks/useGarmentSelector';
import { ControlToolbar } from '@/components/ui/ControlToolbar';
import { GarmentSelector } from '@/components/ui/GarmentSelector';
import { LoadingOverlay } from '@/components/ui/LoadingOverlay';
import { StatusBar } from '@/components/ui/StatusBar';
import { useAppStore } from '@/lib/store';

const ARScene = dynamic(
  () => import('@/components/scene/ARScene').then((mod) => ({ default: mod.ARScene })),
  {
    ssr: false,
    loading: () => <LoadingOverlay message="3D 엔진을 불러오는 중..." />,
  },
);

export default function Home() {
  const webcamReady = useAppStore((s) => s.webcamReady);
  const garmentLoaded = useAppStore((s) => s.garmentLoaded);
  const debugMode = useAppStore((s) => s.debugMode);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);
  const measurementPanelOpen = useAppStore((s) => s.measurementPanelOpen);
  const setMeasurementPanelOpen = useAppStore((s) => s.setMeasurementPanelOpen);
  const physicsEnabled = useAppStore((s) => s.physicsEnabled);
  const setPhysicsEnabled = useAppStore((s) => s.setPhysicsEnabled);
  const incrementPhysicsReset = useAppStore((s) => s.incrementPhysicsReset);
  const isMeasuring = useAppStore((s) => s.isMeasuring);
  const measurements = useAppStore((s) => s.measurements);
  const garmentSelector = useGarmentSelector();

  const handleToggleMeasurementPanel = (): void => {
    setMeasurementPanelOpen(!measurementPanelOpen);
  };

  return (
    <main className="relative flex h-screen w-full overflow-hidden bg-black text-white">
      <Leva hidden={!debugMode} collapsed titleBar={{ title: '가상 피팅 디버그' }} />

      {/* 모바일 사이드바 배경 오버레이 */}
      {sidebarOpen && (
        <button
          type="button"
          aria-label="의류 선택 패널 닫기"
          onClick={() => setSidebarOpen(false)}
          className="absolute inset-0 z-30 bg-black/45 backdrop-blur-sm md:hidden"
        />
      )}

      {/* 의류 선택 사이드바 */}
      {sidebarOpen && (
        <aside className="fixed inset-y-0 left-0 z-40 w-[min(22rem,calc(100vw-1.5rem))] border-r border-white/10 bg-gray-900 shadow-lg md:relative md:z-20 md:w-80 md:shrink-0">
          <GarmentSelector onClose={() => setSidebarOpen(false)} {...garmentSelector} />
        </aside>
      )}

      {/* 메인 콘텐츠 영역 */}
      <div className="relative flex-1">
        <ARScene />

        <StatusBar
          webcamReady={webcamReady}
          garmentLoaded={garmentLoaded}
          debugMode={debugMode}
        />

        <ControlToolbar
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          sidebarOpen={sidebarOpen}
          physicsEnabled={physicsEnabled}
          measurePanelOpen={measurementPanelOpen}
          measureStateLabel={
            isMeasuring ? '측정중' : measurements ? '완료' : measurementPanelOpen ? '준비' : '대기'
          }
          measureActive={measurementPanelOpen || isMeasuring}
          onMeasure={handleToggleMeasurementPanel}
          onPhysicsChange={setPhysicsEnabled}
          onReset={incrementPhysicsReset}
        />
      </div>
    </main>
  );
}
