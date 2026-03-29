import {
  DEFAULT_LOCKED_PERSON_ID,
  type TrackingQuality,
  type TrackingRuntimeState,
} from '@/types/tracking';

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

/** 추적 대기 상태를 생성한다. */
export function createIdleTrackingQuality(
  updatedAt: number | null = null,
): TrackingQuality {
  return {
    level: 'idle',
    reasons: ['no_person_detected'],
    updatedAt,
  };
}

/** 현재 감지 결과를 추적 품질 상태로 변환한다. */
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

  const reasons: TrackingQuality['reasons'] = [];

  if (detectedPersonCount > 1) {
    reasons.push('multi_person_detected');
  }

  if (
    frameWidth > 0 &&
    frameHeight > 0 &&
    (frameWidth < MIN_TRACKING_FRAME_WIDTH || frameHeight < MIN_TRACKING_FRAME_HEIGHT)
  ) {
    reasons.push('resolution_too_low');
  }

  if (meanVisibility !== null && meanVisibility < MIN_TRACKING_VISIBILITY) {
    reasons.push('low_visibility');
  }

  if (!lockedPersonId || !isTracking) {
    reasons.push('pose_not_locked');
  }

  if (reasons.length === 0) {
    return {
      level: 'good',
      reasons: [],
      updatedAt,
    };
  }

  return {
    level: reasons.includes('resolution_too_low') ? 'blocked' : 'degraded',
    reasons,
    updatedAt,
  };
}

/** 추적 스토어의 초기 런타임 상태를 생성한다. */
export function createInitialTrackingRuntimeState(): TrackingRuntimeState {
  return {
    detectedPersonCount: 0,
    lockedPersonId: null,
    trackingQuality: createIdleTrackingQuality(),
  };
}

/** 감지 결과를 스토어용 런타임 상태로 변환한다. */
export function createTrackingRuntimeState({
  detectedPersonCount,
  isTracking,
  lockedPersonId,
  meanVisibility,
  frameWidth,
  frameHeight,
  updatedAt,
}: CreateTrackingRuntimeStateOptions): TrackingRuntimeState {
  return {
    detectedPersonCount,
    lockedPersonId:
      lockedPersonId ?? (isTracking && detectedPersonCount > 0 ? DEFAULT_LOCKED_PERSON_ID : null),
    trackingQuality: createTrackingQuality({
      detectedPersonCount,
      isTracking,
      lockedPersonId:
        lockedPersonId ?? (isTracking && detectedPersonCount > 0 ? DEFAULT_LOCKED_PERSON_ID : null),
      meanVisibility,
      frameWidth,
      frameHeight,
      updatedAt,
    }),
  };
}
