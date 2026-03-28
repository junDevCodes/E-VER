'use client';

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  EverTrackedGarment,
  type GarmentLoadState,
} from '@ssafy-mhk/e-ver';
import { useCallback } from 'react';

import { useAppStore } from '@/lib/ar/store';
import type { GarmentScaleParams } from '@/types/ar-measurement';
import type { ClothParams } from '@/types/physics';

interface AnimatedGarmentProps {
  url: string;
  landmarks: NormalizedLandmark[] | null;
  worldLandmarks: NormalizedLandmark[] | null;
  poseFrameWidth: number;
  poseFrameHeight: number;
  garmentScale?: GarmentScaleParams | null;
  enableRuntimeBoneFallback: boolean;
  physicsEnabled: boolean;
  physicsParams: ClothParams;
  physicsResetVersion: number;
}

export function AnimatedGarment({
  url,
  landmarks,
  worldLandmarks,
  poseFrameWidth,
  poseFrameHeight,
}: AnimatedGarmentProps) {
  const debugMode = useAppStore((state) => state.debugMode);
  const setGarmentLoaded = useAppStore((state) => state.setGarmentLoaded);
  const setGarmentError = useAppStore((state) => state.setGarmentError);

  const handleLoadStateChange = useCallback(
    ({ loaded, error }: GarmentLoadState) => {
      setGarmentLoaded(loaded);
      setGarmentError(error);
    },
    [setGarmentError, setGarmentLoaded],
  );

  return (
    <EverTrackedGarment
      url={url}
      landmarks={landmarks}
      worldLandmarks={worldLandmarks}
      poseFrameWidth={poseFrameWidth}
      poseFrameHeight={poseFrameHeight}
      debugMaterials={debugMode}
      onLoadStateChange={handleLoadStateChange}
    />
  );
}
