'use client';

/**
 * EverStore(SDK) ↔ AR AppStore 동기화 브릿지.
 *
 * ClothingList가 useEverStore.setActiveGarmentUrl(url)로 의류를 선택하면,
 * 이 훅이 해당 URL을 AR 스토어의 garmentUrl에 반영하여 ARScene이 렌더링한다.
 */
import { useEffect } from 'react';
import { useAppStore } from '@/lib/ar/store';

/**
 * 외부 garment URL을 AR 스토어에 동기화하는 훅.
 * 홈 페이지에서 한 번만 호출한다.
 */
export function useStoreBridge(externalGarmentUrl: string | null) {
  const setGarmentUrl = useAppStore((s) => s.setGarmentUrl);

  useEffect(() => {
    if (externalGarmentUrl) {
      setGarmentUrl(externalGarmentUrl);
    }
  }, [externalGarmentUrl, setGarmentUrl]);
}
