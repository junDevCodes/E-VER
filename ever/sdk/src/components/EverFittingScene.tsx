"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";

import { OrthographicCamera, Stats } from "@react-three/drei";

import type { UseBodyPresetSelectionOptions } from "../types/bodyPreset";
import type { GarmentRenderAdjustment } from "../types/garment";
import {
  type EverFittingOptions,
  type EverFittingRuntimeState,
  useEverFitting,
} from "../hooks/useEverFitting";
import { EverCanvas } from "./EverCanvas";
import {
  EverTrackedGarment,
  type GarmentLoadState,
} from "./EverTrackedGarment";
import { WebcamPlaneBackground } from "./WebcamPlaneBackground";

export interface EverFittingSceneProps
  extends Pick<
    EverFittingOptions,
    | "enabled"
    | "width"
    | "height"
    | "facingMode"
    | "mockMode"
    | "modelComplexity"
    | "numPoses"
    | "minDetectionConfidence"
    | "minTrackingConfidence"
    | "outputSegmentationMasks"
    | "viewportWidth"
    | "viewportHeight"
    | "measurementEnabled"
    | "autoStartMeasurement"
    | "measurementConfig"
    | "fitType"
    | "garmentScaleHint"
  > {
  garmentUrl: string | null;
  bodyPresetOptions?: UseBodyPresetSelectionOptions;
  className?: string;
  style?: CSSProperties;
  garmentRenderAdjustment?: GarmentRenderAdjustment | null;
  debugMaterials?: boolean;
  showEnvironment?: boolean;
  showStats?: boolean;
  showWebcamBackground?: boolean;
  onCanvasReadyChange?: (ready: boolean) => void;
  onRuntimeStateChange?: (state: EverFittingRuntimeState) => void;
  onGarmentLoadStateChange?: (state: GarmentLoadState) => void;
}

function CanvasReadySignal({
  onReady,
}: {
  onReady?: (ready: boolean) => void;
}) {
  useEffect(() => {
    onReady?.(true);

    return () => {
      onReady?.(false);
    };
  }, [onReady]);

  return null;
}

function SceneBackground() {
  return <color attach="background" args={["#000000"]} />;
}

export function EverFittingScene({
  garmentUrl,
  enabled = true,
  width = 1280,
  height = 720,
  facingMode = "user",
  mockMode = false,
  modelComplexity,
  numPoses,
  minDetectionConfidence,
  minTrackingConfidence,
  outputSegmentationMasks,
  viewportWidth = 0,
  viewportHeight = 0,
  measurementEnabled = true,
  autoStartMeasurement = false,
  measurementConfig,
  fitType = "regular",
  garmentScaleHint = null,
  bodyPresetOptions,
  className,
  style,
  garmentRenderAdjustment = null,
  debugMaterials = false,
  showEnvironment = false,
  showStats = false,
  showWebcamBackground = true,
  onCanvasReadyChange,
  onRuntimeStateChange,
  onGarmentLoadStateChange,
}: EverFittingSceneProps) {
  const {
    videoRef,
    webcamReady,
    webcamError,
    startWebcam,
    stopWebcam,
    isTrackerReady,
    landmarks,
    worldLandmarks,
    poseRig,
    confidence,
    fps,
    isTracking,
    drawLandmarks,
    silhouetteWidths,
    segmentationMaskRef,
    poseFrameWidth,
    poseFrameHeight,
    detectedPersonCount,
    lockedPersonId,
    trackingQuality,
    config,
    measurements,
    sizeRecommendation,
    garmentScale,
    finalGarmentScale,
    bodyMorphResult,
    isMeasuring,
    canMeasure,
    startMeasurement,
    updateConfig,
    bodyPresetSelection,
    bodyPresetLoading,
    bodyPresetError,
  } = useEverFitting({
    enabled,
    width,
    height,
    facingMode,
    mockMode,
    modelComplexity,
    numPoses,
    minDetectionConfidence,
    minTrackingConfidence,
    outputSegmentationMasks,
    viewportWidth,
    viewportHeight,
    measurementEnabled,
    autoStartMeasurement,
    measurementConfig,
    bodyPresetOptions,
    fitType,
    garmentScaleHint,
  });
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null);
  const handleVideoRef = useCallback(
    (node: HTMLVideoElement | null): void => {
      videoRef.current = node;
      setVideoElement(node);
    },
    [videoRef],
  );
  const runtimeState = useMemo<EverFittingRuntimeState>(
    () => ({
      videoRef,
      webcamReady,
      webcamError,
      startWebcam,
      stopWebcam,
      isTrackerReady,
      landmarks,
      worldLandmarks,
      poseRig,
      confidence,
      fps,
      isTracking,
      drawLandmarks,
      silhouetteWidths,
      segmentationMaskRef,
      poseFrameWidth,
      poseFrameHeight,
      detectedPersonCount,
      lockedPersonId,
      trackingQuality,
      config,
      measurements,
      sizeRecommendation,
      garmentScale,
      finalGarmentScale,
      bodyMorphResult,
      isMeasuring,
      canMeasure,
      startMeasurement,
      updateConfig,
      bodyPresetSelection,
      bodyPresetLoading,
      bodyPresetError,
    }),
    [
      videoRef,
      webcamReady,
      webcamError,
      startWebcam,
      stopWebcam,
      isTrackerReady,
      landmarks,
      worldLandmarks,
      poseRig,
      confidence,
      fps,
      isTracking,
      drawLandmarks,
      segmentationMaskRef,
      silhouetteWidths,
      poseFrameWidth,
      poseFrameHeight,
      detectedPersonCount,
      lockedPersonId,
      trackingQuality,
      config,
      measurements,
      sizeRecommendation,
      garmentScale,
      finalGarmentScale,
      bodyMorphResult,
      isMeasuring,
      canMeasure,
      startMeasurement,
      updateConfig,
      bodyPresetSelection,
      bodyPresetLoading,
      bodyPresetError,
    ],
  );

  useEffect(() => {
    onRuntimeStateChange?.(runtimeState);
  }, [onRuntimeStateChange, runtimeState]);

  return (
    <div
      className={className}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        ...style,
      }}
    >
      <video
        ref={handleVideoRef}
        autoPlay
        playsInline
        muted
        style={{ display: "none" }}
      />
      <EverCanvas
        showEnvironment={showEnvironment}
        useDefaultLights={false}
        enableOrbitControls={false}
      >
        <CanvasReadySignal onReady={onCanvasReadyChange} />
        <SceneBackground />
        <OrthographicCamera
          makeDefault
          position={[0, 0, 100]}
          zoom={180}
          near={0.1}
          far={1000}
        />
        <ambientLight intensity={0.95} />
        <directionalLight position={[4, 6, 8]} intensity={1.15} />
        <directionalLight position={[-5, 4, 6]} intensity={0.45} />
        <hemisphereLight args={["#ffffff", "#7d8aa6", 0.35]} />
        {showWebcamBackground ? (
          <WebcamPlaneBackground
            videoElement={videoElement}
            webcamReady={webcamReady}
          />
        ) : null}
        {enabled && garmentUrl ? (
          <EverTrackedGarment
            url={garmentUrl}
            landmarks={landmarks}
            worldLandmarks={worldLandmarks}
            poseFrameWidth={poseFrameWidth}
            poseFrameHeight={poseFrameHeight}
            garmentScale={finalGarmentScale}
            renderAdjustment={garmentRenderAdjustment}
            debugMaterials={debugMaterials}
            onLoadStateChange={onGarmentLoadStateChange}
          />
        ) : null}
        {showStats ? <Stats /> : null}
      </EverCanvas>
    </div>
  );
}
