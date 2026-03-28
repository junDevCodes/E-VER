import {
  DEFAULT_LOCKED_PERSON_ID,
  type TrackingQuality,
  type TrackingRuntimeState,
} from "../types/tracking";

interface CreateTrackingQualityOptions {
  detectedPersonCount: number;
  isTracking: boolean;
  lockedPersonId?: string | null;
  meanVisibility?: number | null;
  frameWidth?: number;
  frameHeight?: number;
  updatedAt?: number;
}

interface CreateTrackingRuntimeStateOptions extends CreateTrackingQualityOptions {
  lockedPersonId?: string | null;
}

const MIN_TRACKING_VISIBILITY = 0.55;
const MIN_TRACKING_FRAME_WIDTH = 640;
const MIN_TRACKING_FRAME_HEIGHT = 360;

export function createIdleTrackingQuality(
  updatedAt: number | null = null,
): TrackingQuality {
  return {
    level: "idle",
    reasons: ["no_person_detected"],
    updatedAt,
  };
}

export function createTrackingQuality({
  detectedPersonCount,
  isTracking,
  lockedPersonId = null,
  meanVisibility = null,
  frameWidth = 0,
  frameHeight = 0,
  updatedAt = Date.now(),
}: CreateTrackingQualityOptions): TrackingQuality {
  if (detectedPersonCount < 1) {
    return createIdleTrackingQuality(updatedAt);
  }

  const reasons: TrackingQuality["reasons"] = [];

  if (detectedPersonCount > 1) {
    reasons.push("multi_person_detected");
  }

  if (
    frameWidth > 0 &&
    frameHeight > 0 &&
    (frameWidth < MIN_TRACKING_FRAME_WIDTH || frameHeight < MIN_TRACKING_FRAME_HEIGHT)
  ) {
    reasons.push("resolution_too_low");
  }

  if (meanVisibility !== null && meanVisibility < MIN_TRACKING_VISIBILITY) {
    reasons.push("low_visibility");
  }

  if (!lockedPersonId || !isTracking) {
    reasons.push("pose_not_locked");
  }

  if (reasons.length === 0) {
    return {
      level: "good",
      reasons: [],
      updatedAt,
    };
  }

  return {
    level: reasons.includes("resolution_too_low") ? "blocked" : "degraded",
    reasons,
    updatedAt,
  };
}

export function createInitialTrackingRuntimeState(): TrackingRuntimeState {
  return {
    detectedPersonCount: 0,
    lockedPersonId: null,
    trackingQuality: createIdleTrackingQuality(),
  };
}

export function createTrackingRuntimeState({
  detectedPersonCount,
  isTracking,
  lockedPersonId,
  meanVisibility,
  frameWidth,
  frameHeight,
  updatedAt,
}: CreateTrackingRuntimeStateOptions): TrackingRuntimeState {
  const resolvedLockedPersonId =
    lockedPersonId ?? (isTracking && detectedPersonCount > 0 ? DEFAULT_LOCKED_PERSON_ID : null);

  return {
    detectedPersonCount,
    lockedPersonId: resolvedLockedPersonId,
    trackingQuality: createTrackingQuality({
      detectedPersonCount,
      isTracking,
      lockedPersonId: resolvedLockedPersonId,
      meanVisibility,
      frameWidth,
      frameHeight,
      updatedAt,
    }),
  };
}
