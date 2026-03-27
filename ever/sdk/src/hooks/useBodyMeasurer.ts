import { useEffect, useState } from "react";
import { useEverStore } from "../store/useEverStore";

export interface BodyMeasurerOptions {
  wasmUrl?: string;
  modelUrl?: string;
}

/**
 * Extracts silhouette, calculates body dimensions periodically (e.g. 1Hz).
 * Evaluates clothing fit.
 *
 * `wasmUrl` / `modelUrl` are reserved for future segmentation model integration.
 */
export const useBodyMeasurer = (_options?: BodyMeasurerOptions) => {
  void _options; // 향후 세그멘테이션 모델 통합 시 사용 예정
  const [dimensions, setDimensions] = useState<{ shoulder: number; chest: number; waist: number } | null>(null);
  const { setFitResult } = useEverStore();

  useEffect(() => {
    // 1Hz Interval for measurements
    const interval = setInterval(() => {
      // Calculate dummy data or logic based on PersonTracker silhouette extraction
      const currentBodyDimensions = { shoulder: 45, chest: 100, waist: 80 };
      setDimensions(currentBodyDimensions);

      // Dummy calculation for fit result based on current garment logic
      // e.g., comparison of `currentBodyDimensions` and garment spec.
      setFitResult({
        type: "regular",
        suitability: 85
      });
      
    }, 1000);

    return () => clearInterval(interval);
  }, [setFitResult]);

  return { dimensions };
};
