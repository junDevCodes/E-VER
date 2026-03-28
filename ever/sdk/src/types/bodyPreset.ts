import type { BodyMeasurements } from "./measurement";

export type BodyPresetGender = "male" | "female";
export type BodyPresetSelectionSource = "match" | "default" | "fallback";

export interface BodyPresetTaxonomy {
  sizeBand: string;
  upperBodySilhouette: string;
  torsoOrPelvisProfile: string;
}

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

export interface BodyPresetSelectionState {
  selection: BodyPresetSelection;
  loading: boolean;
  error: string | null;
}

export interface BodyPresetSummary {
  id: string;
  presetId: string;
  baseGender: BodyPresetGender;
  sizeBand: string;
  upperBodySilhouette: string;
  torsoOrPelvisProfile: string;
  modelUrl: string;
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

export interface BodyPresetMatchRequest {
  gender: BodyPresetGender;
  height_cm?: number;
  chest_cm?: number;
  waist_cm?: number;
  shoulder_width_cm?: number;
}

export interface UseBodyPresetSelectionOptions {
  gender?: BodyPresetGender;
  renderMode?: "rigged_avatar" | "preset-native";
  legacyPresetId?: string;
}

export type { BodyMeasurements };
