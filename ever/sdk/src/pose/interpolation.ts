import type { SilhouetteWidths } from "../types/measurement";
import type { JointRotation, PoseLandmarkLike, PoseRig } from "../types/pose";

export interface PoseFrameSnapshot {
  landmarks: PoseLandmarkLike[] | null;
  worldLandmarks: PoseLandmarkLike[] | null;
  poseRig: PoseRig | null;
  confidence: number;
  isTracking: boolean;
  silhouetteWidths: SilhouetteWidths | null;
}

export function lerpValue(start: number, end: number, alpha: number): number {
  return start + (end - start) * alpha;
}

export function interpolateLandmarks(
  previous: PoseLandmarkLike[] | null,
  next: PoseLandmarkLike[] | null,
  alpha: number,
): PoseLandmarkLike[] | null {
  if (!next) {
    return null;
  }

  if (!previous || previous.length !== next.length) {
    return next;
  }

  return previous.map((landmark, index) => {
    const nextLandmark = next[index];
    return {
      x: lerpValue(landmark.x, nextLandmark.x, alpha),
      y: lerpValue(landmark.y, nextLandmark.y, alpha),
      z: lerpValue(landmark.z ?? 0, nextLandmark.z ?? 0, alpha),
      visibility: lerpValue(
        landmark.visibility ?? 0,
        nextLandmark.visibility ?? 0,
        alpha,
      ),
    };
  });
}

function interpolateJointRotation(
  previous: JointRotation,
  next: JointRotation,
  alpha: number,
): JointRotation {
  return {
    x: lerpValue(previous.x, next.x, alpha),
    y: lerpValue(previous.y, next.y, alpha),
    z: lerpValue(previous.z, next.z, alpha),
  };
}

function interpolateOptionalRotation(
  previous: JointRotation | undefined,
  next: JointRotation | undefined,
  alpha: number,
): JointRotation | undefined {
  if (!previous || !next) {
    return next ?? previous;
  }

  return interpolateJointRotation(previous, next, alpha);
}

export function interpolatePoseRig(
  previous: PoseRig | null,
  next: PoseRig | null,
  alpha: number,
): PoseRig | null {
  if (!next) {
    return null;
  }

  if (!previous) {
    return next;
  }

  return {
    hips: {
      position: {
        x: lerpValue(previous.hips.position.x, next.hips.position.x, alpha),
        y: lerpValue(previous.hips.position.y, next.hips.position.y, alpha),
        z: lerpValue(previous.hips.position.z, next.hips.position.z, alpha),
      },
      rotation: interpolateJointRotation(previous.hips.rotation, next.hips.rotation, alpha),
    },
    spine: interpolateJointRotation(previous.spine, next.spine, alpha),
    chest: interpolateJointRotation(previous.chest, next.chest, alpha),
    leftUpperArm: interpolateJointRotation(previous.leftUpperArm, next.leftUpperArm, alpha),
    leftLowerArm: interpolateJointRotation(previous.leftLowerArm, next.leftLowerArm, alpha),
    rightUpperArm: interpolateJointRotation(previous.rightUpperArm, next.rightUpperArm, alpha),
    rightLowerArm: interpolateJointRotation(previous.rightLowerArm, next.rightLowerArm, alpha),
    leftUpperLeg: interpolateOptionalRotation(previous.leftUpperLeg, next.leftUpperLeg, alpha),
    leftLowerLeg: interpolateOptionalRotation(previous.leftLowerLeg, next.leftLowerLeg, alpha),
    rightUpperLeg: interpolateOptionalRotation(previous.rightUpperLeg, next.rightUpperLeg, alpha),
    rightLowerLeg: interpolateOptionalRotation(previous.rightLowerLeg, next.rightLowerLeg, alpha),
  };
}

export function interpolateSilhouetteWidths(
  previous: SilhouetteWidths | null,
  next: SilhouetteWidths | null,
  alpha: number,
): SilhouetteWidths | null {
  if (!next) {
    return null;
  }

  if (!previous) {
    return next;
  }

  return {
    shoulderWidthPx: lerpValue(previous.shoulderWidthPx, next.shoulderWidthPx, alpha),
    chestWidthPx: lerpValue(previous.chestWidthPx, next.chestWidthPx, alpha),
    waistWidthPx: lerpValue(previous.waistWidthPx, next.waistWidthPx, alpha),
    hipWidthPx: lerpValue(previous.hipWidthPx, next.hipWidthPx, alpha),
  };
}

export function createInitialPoseSnapshot(): PoseFrameSnapshot {
  return {
    landmarks: null,
    worldLandmarks: null,
    poseRig: null,
    confidence: 0,
    isTracking: false,
    silhouetteWidths: null,
  };
}

export function interpolatePoseSnapshot(
  previous: PoseFrameSnapshot | null,
  next: PoseFrameSnapshot,
  alpha: number,
): PoseFrameSnapshot {
  if (!previous || !previous.isTracking || !next.isTracking || !next.landmarks) {
    return next;
  }

  return {
    landmarks: interpolateLandmarks(previous.landmarks, next.landmarks, alpha),
    worldLandmarks: interpolateLandmarks(previous.worldLandmarks, next.worldLandmarks, alpha),
    poseRig: interpolatePoseRig(previous.poseRig, next.poseRig, alpha),
    confidence: lerpValue(previous.confidence, next.confidence, alpha),
    isTracking: next.isTracking,
    silhouetteWidths: interpolateSilhouetteWidths(
      previous.silhouetteWidths,
      next.silhouetteWidths,
      alpha,
    ),
  };
}
