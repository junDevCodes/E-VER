'use client';

import { useEffect } from 'react';
import type { GarmentAsset } from '@/lib/ar/garmentAssetCatalog';
import { useAppStore } from '@/lib/ar/store';

/**
 * 외부에서 결정한 의류 URL을 AR AppStore에 동기화하는 브릿지.
 *
 * 외부 override URL이 있으면 우선 사용하고, 없으면 기본 의류 URL을 사용한다.
 */
export function useStoreBridge(
  externalGarmentAsset: GarmentAsset | null,
  externalGarmentUrl: string | null,
  fallbackGarmentAsset: GarmentAsset,
) {
  const setGarmentUrl = useAppStore((s) => s.setGarmentUrl);
  const setGarmentScaleHint = useAppStore((s) => s.setGarmentScaleHint);
  const setGarmentRenderAdjustment = useAppStore((s) => s.setGarmentRenderAdjustment);
  const setGarmentOcclusionProfile = useAppStore((s) => s.setGarmentOcclusionProfile);

  useEffect(() => {
    const nextGarmentAsset = externalGarmentAsset ?? fallbackGarmentAsset;

    setGarmentUrl(externalGarmentUrl ?? nextGarmentAsset.modelUrl);
    setGarmentScaleHint(nextGarmentAsset.scaleHint ?? null);
    setGarmentRenderAdjustment(nextGarmentAsset.renderAdjustment ?? null);
    setGarmentOcclusionProfile(nextGarmentAsset.occlusionProfile);
  }, [
    externalGarmentAsset,
    externalGarmentUrl,
    fallbackGarmentAsset,
    setGarmentOcclusionProfile,
    setGarmentRenderAdjustment,
    setGarmentScaleHint,
    setGarmentUrl,
  ]);
}
