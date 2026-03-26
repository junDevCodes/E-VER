'use client';

import { useEffect } from 'react';
import { useAppStore } from '@/lib/ar/store';

/**
 * 외부에서 결정한 의류 URL을 AR AppStore에 동기화하는 브릿지.
 *
 * 외부 override URL이 있으면 우선 사용하고, 없으면 기본 의류 URL을 사용한다.
 */
export function useStoreBridge(
  externalGarmentUrl: string | null,
  fallbackGarmentUrl: string,
) {
  const setGarmentUrl = useAppStore((s) => s.setGarmentUrl);

  useEffect(() => {
    setGarmentUrl(externalGarmentUrl ?? fallbackGarmentUrl);
  }, [externalGarmentUrl, fallbackGarmentUrl, setGarmentUrl]);
}
