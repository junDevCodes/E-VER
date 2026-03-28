import React, { useEffect } from "react";
import { useEver } from "./ever-context";
import { useEverStore } from "../store/useEverStore";
import { useWebcam } from "../hooks/useWebcam";

export interface CameraViewProps {
  className?: string;
  style?: React.CSSProperties;
  width?: number;
  height?: number;
  facingMode?: "user" | "environment";
  enabled?: boolean;
  mockMode?: boolean;
}

/**
 * CameraView handles the rendering of the user's webcam feed.
 * It automatically registers the video element to the EverProvider for tracking.
 */
export const CameraView: React.FC<CameraViewProps> = ({
  className,
  style,
  width = 1280,
  height = 720,
  facingMode = "user",
  enabled = true,
  mockMode = false,
}) => {
  const { videoRef } = useEver();
  const { isWebcamActive, setWebcamActive } = useEverStore();
  const { isReady } = useWebcam({
    width,
    height,
    facingMode,
    enabled,
    mockMode,
    videoRef,
    onReadyChange: setWebcamActive,
  });

  useEffect(() => {
    if (!enabled && isWebcamActive) {
      setWebcamActive(false);
    }
  }, [enabled, isWebcamActive, setWebcamActive]);

  return (
    <div 
      className={`camera-view-container ${className || ""}`} 
      style={{ 
        position: "absolute", 
        inset: 0, 
        zIndex: 0, 
        ...style 
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="w-full h-full object-cover"
        style={{ display: enabled && (isReady || isWebcamActive) ? "block" : "none" }}
      />
    </div>
  );
};
