"use client";

import { useEffect, type CSSProperties } from "react";

import { OrthographicCamera, Stats } from "@react-three/drei";

import type { UseBodyPresetSelectionOptions } from "../types/bodyPreset";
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
  debugMaterials = false,
  showEnvironment = false,
  showStats = false,
  showWebcamBackground = true,
  onCanvasReadyChange,
  onRuntimeStateChange,
  onGarmentLoadStateChange,
}: EverFittingSceneProps) {
  const fitting = useEverFitting({
    enabled,
    width,
    height,
    facingMode,
    mockMode,
    viewportWidth,
    viewportHeight,
    measurementEnabled,
    autoStartMeasurement,
    measurementConfig,
    bodyPresetOptions,
    fitType,
    garmentScaleHint,
  });

  useEffect(() => {
    onRuntimeStateChange?.(fitting);
  }, [fitting, onRuntimeStateChange]);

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
        ref={fitting.videoRef}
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
            videoRef={fitting.videoRef}
            webcamReady={fitting.webcamReady}
          />
        ) : null}
        {enabled && garmentUrl ? (
          <EverTrackedGarment
            url={garmentUrl}
            landmarks={fitting.landmarks}
            worldLandmarks={fitting.worldLandmarks}
            poseFrameWidth={fitting.poseFrameWidth}
            poseFrameHeight={fitting.poseFrameHeight}
            debugMaterials={debugMaterials}
            onLoadStateChange={onGarmentLoadStateChange}
          />
        ) : null}
        {showStats ? <Stats /> : null}
      </EverCanvas>
    </div>
  );
}
