'use client';

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  type EverFittingRuntimeState,
  type PoseLandmarkLike,
} from '@ssafy-mhk/e-ver';
import { useCallback, useMemo, useRef, useState } from 'react';

import { useAppStore } from '@/lib/ar/store';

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

interface UseEverFittingSceneAdapterOptions {
  enabled?: boolean;
}

export function useEverFittingSceneAdapter(
  options: UseEverFittingSceneAdapterOptions = {},
) {
  const { enabled = true } = options;
  const webcamReady = useAppStore((state) => state.webcamReady);
  const isTrackingInStore = useAppStore((state) => state.isTracking);
  const setPoseTrackingState = useAppStore((state) => state.setPoseTrackingState);
  const setWebcamReady = useAppStore((state) => state.setWebcamReady);
  const setWebcamError = useAppStore((state) => state.setWebcamError);
  const setMeasurements = useAppStore((state) => state.setMeasurements);
  const setSizeRecommendation = useAppStore((state) => state.setSizeRecommendation);
  const setStoreGarmentScale = useAppStore((state) => state.setGarmentScale);
  const setIsMeasuring = useAppStore((state) => state.setIsMeasuring);
  const setBodyPresetSelection = useAppStore((state) => state.setBodyPresetSelection);
  const setBodyPresetError = useAppStore((state) => state.setBodyPresetError);
  const [runtimeState, setRuntimeState] = useState<EverFittingRuntimeState | null>(null);
  const emptyVideoRef = useRef<HTMLVideoElement | null>(null);

  const normalizedLandmarks = useMemo(
    () => toNormalizedLandmarks(runtimeState?.landmarks ?? null),
    [runtimeState?.landmarks],
  );
  const resolvedBodyPreset = useMemo(
    () => ({
      selection: runtimeState?.bodyPresetSelection ?? null,
      loading: runtimeState?.bodyPresetLoading ?? true,
      error: runtimeState?.bodyPresetError ?? null,
    }),
    [
      runtimeState?.bodyPresetError,
      runtimeState?.bodyPresetLoading,
      runtimeState?.bodyPresetSelection,
    ],
  );

  const handleRuntimeStateChange = useCallback(
    (nextRuntime: EverFittingRuntimeState) => {
      const nextLandmarks = toNormalizedLandmarks(nextRuntime.landmarks);

      setRuntimeState(nextRuntime);
      setWebcamReady(nextRuntime.webcamReady);
      setWebcamError(getLocalizedWebcamError(nextRuntime.webcamError));
      setPoseTrackingState({
        landmarks: nextLandmarks,
        poseRig: nextRuntime.poseRig,
        poseConfidence: nextRuntime.confidence,
        poseFps: nextRuntime.fps,
        isTracking: nextRuntime.isTracking,
        silhouetteWidths: nextRuntime.silhouetteWidths,
        poseFrameWidth: nextRuntime.poseFrameWidth,
        poseFrameHeight: nextRuntime.poseFrameHeight,
        detectedPersonCount: nextRuntime.detectedPersonCount,
        lockedPersonId: nextRuntime.lockedPersonId,
        trackingQuality: nextRuntime.trackingQuality,
      });
      setMeasurements(nextRuntime.measurements);
      setSizeRecommendation(nextRuntime.sizeRecommendation);
      setStoreGarmentScale(nextRuntime.finalGarmentScale);
      setBodyPresetSelection(nextRuntime.bodyPresetSelection);
      setBodyPresetError(nextRuntime.bodyPresetError);
      setIsMeasuring(nextRuntime.isMeasuring);
    },
    [
      setBodyPresetError,
      setBodyPresetSelection,
      setIsMeasuring,
      setMeasurements,
      setPoseTrackingState,
      setStoreGarmentScale,
      setSizeRecommendation,
      setWebcamError,
      setWebcamReady,
    ],
  );

  return {
    runtimeState,
    normalizedLandmarks,
    resolvedBodyPreset,
    videoRef: runtimeState?.videoRef ?? emptyVideoRef,
    drawLandmarks: runtimeState?.drawLandmarks ?? (() => {}),
    confidence: runtimeState?.confidence ?? 0,
    fps: runtimeState?.fps ?? 0,
    isTracking: runtimeState?.isTracking ?? false,
    config:
      runtimeState?.config ?? { referenceHeightCm: 170, weightKg: null },
    isMeasuring: runtimeState?.isMeasuring ?? false,
    measurements: runtimeState?.measurements ?? null,
    sizeRecommendation: runtimeState?.sizeRecommendation ?? null,
    startMeasurement: runtimeState?.startMeasurement ?? (() => {}),
    updateConfig: runtimeState?.updateConfig ?? (() => {}),
    canMeasure: enabled && webcamReady && isTrackingInStore,
    handleRuntimeStateChange,
  };
}
