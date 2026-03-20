'use client';

import { Suspense, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { Leva } from 'leva';
import { useRouter, useSearchParams } from 'next/navigation';
import { useFittingSession } from '@/hooks/useFittingSession';
import { useFavorites } from '@/hooks/useFavorites';
import { useGarmentSelector } from '@/hooks/useGarmentSelector';
import { useUserSession } from '@/hooks/useUserSession';
import { ControlToolbar } from '@/components/ui/ControlToolbar';
import { GarmentSelector } from '@/components/ui/GarmentSelector';
import { LoadingOverlay } from '@/components/ui/LoadingOverlay';
import { StatusBar } from '@/components/ui/StatusBar';
import { findSelectableGarmentById } from '@/lib/garmentCatalog';
import { useAppStore } from '@/lib/store';

const ARScene = dynamic(
  () => import('@/components/scene/ARScene').then((mod) => ({ default: mod.ARScene })),
  {
    ssr: false,
    loading: () => <LoadingOverlay message="3D 엔진을 불러오는 중..." />,
  },
);

function HomePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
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
  const bodyPresetSelection = useAppStore((s) => s.bodyPresetSelection);
  const preferredGarmentId = searchParams?.get('garmentId') ?? null;
  const garmentSelector = useGarmentSelector(preferredGarmentId);
  const {
    garments,
    selectedId,
    handleSelect,
  } = garmentSelector;
  const userSession = useUserSession();
  const favorites = useFavorites(userSession.accessToken);

  // 피팅 세션 생명주기 관리
  useFittingSession(
    selectedId || null,
    bodyPresetSelection?.id ?? null,
  );

  useEffect(() => {
    const preferredGarment = findSelectableGarmentById(
      garments,
      preferredGarmentId,
    );

    if (preferredGarment === null) {
      return;
    }

    if (selectedId === preferredGarment.id) {
      return;
    }

    handleSelect(preferredGarment);
  }, [
    garments,
    handleSelect,
    preferredGarmentId,
    selectedId,
  ]);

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
          <GarmentSelector
            favoriteReady={userSession.isReady}
            favoriteEnabled={userSession.isAuthenticated}
            favoriteIds={favorites.favoriteIds}
            favoriteMessage={userSession.isReady ? favorites.error : null}
            favoritePendingIds={favorites.pendingIds}
            handleFavoriteToggle={(garmentId) => favorites.toggleFavorite(garmentId)}
            onClose={() => setSidebarOpen(false)}
            {...garmentSelector}
          />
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
          favoriteLabel={
            !userSession.isReady
              ? '확인중'
              : userSession.isAuthenticated
                ? `${favorites.favoriteIds.size}개`
                : '로그인'
          }
          onOpenFavorites={() => router.push('/favorites')}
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

function HomePageFallback() {
  return (
    <main className="relative flex h-screen w-full items-center justify-center overflow-hidden bg-black text-white">
      <LoadingOverlay message="페이지를 준비하는 중..." />
    </main>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<HomePageFallback />}>
      <HomePageContent />
    </Suspense>
  );
}
