import type { GarmentScaleParams } from "./measurement";

export type FitType = "slim" | "regular" | "oversize";
export type PostureAdjust = "neutral" | "rounded_shoulder" | "sway_back";

export interface BodyMorphResult {
  torsoScale: number;
  chestScale: number;
  waistScale: number;
  hipScale: number;
  shoulderAdjust: number;
  postureAdjust: PostureAdjust;
}

export interface BodyFirstFittingResult {
  scale: GarmentScaleParams;
  morph: BodyMorphResult | null;
}
