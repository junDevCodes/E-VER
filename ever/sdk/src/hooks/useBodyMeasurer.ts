import { useEffect, useState } from "react";
import { computeGarmentScale } from "../measurement/garmentScaler";
import { measureBody } from "../measurement/scaleCalculator";
import { recommendSize } from "../measurement/sizeRecommender";
import { useEverStore } from "../store/useEverStore";

export interface BodyMeasurerOptions {
  wasmUrl?: string;
  modelUrl?: string;
  referenceHeightCm?: number;
  weightKg?: number | null;
  measurementIntervalMs?: number;
}

/**
 * Extracts silhouette, calculates body dimensions periodically (e.g. 1Hz).
 * Evaluates clothing fit.
 *
 * `wasmUrl` / `modelUrl` are reserved for future segmentation model integration.
 */
export const useBodyMeasurer = (_options?: BodyMeasurerOptions) => {
  const [dimensions, setDimensions] = useState<{
    shoulder: number | null;
    chest: number | null;
    waist: number | null;
  } | null>(null);
  const { landmarks, setFitResult } = useEverStore();

  useEffect(() => {
    const referenceHeightCm = _options?.referenceHeightCm ?? 170;
    const weightKg = _options?.weightKg ?? null;
    const measurementIntervalMs = _options?.measurementIntervalMs ?? 1000;

    const interval = setInterval(() => {
      if (!landmarks || landmarks.length < 33) {
        return;
      }

      const measurement = measureBody(landmarks, referenceHeightCm, weightKg);
      const sizeRecommendation = recommendSize(measurement);
      const garmentScale = computeGarmentScale(measurement);
      void garmentScale;

      const currentBodyDimensions = {
        shoulder: measurement.shoulderWidthCm,
        chest: measurement.chestCircumferenceCm,
        waist: measurement.waistCircumferenceCm,
      };
      setDimensions(currentBodyDimensions);

      if (!sizeRecommendation) {
        setFitResult(null);
        return;
      }

      const fitType =
        sizeRecommendation.fitDescription === "slim"
          ? "slim"
          : sizeRecommendation.fitDescription === "relaxed"
            ? "oversize"
            : "regular";

      setFitResult({
        type: fitType,
        suitability: Math.round(sizeRecommendation.confidence * 100),
      });
    }, measurementIntervalMs);

    return () => clearInterval(interval);
  }, [landmarks, setFitResult, _options]);

  return { dimensions };
};
