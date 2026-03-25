import { useEffect, useRef, useState } from "react";
import { PoseLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { useEverStore } from "../store/useEverStore";

const MP_VISION_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm";
const POSE_LANDMARKER_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

/**
 * Initializes MediaPipe Pose Landmarker (Lite).
 * Connects to the user's webcam feed and outputs real-time skeletal landmarks to the store.
 */
export const usePoseTracker = (videoRef: React.RefObject<HTMLVideoElement | null>) => {
  const [isTrackerReady, setIsTrackerReady] = useState(false);
  const { isWebcamActive, setLandmarks } = useEverStore();
  const landmarkerRef = useRef<PoseLandmarker | null>(null);

  useEffect(() => {
    const initLandmarker = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(MP_VISION_WASM_URL);
        landmarkerRef.current = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: POSE_LANDMARKER_MODEL_URL,
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numPoses: 1,
        });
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
    if (!isTrackerReady || !isWebcamActive || !videoRef.current || !landmarkerRef.current) return;

    let animationFrameId: number;

    const detectPose = () => {
      if (videoRef.current && videoRef.current.readyState >= 2) {
        const startTimeMs = performance.now();
        const results = landmarkerRef.current!.detectForVideo(videoRef.current, startTimeMs);

        if (results.landmarks && results.landmarks.length > 0) {
          setLandmarks(results.landmarks[0], results.worldLandmarks[0]);
        }
      }
      animationFrameId = requestAnimationFrame(detectPose);
    };

    detectPose();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isTrackerReady, isWebcamActive, videoRef, setLandmarks]);

  return { isTrackerReady };
};
