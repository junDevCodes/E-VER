import type { PoseFrameSnapshot } from "../pose/interpolation";
import { DEFAULT_LOCKED_PERSON_ID, type TrackingRuntimeState } from "../types/tracking";

export const TRACKING_SNAPSHOT_HOLD_MS = 180;

export function shouldHoldTrackingSnapshot(
  lastTrackedAt: number | null,
  now: number,
  holdMs: number = TRACKING_SNAPSHOT_HOLD_MS,
): boolean {
  if (lastTrackedAt === null) {
    return false;
  }

  return now - lastTrackedAt <= holdMs;
}

export function createHeldTrackingSnapshot(
  snapshot: PoseFrameSnapshot | null,
): PoseFrameSnapshot | null {
  if (!snapshot || !snapshot.isTracking || !snapshot.landmarks || !snapshot.poseRig) {
    return null;
  }

  return {
    ...snapshot,
    isTracking: true,
  };
}

export function createTrackingLostRuntimeState(
  detectedPersonCount: number,
  updatedAt: number,
  lockedPersonId: string | null = DEFAULT_LOCKED_PERSON_ID,
): TrackingRuntimeState {
  return {
    detectedPersonCount,
    lockedPersonId,
    trackingQuality: {
      level: "degraded",
      reasons: ["tracking_lost"],
      updatedAt,
    },
  };
}
