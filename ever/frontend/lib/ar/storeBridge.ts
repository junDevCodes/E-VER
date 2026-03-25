'use client';

import { useEffect } from 'react';
import { useAppStore } from '@/lib/ar/store';

/**
 * EverStore(SDK) -> AR AppStore 의류 URL 동기화 브릿지.
 *
 * 홈 패널에서 SDK store의 activeGarmentUrl이 바뀌면
 * AR store의 garmentUrl도 함께 갱신해 ARScene이 같은 GLB를 렌더링한다.
 */
export function useStoreBridge(externalGarmentUrl: string | null) {
  const setGarmentUrl = useAppStore((s) => s.setGarmentUrl);

  useEffect(() => {
    if (!externalGarmentUrl) {
      return;
    }

    setGarmentUrl(externalGarmentUrl);
  }, [externalGarmentUrl, setGarmentUrl]);
}
