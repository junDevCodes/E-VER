export const POSE_DETECTION_INTERVAL_FALLBACK = 2;
const DETECTION_DURATION_SMOOTHING = 0.2;
const DETECTION_DURATION_DEGRADE_THRESHOLD_MS = 26;
const DETECTION_DURATION_RECOVER_THRESHOLD_MS = 18;

export interface PoseDetectionCadenceState {
  interval: number;
  averageDetectionDurationMs: number;
  framesUntilNextDetection: number;
}

/** 실시간 추적에 사용하는 감지 cadence 상태를 생성한다. */
export function createPoseDetectionCadenceState(
  defaultInterval: number,
): PoseDetectionCadenceState {
  return {
    interval: Math.max(1, defaultInterval),
    averageDetectionDurationMs: 0,
    framesUntilNextDetection: 0,
  };
}

/**
 * 현재 프레임에서 실제 감지를 수행할지 결정한다.
 *
 * 첫 감지는 항상 즉시 수행하고, 이후에는 현재 interval만큼만 프레임을 건너뛴다.
 */
export function shouldRunPoseDetection(
  state: PoseDetectionCadenceState,
  hasPreviousDetection: boolean,
): boolean {
  if (!hasPreviousDetection || state.framesUntilNextDetection <= 0) {
    state.framesUntilNextDetection = Math.max(state.interval - 1, 0);
    return true;
  }

  state.framesUntilNextDetection -= 1;
  return false;
}

/**
 * 실제 감지 시간에 따라 interval을 동적으로 조정한다.
 *
 * 기본은 모든 비디오 프레임을 처리하고, 감지 시간이 지속적으로 길어질 때만
 * fallback interval로 낮춰 안정성을 지킨다.
 */
export function updatePoseDetectionCadence(
  state: PoseDetectionCadenceState,
  detectionDurationMs: number,
  defaultInterval: number,
  fallbackInterval: number = POSE_DETECTION_INTERVAL_FALLBACK,
): void {
  const safeDefaultInterval = Math.max(1, defaultInterval);
  const safeFallbackInterval = Math.max(safeDefaultInterval, fallbackInterval);
  const clampedDurationMs = Number.isFinite(detectionDurationMs)
    ? Math.max(0, detectionDurationMs)
    : 0;

  state.averageDetectionDurationMs =
    state.averageDetectionDurationMs === 0
      ? clampedDurationMs
      : state.averageDetectionDurationMs +
        (clampedDurationMs - state.averageDetectionDurationMs) *
          DETECTION_DURATION_SMOOTHING;

  if (state.averageDetectionDurationMs >= DETECTION_DURATION_DEGRADE_THRESHOLD_MS) {
    state.interval = safeFallbackInterval;
    state.framesUntilNextDetection = Math.min(
      state.framesUntilNextDetection,
      Math.max(state.interval - 1, 0),
    );
    return;
  }

  if (state.averageDetectionDurationMs <= DETECTION_DURATION_RECOVER_THRESHOLD_MS) {
    state.interval = safeDefaultInterval;
    state.framesUntilNextDetection = Math.min(
      state.framesUntilNextDetection,
      Math.max(state.interval - 1, 0),
    );
  }
}
