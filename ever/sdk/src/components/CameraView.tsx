import React, { useEffect } from "react";
import { useEver } from "./EverProvider";
import { useEverStore } from "../store/useEverStore";

export interface CameraViewProps {
  className?: string;
  style?: React.CSSProperties;
}

/**
 * CameraView handles the rendering of the user's webcam feed.
 * It automatically registers the video element to the EverProvider for tracking.
 */
export const CameraView: React.FC<CameraViewProps> = ({ className, style }) => {
  const { videoRef } = useEver();
  const { isWebcamActive } = useEverStore();

  useEffect(() => {
    if (isWebcamActive && videoRef.current) {
      // In a real browser,getUserMedia would be handled here or in usePoseTracker
      // For now,we ensure the video element is ready for the tracker.
    }
  }, [isWebcamActive, videoRef]);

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
        style={{ display: isWebcamActive ? "block" : "none" }}
      />
    </div>
  );
};
