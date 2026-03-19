'use client';

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useCallback, useRef, useState } from 'react';

import { computeGarmentScale } from '@/lib/measurement/garmentScaler';
import { measureBody } from '@/lib/measurement/scaleCalculator';
import { recommendSize } from '@/lib/measurement/sizeRecommender';
import type {
  BodyMeasurements,
  GarmentScaleParams,
  MeasurementConfig,
  SilhouetteWidths,
  SizeRecommendation,
} from '@/types/measurement';
import { DEFAULT_MEASUREMENT_CONFIG } from '@/types/measurement';

interface MeasurementInputOptions {
  silhouetteWidths?: SilhouetteWidths | null;
  imageWidth?: number;
  imageHeight?: number;
}

interface UseMeasurementResult {
  measure: (
    landmarks: NormalizedLandmark[],
    options?: MeasurementInputOptions,
  ) => void;
  startMeasurement: () => void;
  measurements: BodyMeasurements | null;
  sizeRecommendation: SizeRecommendation | null;
  garmentScale: GarmentScaleParams | null;
  isMeasuring: boolean;
  updateConfig: (config: Partial<MeasurementConfig>) => void;
  config: MeasurementConfig;
}

function cloneLandmarks(
  landmarks: NormalizedLandmark[],
): NormalizedLandmark[] {
  return landmarks.map((landmark) => ({ ...landmark }));
}

function calculateAverageMotion(
  previousLandmarks: NormalizedLandmark[],
  currentLandmarks: NormalizedLandmark[],
): number {
  let totalMotion = 0;

  for (let index = 0; index < 33; index += 1) {
    const previous = previousLandmarks[index];
    const current = currentLandmarks[index];
    totalMotion += Math.abs(current.x - previous.x) + Math.abs(current.y - previous.y);
  }

  return totalMotion / 33;
}

export function useMeasurement(): UseMeasurementResult {
  const [config, setConfig] = useState<MeasurementConfig>(DEFAULT_MEASUREMENT_CONFIG);
  const [measurements, setMeasurements] = useState<BodyMeasurements | null>(null);
  const [sizeRecommendation, setSizeRecommendation] =
    useState<SizeRecommendation | null>(null);
  const [garmentScale, setGarmentScale] = useState<GarmentScaleParams | null>(null);
  const [isMeasuring, setIsMeasuring] = useState(false);

  const stableCountRef = useRef(0);
  const prevLandmarksRef = useRef<NormalizedLandmark[] | null>(null);

  const resetTrackingState = useCallback((): void => {
    stableCountRef.current = 0;
    prevLandmarksRef.current = null;
  }, []);

  const clearResults = useCallback((): void => {
    setMeasurements(null);
    setSizeRecommendation(null);
    setGarmentScale(null);
  }, []);

  const startMeasurement = useCallback((): void => {
    resetTrackingState();
    clearResults();
    setIsMeasuring(true);
  }, [clearResults, resetTrackingState]);

  const measure = useCallback(
    (
      landmarks: NormalizedLandmark[],
      options: MeasurementInputOptions = {},
    ): void => {
      if (!isMeasuring || landmarks.length < 33) {
        return;
      }

      const snapshot = cloneLandmarks(landmarks);

      if (!prevLandmarksRef.current) {
        prevLandmarksRef.current = snapshot;
        stableCountRef.current = 1;
        return;
      }

      const motion = calculateAverageMotion(prevLandmarksRef.current, snapshot);
      stableCountRef.current =
        motion < config.motionThreshold ? stableCountRef.current + 1 : 1;
      prevLandmarksRef.current = snapshot;

      if (stableCountRef.current < config.stableFrameCount) {
        return;
      }

      const result = measureBody(
        landmarks,
        config.referenceHeightCm,
        config.weightKg,
        options.silhouetteWidths ?? null,
        options.imageWidth ?? 1280,
        options.imageHeight ?? 720,
      );
      const measuredAt = new Date().toISOString();
      const nextSizeRecommendation = recommendSize(result);
      const nextGarmentScale = computeGarmentScale(result);

      setMeasurements({
        ...result,
        measuredAt,
      });
      setSizeRecommendation(nextSizeRecommendation);
      setGarmentScale(nextGarmentScale);
      setIsMeasuring(false);
      resetTrackingState();
    },
    [config, isMeasuring, resetTrackingState],
  );

  const updateConfig = useCallback((partial: Partial<MeasurementConfig>): void => {
    setConfig((previous) => ({ ...previous, ...partial }));
    resetTrackingState();
    clearResults();
    setIsMeasuring(false);
  }, [clearResults, resetTrackingState]);

  return {
    measure,
    startMeasurement,
    measurements,
    sizeRecommendation,
    garmentScale,
    isMeasuring,
    updateConfig,
    config,
  };
}
