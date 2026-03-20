import { useEffect, useRef, useState } from "react";
// Import Mediapipe tasks vision when actually implemented
// import { PoseLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { useEverStore } from "../store/useEverStore";

/**
 * Initializes MediaPipe Pose Landmarker (Lite).
 * Connects to the user's webcam feed and outputs real-time (30-60Hz) skeletal landmarks.
 */
export const usePoseTracker = (videoRef: React.RefObject<HTMLVideoElement | null>) => {
  const [isTrackerReady, setIsTrackerReady] = useState(false);
  const { isWebcamActive } = useEverStore();
  const landmarkerRef = useRef<any>(null); // Replace any with PoseLandmarker later

  useEffect(() => {
    // 1. Initialize PoseLandmarker
    const initLandmarker = async () => {
      try {
        // const vision = await FilesetResolver.forVisionTasks("url_to_wasm_files");
        // landmarkerRef.current = await PoseLandmarker.createFromOptions(vision, {
        //   baseOptions: { modelAssetPath: "pose_landmarker_lite.task", delegate: "GPU" },
        //   runningMode: "VIDEO",
        //   numPoses: 1
        // });
        setIsTrackerReady(true);
      } catch (err) {
        console.error("Failed to initialize MediaPipe Pose Landmarker:", err);
      }
    };

    initLandmarker();

    return () => {
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
      }
    };
  }, []);

  useEffect(() => {
    if (!isTrackerReady || !isWebcamActive || !videoRef.current) return;

    // 2. Start RequestAnimationFrame loop to detect poses on video stream
    let animationFrameId: number;

    const detectPose = () => {
      // if (videoRef.current && videoRef.current.readyState >= 2) {
      //   const results = landmarkerRef.current.detectForVideo(videoRef.current, performance.now());
      //   // Emit results to some state or callback
      // }
      animationFrameId = requestAnimationFrame(detectPose);
    };

    detectPose();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isTrackerReady, isWebcamActive, videoRef]);

  return { isTrackerReady };
};
