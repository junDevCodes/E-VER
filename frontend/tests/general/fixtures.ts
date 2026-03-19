import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

import type { BodyMeasurements } from '@/types/measurement';
import type { PoseRig } from '@/types/pose';

export function createLandmarks(
  overrides: Partial<Record<number, Partial<NormalizedLandmark>>> = {},
): NormalizedLandmark[] {
  return Array.from({ length: 33 }, (_, index) => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
    ...overrides[index],
  }));
}

export function createPoseRig(): PoseRig {
  return {
    hips: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    spine: { x: 0, y: 0, z: 0 },
    chest: { x: 0, y: 0, z: 0 },
    leftUpperArm: { x: 0, y: 0, z: 0 },
    leftLowerArm: { x: 0, y: 0, z: 0 },
    rightUpperArm: { x: 0, y: 0, z: 0 },
    rightLowerArm: { x: 0, y: 0, z: 0 },
    leftUpperLeg: { x: 0, y: 0, z: 0 },
    leftLowerLeg: { x: 0, y: 0, z: 0 },
    rightUpperLeg: { x: 0, y: 0, z: 0 },
    rightLowerLeg: { x: 0, y: 0, z: 0 },
  };
}

export function createMeasurements(
  overrides: Partial<BodyMeasurements> = {},
): BodyMeasurements {
  return {
    heightCm: 170,
    shoulderWidthCm: 43,
    chestCircumferenceCm: 95,
    waistCircumferenceCm: 81,
    hipWidthCm: 34,
    armLengthCm: 58,
    legLengthCm: 96,
    torsoLengthCm: 52,
    accuracyGrade: 'standard',
    confidenceScore: 0.86,
    measurementMethod: 'silhouette_bmi',
    measuredAt: '2026-03-17T12:34:56.000Z',
    ...overrides,
  };
}
