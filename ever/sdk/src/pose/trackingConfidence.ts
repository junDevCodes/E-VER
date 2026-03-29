import { LANDMARK, type PoseLandmarkLike } from "../types/pose";

const REQUIRED_TORSO_INDICES = [
  LANDMARK.LEFT_SHOULDER,
  LANDMARK.RIGHT_SHOULDER,
  LANDMARK.LEFT_HIP,
  LANDMARK.RIGHT_HIP,
] as const;

const SUPPORT_UPPER_BODY_INDICES = [
  LANDMARK.NOSE,
  LANDMARK.LEFT_EAR,
  LANDMARK.RIGHT_EAR,
  LANDMARK.LEFT_ELBOW,
  LANDMARK.RIGHT_ELBOW,
  LANDMARK.LEFT_WRIST,
  LANDMARK.RIGHT_WRIST,
] as const;

const TORSO_VISIBLE_THRESHOLD = 0.35;
const SUPPORT_VISIBLE_THRESHOLD = 0.05;
const MIN_REQUIRED_VISIBLE_TORSO_COUNT = 2;
const TORSO_WEIGHT = 0.72;
const SUPPORT_WEIGHT = 0.28;

function clampVisibility(value?: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.min(1, value as number));
}

function resolveAverageVisibility(
  landmarks: PoseLandmarkLike[],
  indices: readonly number[],
  minVisibility: number,
): number | null {
  let sum = 0;
  let count = 0;

  indices.forEach((index) => {
    const visibility = clampVisibility(landmarks[index]?.visibility);
    if (visibility < minVisibility) {
      return;
    }

    sum += visibility;
    count += 1;
  });

  if (count === 0) {
    return null;
  }

  return sum / count;
}

function countVisibleLandmarks(
  landmarks: PoseLandmarkLike[],
  indices: readonly number[],
  minVisibility: number,
): number {
  return indices.reduce((count, index) => {
    const visibility = clampVisibility(landmarks[index]?.visibility);
    return visibility >= minVisibility ? count + 1 : count;
  }, 0);
}

/**
 * 상체 중심 피팅에서는 하체 visibility가 급락해도 추적을 유지해야 하므로
 * 전신 33포인트 평균 대신 어깨·골반 중심 confidence를 사용한다.
 */
export function resolvePoseTrackingConfidence(
  landmarks: PoseLandmarkLike[] | null,
): number {
  if (!Array.isArray(landmarks) || landmarks.length < 33) {
    return 0;
  }

  const torsoConfidence = resolveAverageVisibility(
    landmarks,
    REQUIRED_TORSO_INDICES,
    0,
  );

  if (torsoConfidence === null) {
    return 0;
  }

  const supportConfidence =
    resolveAverageVisibility(
      landmarks,
      SUPPORT_UPPER_BODY_INDICES,
      SUPPORT_VISIBLE_THRESHOLD,
    ) ?? torsoConfidence;
  const torsoVisibleCount = countVisibleLandmarks(
    landmarks,
    REQUIRED_TORSO_INDICES,
    TORSO_VISIBLE_THRESHOLD,
  );
  const visibilityCoveragePenalty =
    torsoVisibleCount >= MIN_REQUIRED_VISIBLE_TORSO_COUNT
      ? 1
      : torsoVisibleCount / MIN_REQUIRED_VISIBLE_TORSO_COUNT;

  return (
    (torsoConfidence * TORSO_WEIGHT + supportConfidence * SUPPORT_WEIGHT) *
    visibilityCoveragePenalty
  );
}
