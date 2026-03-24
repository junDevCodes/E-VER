import type { PoseFrameSnapshot } from '@/lib/ar/pose/interpolation';
import { DEFAULT_LOCKED_PERSON_ID, type TrackingRuntimeState } from '@/types/tracking';

export const TRACKING_SNAPSHOT_HOLD_MS = 180;

/** 최근 정상 추적 스냅샷을 잠시 유지할 수 있는지 판단한다. */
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

/** 마지막 정상 추적 스냅샷을 렌더 유지용으로 재사용한다. */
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

/** 유실 완충 구간 동안 사용할 런타임 추적 상태를 생성한다. */
export function createTrackingLostRuntimeState(
  detectedPersonCount: number,
  updatedAt: number,
  lockedPersonId: string | null = DEFAULT_LOCKED_PERSON_ID,
): TrackingRuntimeState {
  return {
    detectedPersonCount,
    lockedPersonId,
    trackingQuality: {
      level: 'degraded',
      reasons: ['tracking_lost'],
      updatedAt,
    },
  };
}
