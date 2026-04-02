import { LANDMARK, type PoseLandmarkLike } from "../types/pose";

const MIN_SHOULDER_VISIBILITY = 0.45;
const MIN_HIP_VISIBILITY = 0.32;
const MIN_REFERENCE_TORSO_HEIGHT = 0.0001;
const MAX_TORSO_HEIGHT_RATIO_DEVIATION = 0.3;
const MAX_HIP_CENTER_DELTA_RATIO = 0.28;
const MAX_HIP_SPAN_RATIO_DEVIATION = 0.34;
const HIP_OUTLIER_BLEND = 0.45;
const MIN_VISIBLE_HIP_OUTLIER_SIGNALS = 2;
const LOW_CONFIDENCE_HIP_VISIBILITY = 0.5;
const STABILIZED_HIP_VISIBILITY = 0.55;

interface LandmarkPair {
  left: PoseLandmarkLike;
  right: PoseLandmarkLike;
}

interface Point3D {
  x: number;
  y: number;
  z: number;
}

function cloneLandmark(landmark: PoseLandmarkLike): PoseLandmarkLike {
  return {
    x: landmark.x,
    y: landmark.y,
    z: landmark.z,
    visibility: landmark.visibility,
    presence: landmark.presence,
  };
}

function resolveVisiblePair(
  landmarks: PoseLandmarkLike[] | null | undefined,
  leftIndex: number,
  rightIndex: number,
  minVisibility: number,
): LandmarkPair | null {
  if (!landmarks) {
    return null;
  }

  const left = landmarks[leftIndex];
  const right = landmarks[rightIndex];

  if (
    !left ||
    !right ||
    (left.visibility ?? 0) < minVisibility ||
    (right.visibility ?? 0) < minVisibility
  ) {
    return null;
  }

  return { left, right };
}

function midpoint(left: PoseLandmarkLike, right: PoseLandmarkLike): Point3D {
  return {
    x: (left.x + right.x) * 0.5,
    y: (left.y + right.y) * 0.5,
    z: ((left.z ?? 0) + (right.z ?? 0)) * 0.5,
  };
}

function distance3D(a: Point3D, b: Point3D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function translateLandmark(
  landmark: PoseLandmarkLike,
  delta: Point3D,
): PoseLandmarkLike {
  return {
    ...cloneLandmark(landmark),
    x: landmark.x + delta.x,
    y: landmark.y + delta.y,
    z: (landmark.z ?? 0) + delta.z,
  };
}

function lerpValue(start: number, end: number, alpha: number): number {
  return start + (end - start) * alpha;
}

function blendLandmark(
  current: PoseLandmarkLike,
  predicted: PoseLandmarkLike,
  alpha: number,
): PoseLandmarkLike {
  return {
    ...cloneLandmark(current),
    x: lerpValue(current.x, predicted.x, alpha),
    y: lerpValue(current.y, predicted.y, alpha),
    z: lerpValue(current.z ?? 0, predicted.z ?? 0, alpha),
    visibility: Math.max(current.visibility ?? 0, predicted.visibility ?? 0),
  };
}

function createStabilizedHip(
  predicted: PoseLandmarkLike,
  current: PoseLandmarkLike | undefined,
): PoseLandmarkLike {
  return {
    ...cloneLandmark(predicted),
    visibility: Math.max(
      current?.visibility ?? 0,
      predicted.visibility ?? 0,
      STABILIZED_HIP_VISIBILITY,
    ),
  };
}

/**
 * 하체 landmark 품질이 급락해도 상체 기준 피팅이 끊기지 않도록
 * 이전 안정 torso를 현재 어깨 기준으로 재투영한다.
 */
export function stabilizeTorsoLandmarks(
  currentLandmarks: PoseLandmarkLike[],
  previousStableLandmarks: PoseLandmarkLike[] | null,
): PoseLandmarkLike[] {
  const nextLandmarks = currentLandmarks.map(cloneLandmark);

  if (currentLandmarks.length < 33 || !previousStableLandmarks || previousStableLandmarks.length < 33) {
    return nextLandmarks;
  }

  const currentShoulders = resolveVisiblePair(
    currentLandmarks,
    LANDMARK.LEFT_SHOULDER,
    LANDMARK.RIGHT_SHOULDER,
    MIN_SHOULDER_VISIBILITY,
  );
  const previousShoulders = resolveVisiblePair(
    previousStableLandmarks,
    LANDMARK.LEFT_SHOULDER,
    LANDMARK.RIGHT_SHOULDER,
    0,
  );
  const previousHips = resolveVisiblePair(
    previousStableLandmarks,
    LANDMARK.LEFT_HIP,
    LANDMARK.RIGHT_HIP,
    0,
  );

  if (!currentShoulders || !previousShoulders || !previousHips) {
    return nextLandmarks;
  }

  const currentShoulderCenter = midpoint(currentShoulders.left, currentShoulders.right);
  const previousShoulderCenter = midpoint(previousShoulders.left, previousShoulders.right);
  const previousHipCenter = midpoint(previousHips.left, previousHips.right);
  const translation = {
    x: currentShoulderCenter.x - previousShoulderCenter.x,
    y: currentShoulderCenter.y - previousShoulderCenter.y,
    z: currentShoulderCenter.z - previousShoulderCenter.z,
  };
  const predictedLeftHip = translateLandmark(previousHips.left, translation);
  const predictedRightHip = translateLandmark(previousHips.right, translation);
  const currentHips = resolveVisiblePair(
    currentLandmarks,
    LANDMARK.LEFT_HIP,
    LANDMARK.RIGHT_HIP,
    MIN_HIP_VISIBILITY,
  );

  if (!currentHips) {
    nextLandmarks[LANDMARK.LEFT_HIP] = createStabilizedHip(
      predictedLeftHip,
      currentLandmarks[LANDMARK.LEFT_HIP],
    );
    nextLandmarks[LANDMARK.RIGHT_HIP] = createStabilizedHip(
      predictedRightHip,
      currentLandmarks[LANDMARK.RIGHT_HIP],
    );
    return nextLandmarks;
  }

  const currentHipCenter = midpoint(currentHips.left, currentHips.right);
  const predictedHipCenter = {
    x: previousHipCenter.x + translation.x,
    y: previousHipCenter.y + translation.y,
    z: previousHipCenter.z + translation.z,
  };
  const previousTorsoHeight = distance3D(previousShoulderCenter, previousHipCenter);
  const currentTorsoHeight = distance3D(currentShoulderCenter, currentHipCenter);

  if (
    previousTorsoHeight <= MIN_REFERENCE_TORSO_HEIGHT ||
    currentTorsoHeight <= MIN_REFERENCE_TORSO_HEIGHT
  ) {
    return nextLandmarks;
  }

  const heightRatioDeviation = Math.abs(currentTorsoHeight / previousTorsoHeight - 1);
  const hipCenterDelta = distance3D(currentHipCenter, predictedHipCenter);
  const previousHipSpan = distance3D(previousHips.left, previousHips.right);
  const currentHipSpan = distance3D(currentHips.left, currentHips.right);
  const hipSpanRatioDeviation =
    previousHipSpan > MIN_REFERENCE_TORSO_HEIGHT
      ? Math.abs(currentHipSpan / previousHipSpan - 1)
      : 0;
  const minHipVisibility = Math.min(
    currentHips.left.visibility ?? 0,
    currentHips.right.visibility ?? 0,
  );
  const outlierSignalCount =
    Number(heightRatioDeviation > MAX_TORSO_HEIGHT_RATIO_DEVIATION) +
    Number(hipCenterDelta > previousTorsoHeight * MAX_HIP_CENTER_DELTA_RATIO) +
    Number(hipSpanRatioDeviation > MAX_HIP_SPAN_RATIO_DEVIATION);

  if (
    outlierSignalCount < MIN_VISIBLE_HIP_OUTLIER_SIGNALS &&
    minHipVisibility >= LOW_CONFIDENCE_HIP_VISIBILITY
  ) {
    return nextLandmarks;
  }

  nextLandmarks[LANDMARK.LEFT_HIP] = blendLandmark(
    currentHips.left,
    predictedLeftHip,
    HIP_OUTLIER_BLEND,
  );
  nextLandmarks[LANDMARK.RIGHT_HIP] = blendLandmark(
    currentHips.right,
    predictedRightHip,
    HIP_OUTLIER_BLEND,
  );

  return nextLandmarks;
}
