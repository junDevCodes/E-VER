import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

import { DEFAULT_SMOOTHING } from "@/types/pose";
import type { JointRotation, PoseRig, SmoothingConfig } from "@/types/pose";

type LandmarkLike = Pick<NormalizedLandmark, "x" | "y" | "z"> & {
  visibility?: number | null;
};

function normalizeVisibility(visibility?: number | null): number {
  return typeof visibility === "number" ? visibility : 0;
}

export function normalizeLandmark(landmark: LandmarkLike): NormalizedLandmark {
  return {
    x: landmark.x,
    y: landmark.y,
    z: landmark.z,
    visibility: normalizeVisibility(landmark.visibility),
  };
}

export function normalizeLandmarks(landmarks: LandmarkLike[]): NormalizedLandmark[] {
  return landmarks.map(normalizeLandmark);
}

function cloneLandmark(landmark: NormalizedLandmark): NormalizedLandmark {
  return normalizeLandmark(landmark);
}

function normalizeAngle(angle: number): number {
  const twoPi = Math.PI * 2;
  let normalized = (angle + Math.PI) % twoPi;

  if (normalized < 0) {
    normalized += twoPi;
  }

  return normalized - Math.PI;
}

function lerpAngle(prev: number, next: number, alpha: number): number {
  const delta = normalizeAngle(next - prev);
  return normalizeAngle(prev + delta * alpha);
}

export class LandmarkSmoother {
  private prev: NormalizedLandmark[] | null = null;

  private readonly config: SmoothingConfig;

  constructor(config: SmoothingConfig = DEFAULT_SMOOTHING) {
    this.config = config;
  }

  smooth(current: NormalizedLandmark[]): NormalizedLandmark[] {
    if (current.length === 0) {
      this.prev = null;
      return [];
    }

    const normalizedCurrent = normalizeLandmarks(current);

    if (!this.prev || this.prev.length !== normalizedCurrent.length) {
      this.prev = normalizedCurrent.map(cloneLandmark);
      return normalizedCurrent.map(cloneLandmark);
    }

    const alpha = this.config.positionAlpha;
    const result = normalizedCurrent.map((landmark, index) => {
      const previous = this.prev![index];

      if (landmark.visibility < this.config.visibilityThreshold) {
        return {
          ...cloneLandmark(previous),
          visibility: landmark.visibility,
        };
      }

      return {
        x: previous.x + alpha * (landmark.x - previous.x),
        y: previous.y + alpha * (landmark.y - previous.y),
        z: previous.z + alpha * (landmark.z - previous.z),
        visibility: landmark.visibility,
      };
    });

    this.prev = result.map(cloneLandmark);
    return result;
  }

  reset(): void {
    this.prev = null;
  }
}

export function lerpRotation(
  prev: JointRotation,
  next: JointRotation,
  alpha: number,
): JointRotation {
  return {
    x: lerpAngle(prev.x, next.x, alpha),
    y: lerpAngle(prev.y, next.y, alpha),
    z: lerpAngle(prev.z, next.z, alpha),
  };
}

function smoothOptionalRotation(
  prev: JointRotation | undefined,
  next: JointRotation | undefined,
  alpha: number,
): JointRotation | undefined {
  if (!next) {
    return prev;
  }

  if (!prev) {
    return next;
  }

  return lerpRotation(prev, next, alpha);
}

export function smoothPoseRig(
  prev: PoseRig | null,
  next: PoseRig,
  alpha: number = DEFAULT_SMOOTHING.rotationAlpha,
): PoseRig {
  if (!prev) {
    return next;
  }

  return {
    hips: {
      position: {
        x: prev.hips.position.x + alpha * (next.hips.position.x - prev.hips.position.x),
        y: prev.hips.position.y + alpha * (next.hips.position.y - prev.hips.position.y),
        z: prev.hips.position.z + alpha * (next.hips.position.z - prev.hips.position.z),
      },
      rotation: lerpRotation(prev.hips.rotation, next.hips.rotation, alpha),
    },
    spine: lerpRotation(prev.spine, next.spine, alpha),
    chest: lerpRotation(prev.chest, next.chest, alpha),
    leftUpperArm: lerpRotation(prev.leftUpperArm, next.leftUpperArm, alpha),
    leftLowerArm: lerpRotation(prev.leftLowerArm, next.leftLowerArm, alpha),
    rightUpperArm: lerpRotation(prev.rightUpperArm, next.rightUpperArm, alpha),
    rightLowerArm: lerpRotation(prev.rightLowerArm, next.rightLowerArm, alpha),
    leftUpperLeg: smoothOptionalRotation(prev.leftUpperLeg, next.leftUpperLeg, alpha),
    leftLowerLeg: smoothOptionalRotation(prev.leftLowerLeg, next.leftLowerLeg, alpha),
    rightUpperLeg: smoothOptionalRotation(prev.rightUpperLeg, next.rightUpperLeg, alpha),
    rightLowerLeg: smoothOptionalRotation(prev.rightLowerLeg, next.rightLowerLeg, alpha),
  };
}
