import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

import type { SilhouetteWidths } from '@/types/measurement';
import { LANDMARK, type PoseRig } from '@/types/pose';

const MOCK_SILHOUETTE_WIDTHS: SilhouetteWidths = {
  shoulderWidthPx: 210,
  chestWidthPx: 220,
  waistWidthPx: 180,
  hipWidthPx: 200,
};

export function isE2EMockMode(): boolean {
  return process.env.NEXT_PUBLIC_E2E_MOCKS === '1';
}

export function createMockPoseLandmarks(): NormalizedLandmark[] {
  const landmarks = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  landmarks[LANDMARK.NOSE] = { x: 0.5, y: 0.18, z: -0.02, visibility: 1 };
  landmarks[LANDMARK.LEFT_EYE] = { x: 0.47, y: 0.22, z: -0.02, visibility: 1 };
  landmarks[LANDMARK.RIGHT_EYE] = { x: 0.53, y: 0.22, z: -0.02, visibility: 1 };
  landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.42, y: 0.32, z: -0.04, visibility: 1 };
  landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.58, y: 0.32, z: -0.04, visibility: 1 };
  landmarks[LANDMARK.LEFT_ELBOW] = { x: 0.38, y: 0.45, z: -0.03, visibility: 1 };
  landmarks[LANDMARK.RIGHT_ELBOW] = { x: 0.62, y: 0.45, z: -0.03, visibility: 1 };
  landmarks[LANDMARK.LEFT_WRIST] = { x: 0.35, y: 0.58, z: -0.02, visibility: 1 };
  landmarks[LANDMARK.RIGHT_WRIST] = { x: 0.65, y: 0.58, z: -0.02, visibility: 1 };
  landmarks[LANDMARK.LEFT_HIP] = { x: 0.45, y: 0.58, z: -0.03, visibility: 1 };
  landmarks[LANDMARK.RIGHT_HIP] = { x: 0.55, y: 0.58, z: -0.03, visibility: 1 };
  landmarks[LANDMARK.LEFT_KNEE] = { x: 0.45, y: 0.76, z: -0.02, visibility: 1 };
  landmarks[LANDMARK.RIGHT_KNEE] = { x: 0.55, y: 0.76, z: -0.02, visibility: 1 };
  landmarks[LANDMARK.LEFT_ANKLE] = { x: 0.45, y: 0.92, z: 0, visibility: 1 };
  landmarks[LANDMARK.RIGHT_ANKLE] = { x: 0.55, y: 0.92, z: 0, visibility: 1 };

  return landmarks;
}

export function createMockPoseRig(): PoseRig {
  return {
    hips: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0.08, y: 0, z: 0 },
    },
    spine: { x: 0.04, y: 0, z: 0 },
    chest: { x: 0.02, y: 0, z: 0 },
    leftUpperArm: { x: 0.1, y: -0.05, z: 0.08 },
    leftLowerArm: { x: 0.12, y: 0, z: 0.02 },
    rightUpperArm: { x: 0.1, y: 0.05, z: -0.08 },
    rightLowerArm: { x: 0.12, y: 0, z: -0.02 },
    leftUpperLeg: { x: 0.02, y: 0, z: 0 },
    leftLowerLeg: { x: 0.02, y: 0, z: 0 },
    rightUpperLeg: { x: 0.02, y: 0, z: 0 },
    rightLowerLeg: { x: 0.02, y: 0, z: 0 },
  };
}

export function createMockSilhouetteWidths(): SilhouetteWidths {
  return { ...MOCK_SILHOUETTE_WIDTHS };
}
