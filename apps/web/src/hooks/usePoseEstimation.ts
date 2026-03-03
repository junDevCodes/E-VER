import { useCallback, useEffect, useRef, useState } from "react";
import {
  PoseLandmarker,
  FilesetResolver,
} from "@mediapipe/tasks-vision";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { EMAFilter3D } from "../lib/emaFilter";

const WASM_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task";

export interface PoseEstimationResult {
  landmarks: NormalizedLandmark[];
  worldLandmarks: NormalizedLandmark[];
}

interface UsePoseEstimationReturn {
  detect: (video: HTMLVideoElement) => PoseEstimationResult | null;
  ready: boolean;
  error: string | null;
  lastPoseMs: number;
}

/**
 * Hook that initializes MediaPipe PoseLandmarker (Heavy model, GPU delegate)
 * and provides a detect() function for per-frame pose estimation.
 */
export function usePoseEstimation(): UsePoseEstimationReturn {
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastPoseMsRef = useRef(0);

  // EMA filters for all 33 landmarks
  const landmarkFilters = useRef<EMAFilter3D[]>(
    Array.from({ length: 33 }, () => new EMAFilter3D(0.7)),
  );
  const worldFilters = useRef<EMAFilter3D[]>(
    Array.from({ length: 33 }, () => new EMAFilter3D(0.7)),
  );

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
        if (cancelled) return;

        const landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numPoses: 1,
        });

        if (cancelled) {
          landmarker.close();
          return;
        }

        landmarkerRef.current = landmarker;
        setReady(true);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Failed to initialize PoseLandmarker",
        );
      }
    }

    init();

    return () => {
      cancelled = true;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, []);

  const detect = useCallback(
    (video: HTMLVideoElement): PoseEstimationResult | null => {
      const landmarker = landmarkerRef.current;
      if (!landmarker || video.readyState < 2) return null;

      const start = performance.now();
      const result = landmarker.detectForVideo(video, performance.now());
      lastPoseMsRef.current = performance.now() - start;

      if (
        !result.landmarks ||
        result.landmarks.length === 0 ||
        !result.worldLandmarks ||
        result.worldLandmarks.length === 0
      ) {
        return null;
      }

      const rawLandmarks = result.landmarks[0]!;
      const rawWorldLandmarks = result.worldLandmarks[0]!;

      // Apply EMA smoothing
      const smoothedLandmarks = rawLandmarks.map((lm, i) => {
        const filter = landmarkFilters.current[i]!;
        const smoothed = filter.update(lm);
        return {
          x: smoothed.x,
          y: smoothed.y,
          z: smoothed.z,
          visibility: lm.visibility,
        } as NormalizedLandmark;
      });

      const smoothedWorld = rawWorldLandmarks.map((lm, i) => {
        const filter = worldFilters.current[i]!;
        const smoothed = filter.update(lm);
        return {
          x: smoothed.x,
          y: smoothed.y,
          z: smoothed.z,
          visibility: lm.visibility,
        } as NormalizedLandmark;
      });

      return {
        landmarks: smoothedLandmarks,
        worldLandmarks: smoothedWorld,
      };
    },
    [],
  );

  return {
    detect,
    ready,
    error,
    get lastPoseMs() {
      return lastPoseMsRef.current;
    },
  };
}
