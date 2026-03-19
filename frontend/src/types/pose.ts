import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

/** MediaPipe 33개 랜드마크 인덱스 상수. */
export const LANDMARK = {
  NOSE: 0,
  LEFT_EYE_INNER: 1,
  LEFT_EYE: 2,
  LEFT_EYE_OUTER: 3,
  RIGHT_EYE_INNER: 4,
  RIGHT_EYE: 5,
  RIGHT_EYE_OUTER: 6,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  MOUTH_LEFT: 9,
  MOUTH_RIGHT: 10,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_THUMB: 21,
  RIGHT_THUMB: 22,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const;

export interface JointRotation {
  x: number;
  y: number;
  z: number;
}

export interface PoseRig {
  hips: {
    position: { x: number; y: number; z: number };
    rotation: JointRotation;
  };
  spine: JointRotation;
  chest: JointRotation;
  leftUpperArm: JointRotation;
  leftLowerArm: JointRotation;
  rightUpperArm: JointRotation;
  rightLowerArm: JointRotation;
  leftUpperLeg?: JointRotation;
  leftLowerLeg?: JointRotation;
  rightUpperLeg?: JointRotation;
  rightLowerLeg?: JointRotation;
}

export interface PoseState {
  landmarks: NormalizedLandmark[] | null;
  worldLandmarks: NormalizedLandmark[] | null;
  poseRig: PoseRig | null;
  confidence: number;
  fps: number;
  isTracking: boolean;
}

export interface SmoothingConfig {
  positionAlpha: number;
  rotationAlpha: number;
  visibilityThreshold: number;
}

export const DEFAULT_SMOOTHING: SmoothingConfig = {
  positionAlpha: 0.7,
  rotationAlpha: 0.6,
  visibilityThreshold: 0.5,
};
