import { useEffect, useRef, useState } from "react";
import { PoseLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { useEverStore } from "../store/useEverStore";

const DEFAULT_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm";
const DEFAULT_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

export interface PoseTrackerOptions {
  wasmUrl?: string;
  modelUrl?: string;
}

/**
 * Initializes MediaPipe Pose Landmarker (Lite).
 * Connects to the user's webcam feed and outputs real-time skeletal landmarks to the store.
 */
export const usePoseTracker = (
  videoRef: React.RefObject<HTMLVideoElement | null>,
  options?: PoseTrackerOptions,
) => {
  const wasmUrl = options?.wasmUrl ?? DEFAULT_WASM_URL;
  const modelUrl = options?.modelUrl ?? DEFAULT_MODEL_URL;
  const [isTrackerReady, setIsTrackerReady] = useState(false);
  const { isWebcamActive, setLandmarks } = useEverStore();
  const landmarkerRef = useRef<PoseLandmarker | null>(null);

  useEffect(() => {
    const initLandmarker = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(wasmUrl);
        landmarkerRef.current = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: modelUrl,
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
  }, [wasmUrl, modelUrl]);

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
