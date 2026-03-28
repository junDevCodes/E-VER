import { useEffect } from "react";

import type { UseBodyPresetSelectionOptions } from "../types/bodyPreset";
import type { MeasurementConfig } from "../types/measurement";
import { useBodyPresetSelection } from "./useBodyPresetSelection";
import { useMeasurement } from "./useMeasurement";
import { type PoseTrackerOptions, usePoseTracker } from "./usePoseTracker";
import { type UseWebcamOptions, useWebcam } from "./useWebcam";

export interface EverFittingOptions
  extends Pick<
      UseWebcamOptions,
      "width" | "height" | "facingMode" | "enabled" | "mockMode"
    >,
    Pick<
      PoseTrackerOptions,
      | "modelComplexity"
      | "numPoses"
      | "minDetectionConfidence"
      | "minTrackingConfidence"
      | "outputSegmentationMasks"
      | "viewportWidth"
      | "viewportHeight"
    > {
  measurementEnabled?: boolean;
  autoStartMeasurement?: boolean;
  measurementConfig?: Partial<MeasurementConfig>;
  bodyPresetOptions?: UseBodyPresetSelectionOptions;
}

export interface EverFittingResult {
  videoRef: ReturnType<typeof useWebcam>["videoRef"];
  webcamReady: boolean;
  webcamError: string | null;
  startWebcam: ReturnType<typeof useWebcam>["start"];
  stopWebcam: ReturnType<typeof useWebcam>["stop"];
  isTrackerReady: ReturnType<typeof usePoseTracker>["isTrackerReady"];
  landmarks: ReturnType<typeof usePoseTracker>["landmarks"];
  worldLandmarks: ReturnType<typeof usePoseTracker>["worldLandmarks"];
  poseRig: ReturnType<typeof usePoseTracker>["poseRig"];
  confidence: number;
  fps: number;
  isTracking: boolean;
  drawLandmarks: ReturnType<typeof usePoseTracker>["drawLandmarks"];
  silhouetteWidths: ReturnType<typeof usePoseTracker>["silhouetteWidths"];
  poseFrameWidth: number;
  poseFrameHeight: number;
  detectedPersonCount: number;
  lockedPersonId: string | null;
  trackingQuality: ReturnType<typeof usePoseTracker>["trackingQuality"];
  config: ReturnType<typeof useMeasurement>["config"];
  measurements: ReturnType<typeof useMeasurement>["measurements"];
  sizeRecommendation: ReturnType<typeof useMeasurement>["sizeRecommendation"];
  garmentScale: ReturnType<typeof useMeasurement>["garmentScale"];
  isMeasuring: boolean;
  canMeasure: boolean;
  startMeasurement: ReturnType<typeof useMeasurement>["startMeasurement"];
  updateConfig: ReturnType<typeof useMeasurement>["updateConfig"];
  bodyPresetSelection: ReturnType<typeof useBodyPresetSelection>["selection"];
  bodyPresetLoading: boolean;
  bodyPresetError: string | null;
}

export type EverFittingRuntimeState = EverFittingResult;

export function useEverFitting(
  options: EverFittingOptions = {},
): EverFittingResult {
  const {
    width = 1280,
    height = 720,
    facingMode = "user",
    enabled = true,
    mockMode = false,
    modelComplexity = "lite",
    numPoses,
    minDetectionConfidence,
    minTrackingConfidence,
    outputSegmentationMasks = true,
    viewportWidth = 0,
    viewportHeight = 0,
    measurementEnabled = true,
    autoStartMeasurement = false,
    measurementConfig,
    bodyPresetOptions,
  } = options;

  const webcam = useWebcam({
    width,
    height,
    facingMode,
    enabled,
    mockMode,
  });
  const tracker = usePoseTracker(webcam.videoRef, {
    enabled,
    modelComplexity,
    numPoses,
    minDetectionConfidence,
    minTrackingConfidence,
    outputSegmentationMasks,
    viewportWidth,
    viewportHeight,
  });
  const measurement = useMeasurement();
  const {
    config,
    measurements,
    sizeRecommendation,
    garmentScale,
    isMeasuring,
    measure,
    startMeasurement,
    updateConfig,
  } = measurement;
  const canMeasure = enabled && webcam.isReady && tracker.isTracking;
  const bodyPreset = useBodyPresetSelection(measurements, bodyPresetOptions);

  useEffect(() => {
    if (!measurementConfig) {
      return;
    }

    updateConfig(measurementConfig);
  }, [measurementConfig, updateConfig]);

  useEffect(() => {
    if (
      !measurementEnabled ||
      !autoStartMeasurement ||
      !canMeasure ||
      measurements ||
      isMeasuring
    ) {
      return;
    }

    startMeasurement();
  }, [
    autoStartMeasurement,
    canMeasure,
    measurementEnabled,
    measurements,
    isMeasuring,
    startMeasurement,
  ]);

  useEffect(() => {
    if (
      !measurementEnabled ||
      !isMeasuring ||
      !tracker.landmarks
    ) {
      return;
    }

    measure(tracker.landmarks, {
      silhouetteWidths: tracker.silhouetteWidths,
      imageWidth: tracker.poseFrameWidth || width,
      imageHeight: tracker.poseFrameHeight || height,
    });
  }, [
    height,
    measurementEnabled,
    isMeasuring,
    measure,
    tracker.landmarks,
    tracker.poseFrameHeight,
    tracker.poseFrameWidth,
    tracker.silhouetteWidths,
    width,
  ]);

  return {
    videoRef: webcam.videoRef,
    webcamReady: webcam.isReady,
    webcamError: webcam.error,
    startWebcam: webcam.start,
    stopWebcam: webcam.stop,
    isTrackerReady: tracker.isTrackerReady,
    landmarks: tracker.landmarks,
    worldLandmarks: tracker.worldLandmarks,
    poseRig: tracker.poseRig,
    confidence: tracker.confidence,
    fps: tracker.fps,
    isTracking: tracker.isTracking,
    drawLandmarks: tracker.drawLandmarks,
    silhouetteWidths: tracker.silhouetteWidths,
    poseFrameWidth: tracker.poseFrameWidth,
    poseFrameHeight: tracker.poseFrameHeight,
    detectedPersonCount: tracker.detectedPersonCount,
    lockedPersonId: tracker.lockedPersonId,
    trackingQuality: tracker.trackingQuality,
    config,
    measurements,
    sizeRecommendation,
    garmentScale,
    isMeasuring,
    canMeasure,
    startMeasurement,
    updateConfig,
    bodyPresetSelection: bodyPreset.selection,
    bodyPresetLoading: bodyPreset.loading,
    bodyPresetError: bodyPreset.error,
  };
}
