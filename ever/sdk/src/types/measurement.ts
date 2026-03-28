export type MeasurementMethod =
  | "silhouette_depth"
  | "silhouette_bmi"
  | "keypoint"
  | "user_input";

export type AccuracyGrade = "premium" | "standard" | "estimate";

export interface BodyMeasurements {
  heightCm: number;
  shoulderWidthCm: number | null;
  chestCircumferenceCm: number | null;
  waistCircumferenceCm: number | null;
  hipWidthCm: number | null;
  armLengthCm: number | null;
  legLengthCm: number | null;
  torsoLengthCm: number | null;
  accuracyGrade?: AccuracyGrade | null;
  confidenceScore?: number | null;
  measurementMethod?: MeasurementMethod | null;
  measuredAt?: string | null;
}

export interface SilhouetteWidths {
  shoulderWidthPx: number;
  chestWidthPx: number;
  waistWidthPx: number;
  hipWidthPx: number;
}

export interface GarmentScaleParams {
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  sleeveScale: number;
  fitEaseScale: number;
}

export type ClothingSize = "S" | "M" | "L" | "XL" | "2XL";

export interface SizeRecommendation {
  size: ClothingSize;
  confidence: number;
  fitDescription: string;
}

export interface MeasurementConfig {
  referenceHeightCm: number;
  weightKg: number | null;
  stableFrameCount: number;
  motionThreshold: number;
}

export const DEFAULT_MEASUREMENT_CONFIG: MeasurementConfig = {
  referenceHeightCm: 170,
  weightKg: null,
  stableFrameCount: 15,
  motionThreshold: 0.015,
};
