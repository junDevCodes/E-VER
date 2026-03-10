import { useRef } from "react";
import { useWebcam } from "../hooks/useWebcam";
import { useFpsCounter } from "../hooks/useFpsCounter";
import { usePoseEstimation } from "../hooks/usePoseEstimation";
import { DebugOverlay } from "./DebugOverlay";
import { ARScene } from "./ar/ARScene";
import { WebcamBackground } from "./ar/WebcamBackground";
import { PoseDriver } from "./ar/PoseDriver";
import { SkeletonAvatar } from "./ar/SkeletonAvatar";
import { GarmentMesh3D } from "./ar/GarmentMesh3D";
import { GarmentModel } from "./ar/GarmentModel";
import { PoseLandmarkVisualizer } from "./ar/PoseLandmarkVisualizer";
import { useARStore } from "../stores/arStore";
import type { FrameStats } from "../types";
import type { PoseEstimationResult } from "../hooks/usePoseEstimation";

interface Props {
  garmentUrl: string | null;
  serverMode: boolean;
}

export function TryOnView({ garmentUrl, serverMode }: Props) {
  const {
    garment,
    showPoseLandmarks,
    mockVideo,
    poseMs,
    boneMs,
    gpuTier,
  } = useARStore();

  const { videoRef, ready, error } = useWebcam({
    mockVideoSrc: mockVideo ? "/mock-video.mp4" : null,
  });
  const pose = usePoseEstimation();
  const renderFps = useFpsCounter();
  const poseResultRef = useRef<PoseEstimationResult | null>(null);

  const stats: FrameStats = {
    captureFps: 0,
    renderFps: renderFps.fps,
    sendFps: 0,
    roundTripMs: 0,
    poseMs,
    boneMs,
    gpuTier,
  };

  return (
    <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
      {/* Hidden video element — always rendered so ref is stable */}
      <video
        ref={videoRef}
        playsInline
        muted
        style={{ display: "none" }}
      />

      {/* Webcam background via CSS (fallback while R3F loads) */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          background: "#111",
        }}
      />

      {ready && (
        <ARScene>
          <WebcamBackground videoRef={videoRef} />

          <PoseDriver
            videoRef={videoRef}
            poseEstimation={pose}
            poseResultRef={poseResultRef}
            renderFpsTick={renderFps.tick}
          />

          {/* Procedural skeleton — always active, drives pose */}
          <SkeletonAvatar poseResultRef={poseResultRef} />

          {/* Garment overlay */}
          {garment.imageUrl && !garment.glbUrl && (
            <GarmentMesh3D
              garmentImageUrl={garment.imageUrl}
              poseResultRef={poseResultRef}
            />
          )}

          {garment.glbUrl && (
            <GarmentModel
              glbUrl={garment.glbUrl}
              poseResultRef={poseResultRef}
            />
          )}

          {showPoseLandmarks && (
            <PoseLandmarkVisualizer poseResultRef={poseResultRef} />
          )}
        </ARScene>
      )}

      <DebugOverlay
        stats={stats}
        serverMode={serverMode}
        connected={false}
      />

      {error && (
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            fontSize: 16,
            color: "#f44",
          }}
        >
          Camera Error: {error}
        </div>
      )}

      {!ready && !error && (
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            fontSize: 16,
            color: "#aaa",
          }}
        >
          Initializing camera...
        </div>
      )}

      {!pose.ready && ready && (
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            fontSize: 14,
            color: "#aaa",
            background: "rgba(0,0,0,0.7)",
            padding: "8px 16px",
            borderRadius: 6,
          }}
        >
          Loading pose model...
        </div>
      )}

      {garment.conversionStatus === "converting" && (
        <div
          style={{
            position: "absolute",
            top: 20,
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(0,0,0,0.8)",
            padding: "8px 16px",
            borderRadius: 6,
            fontSize: 14,
            color: "#4fc3f7",
          }}
        >
          3D converting... (takes ~2min)
        </div>
      )}

      {!garmentUrl && pose.ready && (
        <div
          style={{
            position: "absolute",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(0,0,0,0.7)",
            padding: "8px 16px",
            borderRadius: 6,
            fontSize: 14,
          }}
        >
          Upload a garment image to start try-on
        </div>
      )}
    </div>
  );
}
