export type TrackingQualityLevel = "idle" | "good" | "degraded" | "blocked";

export type TrackingQualityReason =
  | "no_person_detected"
  | "pose_not_locked"
  | "multi_person_detected"
  | "low_visibility"
  | "occluded"
  | "backlight_detected"
  | "distance_out_of_range"
  | "resolution_too_low"
  | "tracking_lost";

export interface TrackingQuality {
  level: TrackingQualityLevel;
  reasons: TrackingQualityReason[];
  updatedAt: number | null;
}

export interface TrackingRuntimeState {
  detectedPersonCount: number;
  lockedPersonId: string | null;
  trackingQuality: TrackingQuality;
}

export const DEFAULT_LOCKED_PERSON_ID = "pose-0";
