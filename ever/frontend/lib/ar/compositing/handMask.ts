import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

import { LANDMARK } from '@/types/pose';
import {
  mapLandmarkToCoverPoint,
  type CoverRect,
  type Point2D,
} from '@/lib/ar/compositing/videoCover';

export interface HandForegroundShape {
  elbow: Point2D | null;
  wrist: Point2D;
  handCenter: Point2D;
  forearmRadius: number;
  handRadius: number;
}

export interface HandForegroundMask {
  left: HandForegroundShape | null;
  right: HandForegroundShape | null;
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

function distance(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function averagePoints(points: readonly Point2D[]): Point2D {
  const total = points.reduce(
    (accumulator, point) => ({
      x: accumulator.x + point.x,
      y: accumulator.y + point.y,
    }),
    { x: 0, y: 0 },
  );

  return {
    x: total.x / points.length,
    y: total.y / points.length,
  };
}

function computeShoulderSpan(
  landmarks: NormalizedLandmark[],
  coverRect: CoverRect,
  mirrorX: boolean,
): number {
  const leftShoulder = landmarks[LANDMARK.LEFT_SHOULDER];
  const rightShoulder = landmarks[LANDMARK.RIGHT_SHOULDER];

  if (!isVisibleLandmark(leftShoulder) || !isVisibleLandmark(rightShoulder)) {
    return coverRect.width * 0.22;
  }

  const leftShoulderPoint = mapLandmarkToCoverPoint(leftShoulder, coverRect, mirrorX);
  const rightShoulderPoint = mapLandmarkToCoverPoint(rightShoulder, coverRect, mirrorX);

  return distance(leftShoulderPoint, rightShoulderPoint);
}

function computeHandShape(
  landmarks: NormalizedLandmark[],
  coverRect: CoverRect,
  mirrorX: boolean,
  elbowIndex: number,
  wristIndex: number,
  thumbIndex: number,
  indexFingerIndex: number,
  pinkyIndex: number,
  shoulderSpan: number,
): HandForegroundShape | null {
  const wrist = landmarks[wristIndex];

  if (!isVisibleLandmark(wrist)) {
    return null;
  }

  const elbow = isVisibleLandmark(landmarks[elbowIndex]) ? landmarks[elbowIndex] : null;
  const points = [
    wrist,
    landmarks[thumbIndex],
    landmarks[indexFingerIndex],
    landmarks[pinkyIndex],
  ]
    .filter(isVisibleLandmark)
    .map((landmark) => mapLandmarkToCoverPoint(landmark, coverRect, mirrorX));

  const wristPoint = mapLandmarkToCoverPoint(wrist, coverRect, mirrorX);
  const handPoints = points.length > 0 ? points : [wristPoint];
  const handCenter = averagePoints(handPoints);
  const forearmRadius = clamp(shoulderSpan * 0.04, 10, coverRect.width * 0.035);
  const maxHandDistance = handPoints.reduce(
    (maximumDistance, point) => Math.max(maximumDistance, distance(handCenter, point)),
    forearmRadius * 0.7,
  );
  const handRadius = clamp(
    maxHandDistance * 1.25,
    forearmRadius * 0.95,
    coverRect.width * 0.05,
  );

  return {
    elbow: elbow ? mapLandmarkToCoverPoint(elbow, coverRect, mirrorX) : null,
    wrist: wristPoint,
    handCenter,
    forearmRadius,
    handRadius,
  };
}

/** 손과 손목이 의류보다 앞에 오도록 복원할 기하 마스크를 계산한다. */
export function computeHandForegroundMask(
  landmarks: NormalizedLandmark[],
  coverRect: CoverRect,
  mirrorX: boolean = false,
): HandForegroundMask {
  const shoulderSpan = computeShoulderSpan(landmarks, coverRect, mirrorX);

  return {
    left: computeHandShape(
      landmarks,
      coverRect,
      mirrorX,
      LANDMARK.LEFT_ELBOW,
      LANDMARK.LEFT_WRIST,
      LANDMARK.LEFT_THUMB,
      LANDMARK.LEFT_INDEX,
      LANDMARK.LEFT_PINKY,
      shoulderSpan,
    ),
    right: computeHandShape(
      landmarks,
      coverRect,
      mirrorX,
      LANDMARK.RIGHT_ELBOW,
      LANDMARK.RIGHT_WRIST,
      LANDMARK.RIGHT_THUMB,
      LANDMARK.RIGHT_INDEX,
      LANDMARK.RIGHT_PINKY,
      shoulderSpan,
    ),
  };
}
