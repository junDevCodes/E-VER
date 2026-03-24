import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

import { LANDMARK } from '@/types/pose';
import {
  mapLandmarkToCoverPoint,
  type CoverRect,
  type Point2D,
} from '@/lib/ar/compositing/videoCover';

export interface EllipseGeometry {
  center: Point2D;
  radiusX: number;
  radiusY: number;
  rotation: number;
}

export interface HeadForegroundMask {
  head: EllipseGeometry;
  neck: [Point2D, Point2D, Point2D, Point2D];
}

const MIN_LANDMARK_VISIBILITY = 0.35;

function isVisibleLandmark(
  landmark: NormalizedLandmark | undefined,
): landmark is NormalizedLandmark {
  if (!landmark) {
    return false;
  }

  return (landmark.visibility ?? 0) >= MIN_LANDMARK_VISIBILITY;
}

function midpoint(a: Point2D, b: Point2D): Point2D {
  return {
    x: (a.x + b.x) * 0.5,
    y: (a.y + b.y) * 0.5,
  };
}

function distance(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function addVector(
  point: Point2D,
  direction: Point2D,
  distanceValue: number,
): Point2D {
  return {
    x: point.x + direction.x * distanceValue,
    y: point.y + direction.y * distanceValue,
  };
}

function normalize(vector: Point2D): Point2D {
  const length = Math.hypot(vector.x, vector.y);

  if (length <= 1e-5) {
    return { x: 1, y: 0 };
  }

  return {
    x: vector.x / length,
    y: vector.y / length,
  };
}

function perpendicular(vector: Point2D): Point2D {
  return {
    x: -vector.y,
    y: vector.x,
  };
}

function buildNeckQuad(
  topCenter: Point2D,
  bottomCenter: Point2D,
  topHalfWidth: number,
  bottomHalfWidth: number,
): [Point2D, Point2D, Point2D, Point2D] {
  const lateral = perpendicular(
    normalize({
      x: bottomCenter.x - topCenter.x,
      y: bottomCenter.y - topCenter.y,
    }),
  );

  return [
    addVector(topCenter, lateral, -topHalfWidth),
    addVector(topCenter, lateral, topHalfWidth),
    addVector(bottomCenter, lateral, bottomHalfWidth),
    addVector(bottomCenter, lateral, -bottomHalfWidth),
  ];
}

/** 얼굴/머리/목 전경 복원에 사용할 마스크 기하를 계산한다. */
export function computeHeadForegroundMask(
  landmarks: NormalizedLandmark[],
  coverRect: CoverRect,
  mirrorX: boolean = false,
): HeadForegroundMask | null {
  if (landmarks.length <= LANDMARK.RIGHT_SHOULDER) {
    return null;
  }

  const leftEye = landmarks[LANDMARK.LEFT_EYE];
  const rightEye = landmarks[LANDMARK.RIGHT_EYE];
  const nose = landmarks[LANDMARK.NOSE];
  const mouthLeft = landmarks[LANDMARK.MOUTH_LEFT];
  const mouthRight = landmarks[LANDMARK.MOUTH_RIGHT];
  const leftShoulder = landmarks[LANDMARK.LEFT_SHOULDER];
  const rightShoulder = landmarks[LANDMARK.RIGHT_SHOULDER];

  if (
    !isVisibleLandmark(leftEye) ||
    !isVisibleLandmark(rightEye) ||
    !isVisibleLandmark(nose) ||
    !isVisibleLandmark(leftShoulder) ||
    !isVisibleLandmark(rightShoulder)
  ) {
    return null;
  }

  const leftEar = isVisibleLandmark(landmarks[LANDMARK.LEFT_EAR])
    ? landmarks[LANDMARK.LEFT_EAR]
    : leftEye;
  const rightEar = isVisibleLandmark(landmarks[LANDMARK.RIGHT_EAR])
    ? landmarks[LANDMARK.RIGHT_EAR]
    : rightEye;
  const mouthMidLandmark =
    isVisibleLandmark(mouthLeft) && isVisibleLandmark(mouthRight)
      ? {
          x: (mouthLeft.x + mouthRight.x) * 0.5,
          y: (mouthLeft.y + mouthRight.y) * 0.5,
        }
      : {
          x: nose.x,
          y: nose.y + Math.abs(leftEye.y - nose.y) * 2.4,
        };

  const leftEyePoint = mapLandmarkToCoverPoint(leftEye, coverRect, mirrorX);
  const rightEyePoint = mapLandmarkToCoverPoint(rightEye, coverRect, mirrorX);
  const leftEarPoint = mapLandmarkToCoverPoint(leftEar, coverRect, mirrorX);
  const rightEarPoint = mapLandmarkToCoverPoint(rightEar, coverRect, mirrorX);
  const nosePoint = mapLandmarkToCoverPoint(nose, coverRect, mirrorX);
  const mouthMidPoint = mapLandmarkToCoverPoint(mouthMidLandmark, coverRect, mirrorX);
  const leftShoulderPoint = mapLandmarkToCoverPoint(leftShoulder, coverRect, mirrorX);
  const rightShoulderPoint = mapLandmarkToCoverPoint(rightShoulder, coverRect, mirrorX);

  const eyeMid = midpoint(leftEyePoint, rightEyePoint);
  const shoulderMid = midpoint(leftShoulderPoint, rightShoulderPoint);
  const faceAnchorMid = midpoint(leftEarPoint, rightEarPoint);

  const eyeSpan = distance(leftEyePoint, rightEyePoint);
  const earSpan = distance(leftEarPoint, rightEarPoint);
  const shoulderSpan = distance(leftShoulderPoint, rightShoulderPoint);
  const faceHeightUnit = Math.max(distance(eyeMid, mouthMidPoint), eyeSpan * 0.55);

  if (eyeSpan <= 1 || shoulderSpan <= 1) {
    return null;
  }

  const radiusX = clamp(
    Math.max(earSpan * 0.72, eyeSpan * 1.05, shoulderSpan * 0.18),
    18,
    coverRect.width * 0.28,
  );
  const radiusY = clamp(
    Math.max(radiusX * 1.24, faceHeightUnit * 1.65),
    24,
    coverRect.height * 0.34,
  );
  const center = {
    x: (faceAnchorMid.x + mouthMidPoint.x) * 0.5,
    y:
      eyeMid.y * 0.38 +
      mouthMidPoint.y * 0.62 -
      faceHeightUnit * 0.18,
  };
  const rotation = Math.atan2(
    rightEarPoint.y - leftEarPoint.y,
    rightEarPoint.x - leftEarPoint.x,
  );
  const chinBase = {
    x: (mouthMidPoint.x + nosePoint.x) * 0.5,
    y: Math.min(
      shoulderMid.y - faceHeightUnit * 0.18,
      center.y + radiusY * 0.9,
    ),
  };
  const neckBottomCenter = {
    x: shoulderMid.x,
    y: shoulderMid.y - Math.min(shoulderSpan * 0.08, faceHeightUnit * 0.32),
  };
  const neck = buildNeckQuad(
    chinBase,
    neckBottomCenter,
    radiusX * 0.18,
    Math.min(radiusX * 0.3, shoulderSpan * 0.18),
  );

  return {
    head: {
      center,
      radiusX,
      radiusY,
      rotation,
    },
    neck,
  };
}
