'use client';

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect } from 'react';
import { type PoseLandmarkLike, useEverFitting } from '@ssafy-mhk/e-ver';

import { useAppStore } from '@/lib/ar/store';
import { isE2EMockMode } from '@/lib/ar/testing/e2e';

interface UseEverFittingRuntimeOptions {
  enabled?: boolean;
  measurementEnabled?: boolean;
  autoStartMeasurement?: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
}

interface UseEverFittingRuntimeResult extends ReturnType<typeof useEverFitting> {
  landmarks: NormalizedLandmark[] | null;
  worldLandmarks: NormalizedLandmark[] | null;
}

function getLocalizedWebcamError(message: string | null): string | null {
  switch (message) {
    case 'Camera permission was denied.':
      return '카메라 권한이 거부되었습니다.';
    case 'No available camera was found.':
      return '사용 가능한 카메라를 찾을 수 없습니다.';
    case 'The camera is already in use by another app.':
      return '카메라가 이미 다른 앱에서 사용 중입니다.';
    case 'The requested camera settings are not supported.':
      return '요청한 카메라 설정을 지원하지 않습니다.';
    case 'This browser does not support camera access.':
      return '이 브라우저는 카메라 접근을 지원하지 않습니다.';
    case 'Failed to start the camera.':
      return '카메라를 시작하지 못했습니다.';
    default:
      return message;
  }
}

function toNormalizedLandmarks(
  landmarks: PoseLandmarkLike[] | null,
): NormalizedLandmark[] | null {
  if (!landmarks) {
    return null;
  }

  return landmarks.map((landmark) => ({
    x: landmark.x,
    y: landmark.y,
    z: landmark.z,
    visibility: typeof landmark.visibility === 'number' ? landmark.visibility : 0,
  }));
}

export function useEverFittingRuntime(
  options: UseEverFittingRuntimeOptions = {},
): UseEverFittingRuntimeResult {
  const {
    enabled = true,
    measurementEnabled = true,
    autoStartMeasurement = false,
    viewportWidth = 0,
    viewportHeight = 0,
  } = options;
  const e2eMockMode = isE2EMockMode();
  const setPoseTrackingState = useAppStore((state) => state.setPoseTrackingState);
  const setWebcamReady = useAppStore((state) => state.setWebcamReady);
  const setWebcamError = useAppStore((state) => state.setWebcamError);
  const setMeasurements = useAppStore((state) => state.setMeasurements);
  const setSizeRecommendation = useAppStore((state) => state.setSizeRecommendation);
  const setGarmentScale = useAppStore((state) => state.setGarmentScale);
  const setIsMeasuring = useAppStore((state) => state.setIsMeasuring);

  const fitting = useEverFitting({
    enabled,
    width: 1280,
    height: 720,
    mockMode: e2eMockMode,
    modelComplexity: 'lite',
    outputSegmentationMasks: measurementEnabled,
    viewportWidth,
    viewportHeight,
    measurementEnabled,
    autoStartMeasurement,
  });
  const normalizedLandmarks = toNormalizedLandmarks(fitting.landmarks);
  const normalizedWorldLandmarks = toNormalizedLandmarks(fitting.worldLandmarks);

  useEffect(() => {
    setWebcamReady(fitting.webcamReady);
    setWebcamError(getLocalizedWebcamError(fitting.webcamError));
  }, [fitting.webcamError, fitting.webcamReady, setWebcamError, setWebcamReady]);

  useEffect(() => {
    setPoseTrackingState({
      landmarks: normalizedLandmarks,
      poseRig: fitting.poseRig,
      poseConfidence: fitting.confidence,
      poseFps: fitting.fps,
      isTracking: fitting.isTracking,
      silhouetteWidths: fitting.silhouetteWidths,
      poseFrameWidth: fitting.poseFrameWidth,
      poseFrameHeight: fitting.poseFrameHeight,
      detectedPersonCount: fitting.detectedPersonCount,
      lockedPersonId: fitting.lockedPersonId,
      trackingQuality: fitting.trackingQuality,
    });
  }, [
    fitting.confidence,
    fitting.detectedPersonCount,
    fitting.fps,
    fitting.isTracking,
    fitting.lockedPersonId,
    fitting.poseFrameHeight,
    fitting.poseFrameWidth,
    fitting.poseRig,
    fitting.silhouetteWidths,
    fitting.trackingQuality,
    normalizedLandmarks,
    setPoseTrackingState,
  ]);

  useEffect(() => {
    setMeasurements(fitting.measurements);
    setSizeRecommendation(fitting.sizeRecommendation);
    setGarmentScale(fitting.garmentScale);
    setIsMeasuring(fitting.isMeasuring);
  }, [
    fitting.garmentScale,
    fitting.isMeasuring,
    fitting.measurements,
    fitting.sizeRecommendation,
    setGarmentScale,
    setIsMeasuring,
    setMeasurements,
    setSizeRecommendation,
  ]);

  return {
    ...fitting,
    landmarks: normalizedLandmarks,
    worldLandmarks: normalizedWorldLandmarks,
  };
}
