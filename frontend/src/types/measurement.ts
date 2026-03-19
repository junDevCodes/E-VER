export type MeasurementMethod =
  | 'silhouette_depth'
  | 'silhouette_bmi'
  | 'keypoint'
  | 'user_input';

export type AccuracyGrade = 'premium' | 'standard' | 'estimate';
export type BodyPresetGender = 'male' | 'female';
export type BodyPresetSelectionSource = 'match' | 'default' | 'fallback';
export type PostureAdjust = 'neutral' | 'rounded_shoulder' | 'sway_back';

/** 바디 프리셋 taxonomy 정보. */
export interface BodyPresetTaxonomy {
  sizeBand: string;
  upperBodySilhouette: string;
  torsoOrPelvisProfile: string;
}

/** 바디 프리셋 기준 치수 메타데이터. */
export interface BodyPresetMetrics {
  heightCm: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipCm: number | null;
  shoulderWidthCm: number | null;
  armLengthCm: number | null;
  inseamCm: number | null;
  torsoLengthCm: number | null;
  neckToHipCm: number | null;
}

/** 현재 선택된 바디 프리셋 정보. */
export interface BodyPresetSelection {
  id: string | null;
  presetId: string;
  label: string;
  modelUrl: string;
  gender: BodyPresetGender;
  source: BodyPresetSelectionSource;
  taxonomy: BodyPresetTaxonomy;
  metrics: BodyPresetMetrics;
}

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
  accuracyGrade?: AccuracyGrade | null;
  confidenceScore?: number | null;
  measurementMethod?: MeasurementMethod | null;
  measuredAt?: string | null;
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

/** 바디 preset 대비 residual morph 결과. */
export interface BodyMorphResult {
  torsoScale: number;
  chestScale: number;
  waistScale: number;
  hipScale: number;
  shoulderAdjust: number;
  postureAdjust: PostureAdjust;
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
