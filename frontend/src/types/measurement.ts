/** 신체 측정 결과. */
export interface BodyMeasurements {
  heightCm: number;
  shoulderWidthCm: number | null;
  chestCircumferenceCm: number | null;
  waistCircumferenceCm: number | null;
  hipWidthCm: number | null;
  armLengthCm: number | null;
  legLengthCm: number | null;
  torsoLengthCm: number | null;
}

/** 실루엣 너비 추출 결과. */
export interface SilhouetteWidths {
  shoulderWidthPx: number;
  chestWidthPx: number;
  waistWidthPx: number;
  hipWidthPx: number;
}

/** 의류 스케일 파라미터. */
export interface GarmentScaleParams {
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  sleeveScale: number;
  fitEaseScale: number;
}

/** 의류 사이즈. */
export type ClothingSize = 'S' | 'M' | 'L' | 'XL' | '2XL';

/** 사이즈 추천 결과. */
export interface SizeRecommendation {
  size: ClothingSize;
  confidence: number;
  fitDescription: string;
}

/** 측정 설정. */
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
