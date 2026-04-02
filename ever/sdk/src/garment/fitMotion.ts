import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import * as THREE from "three";

import { clamp } from "../math";
import { LANDMARK } from "../types/pose";
import type { PoseRig } from "../types/pose";

const MIN_YAW_COSINE = 0.45;
const MIN_SHOULDER_TO_TORSO_RATIO = 0.72;
const MAX_SHOULDER_TO_TORSO_RATIO = 1.02;
const MAX_BODY_YAW_RADIANS = 1.1;
const MAX_GARMENT_ROLL_RADIANS = Math.PI / 6;
const POSITION_EPSILON = 1e-4;
const POSITION_EPSILON_SQUARED = POSITION_EPSILON * POSITION_EPSILON;
const WORLD_BLEND_YAW_START = 0.35;
const WORLD_BLEND_YAW_RANGE = 0.6;

const tempShoulderMid = new THREE.Vector3();
const tempHipMid = new THREE.Vector3();
const tempRightAxis = new THREE.Vector3();
const tempUpAxis = new THREE.Vector3();
const tempProjectedUpAxis = new THREE.Vector3();
const tempForwardAxis = new THREE.Vector3();
const tempBasisMatrix = new THREE.Matrix4();

interface StableShoulderWidthInput {
  projectedShoulderWidth: number;
  projectedTorsoHeight: number;
  bodyYaw: number;
  worldLandmarks?: NormalizedLandmark[] | null;
}

interface GarmentRootOrientationInput {
  leftShoulder: THREE.Vector3;
  rightShoulder: THREE.Vector3;
  leftHip: THREE.Vector3;
  rightHip: THREE.Vector3;
}

export function computeFacingAwareShoulderWidth(
  shoulderWidth: number,
  torsoHeight: number,
  bodyYaw: number,
): number {
  const absYaw = Math.abs(bodyYaw);
  // 정면에 가까울 때는 실제 shoulder 폭을 그대로 신뢰한다.
  if (absYaw < WORLD_BLEND_YAW_START) {
    return shoulderWidth;
  }

  const clampedYaw = Math.min(absYaw, MAX_BODY_YAW_RADIANS);
  const yawCompensation = 1 / Math.max(Math.cos(clampedYaw), MIN_YAW_COSINE);
  const widthFromYaw = shoulderWidth * yawCompensation;
  const torsoFallbackWidth = torsoHeight * MIN_SHOULDER_TO_TORSO_RATIO;

  return Math.max(widthFromYaw, torsoFallbackWidth, shoulderWidth);
}

export function computeStableShoulderWidth({
  projectedShoulderWidth,
  projectedTorsoHeight,
  bodyYaw,
  worldLandmarks,
}: StableShoulderWidthInput): number {
  const facingAwareWidth = computeFacingAwareShoulderWidth(
    projectedShoulderWidth,
    projectedTorsoHeight,
    bodyYaw,
  );
  const worldBasedWidth = computeWorldBasedShoulderWidth(
    projectedTorsoHeight,
    worldLandmarks,
  );

  if (!worldBasedWidth) {
    return facingAwareWidth;
  }

  const absYaw = Math.abs(bodyYaw);
  const worldInfluence = clamp(
    (absYaw - WORLD_BLEND_YAW_START) / WORLD_BLEND_YAW_RANGE,
    0,
    1,
  );
  const maxWidth = Math.max(facingAwareWidth, worldBasedWidth);

  return facingAwareWidth + (maxWidth - facingAwareWidth) * worldInfluence;
}

export function computeGarmentGroupYaw(poseRig: PoseRig | null): number {
  if (!poseRig) {
    return 0;
  }

  const combinedYaw = poseRig.hips.rotation.y * 0.85 + poseRig.chest.y * 0.15;
  return clamp(combinedYaw, -MAX_BODY_YAW_RADIANS, MAX_BODY_YAW_RADIANS);
}

export function computeGarmentGroupRoll(
  leftShoulder: Pick<NormalizedLandmark, "x" | "y">,
  rightShoulder: Pick<NormalizedLandmark, "x" | "y">,
  bodyYaw: number,
): number {
  const screenLeftShoulder =
    leftShoulder.x <= rightShoulder.x ? leftShoulder : rightShoulder;
  const screenRightShoulder =
    leftShoulder.x <= rightShoulder.x ? rightShoulder : leftShoulder;
  const shoulderSpan = screenRightShoulder.x - screenLeftShoulder.x;

  if (shoulderSpan <= POSITION_EPSILON) {
    return 0;
  }

  const shoulderSlope = -(screenRightShoulder.y - screenLeftShoulder.y);
  const rawRoll = Math.atan2(shoulderSlope, shoulderSpan);
  const yawReliability = clamp(
    1 - Math.abs(bodyYaw) / MAX_BODY_YAW_RADIANS,
    0,
    1,
  );

  return clamp(
    rawRoll * yawReliability,
    -MAX_GARMENT_ROLL_RADIANS,
    MAX_GARMENT_ROLL_RADIANS,
  );
}

export function computeGarmentRootQuaternion(
  {
    leftShoulder,
    rightShoulder,
    leftHip,
    rightHip,
  }: GarmentRootOrientationInput,
  target: THREE.Quaternion = new THREE.Quaternion(),
): THREE.Quaternion | null {
  tempShoulderMid.copy(leftShoulder).add(rightShoulder).multiplyScalar(0.5);
  tempHipMid.copy(leftHip).add(rightHip).multiplyScalar(0.5);
  tempRightAxis.copy(rightShoulder).sub(leftShoulder);

  if (tempRightAxis.lengthSq() <= POSITION_EPSILON_SQUARED) {
    return null;
  }

  tempRightAxis.normalize();
  tempUpAxis.copy(tempShoulderMid).sub(tempHipMid);
  tempProjectedUpAxis.copy(tempRightAxis).multiplyScalar(
    tempUpAxis.dot(tempRightAxis),
  );
  tempUpAxis.sub(tempProjectedUpAxis);

  if (tempUpAxis.lengthSq() <= POSITION_EPSILON_SQUARED) {
    return null;
  }

  tempUpAxis.normalize();
  tempForwardAxis.crossVectors(tempRightAxis, tempUpAxis);

  if (tempForwardAxis.lengthSq() <= POSITION_EPSILON_SQUARED) {
    return null;
  }

  tempForwardAxis.normalize();
  tempUpAxis.crossVectors(tempForwardAxis, tempRightAxis).normalize();
  tempBasisMatrix.makeBasis(tempRightAxis, tempUpAxis, tempForwardAxis);

  return target.setFromRotationMatrix(tempBasisMatrix);
}

function computeWorldBasedShoulderWidth(
  projectedTorsoHeight: number,
  worldLandmarks?: NormalizedLandmark[] | null,
): number | null {
  if (
    !worldLandmarks ||
    worldLandmarks.length <= LANDMARK.RIGHT_HIP ||
    projectedTorsoHeight <= POSITION_EPSILON
  ) {
    return null;
  }

  const leftShoulder = worldLandmarks[LANDMARK.LEFT_SHOULDER];
  const rightShoulder = worldLandmarks[LANDMARK.RIGHT_SHOULDER];
  const leftHip = worldLandmarks[LANDMARK.LEFT_HIP];
  const rightHip = worldLandmarks[LANDMARK.RIGHT_HIP];

  if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) {
    return null;
  }

  const shoulderWidth = distance3D(leftShoulder, rightShoulder);
  const shoulderMid = midpoint3D(leftShoulder, rightShoulder);
  const hipMid = midpoint3D(leftHip, rightHip);
  const torsoHeight = distance3D(shoulderMid, hipMid);

  if (shoulderWidth <= POSITION_EPSILON || torsoHeight <= POSITION_EPSILON) {
    return null;
  }

  const shoulderToTorsoRatio = clamp(
    shoulderWidth / torsoHeight,
    MIN_SHOULDER_TO_TORSO_RATIO,
    MAX_SHOULDER_TO_TORSO_RATIO,
  );

  return projectedTorsoHeight * shoulderToTorsoRatio;
}

function midpoint3D(
  a: Pick<NormalizedLandmark, "x" | "y" | "z">,
  b: Pick<NormalizedLandmark, "x" | "y" | "z">,
): { x: number; y: number; z: number } {
  return {
    x: (a.x + b.x) * 0.5,
    y: (a.y + b.y) * 0.5,
    z: ((a.z ?? 0) + (b.z ?? 0)) * 0.5,
  };
}

function distance3D(
  a: Pick<NormalizedLandmark, "x" | "y" | "z">,
  b: Pick<NormalizedLandmark, "x" | "y" | "z">,
): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

