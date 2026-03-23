/** 추적 품질 등급. */
export type TrackingQualityLevel = 'idle' | 'good' | 'degraded' | 'blocked';

/** 추적 품질 저하 사유. */
export type TrackingQualityReason =
  | 'no_person_detected'
  | 'pose_not_locked'
  | 'multi_person_detected'
  | 'low_visibility'
  | 'occluded'
  | 'backlight_detected'
  | 'distance_out_of_range'
  | 'resolution_too_low'
  | 'tracking_lost';

/** 추적 품질 상태. */
export interface TrackingQuality {
  level: TrackingQualityLevel;
  reasons: TrackingQualityReason[];
  updatedAt: number | null;
}

/** 실시간 추적 런타임 상태. */
export interface TrackingRuntimeState {
  detectedPersonCount: number;
  lockedPersonId: string | null;
  trackingQuality: TrackingQuality;
}

/** 현재 단일 포즈 파이프라인의 기본 잠금 대상 ID. */
export const DEFAULT_LOCKED_PERSON_ID = 'pose-0';
