import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import * as THREE from 'three';
import { LANDMARK, type PoseRig } from '@/types/pose';

const MIN_YAW_COSINE = 0.45;
const MIN_SHOULDER_TO_TORSO_RATIO = 0.72;
const MAX_SHOULDER_TO_TORSO_RATIO = 1.02;
const MAX_BODY_YAW_RADIANS = 1.1;
const MAX_GARMENT_ROLL_RADIANS = Math.PI / 6;
const POSITION_EPSILON = 1e-4;
const POSITION_EPSILON_SQUARED = POSITION_EPSILON * POSITION_EPSILON;
// --- world landmark 블렌드 전환 구간 ---
// 정면(yaw≈0)에서는 worldBasedWidth를 사용하지 않아 z-noise 영향을 제거하고,
// 측면 회전이 시작되면 점진적으로 worldBasedWidth를 반영한다.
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

/** 측면 회전 중에도 의류 기준 폭이 급격히 줄지 않도록 보정한다. */
export function computeFacingAwareShoulderWidth(
  shoulderWidth: number,
  torsoHeight: number,
  bodyYaw: number,
): number {
  const clampedYaw = Math.min(Math.abs(bodyYaw), MAX_BODY_YAW_RADIANS);
  const yawCompensation = 1 / Math.max(Math.cos(clampedYaw), MIN_YAW_COSINE);
  const widthFromYaw = shoulderWidth * yawCompensation;
  const torsoFallbackWidth = torsoHeight * MIN_SHOULDER_TO_TORSO_RATIO;

  return Math.max(widthFromYaw, torsoFallbackWidth, shoulderWidth);
}

/**
 * world landmark 비율까지 반영해서 의류 폭을 안정적으로 계산한다.
 *
 * 핵심 원리: MediaPipe world landmark의 z좌표는 x/y 대비 정확도가 낮다
 * (내부 가중치 0.2 vs 1.0). 이 z-noise가 카메라 거리에 따라 변동하면
 * distance3D 기반 shoulderToTorsoRatio가 불안정해지고, Math.max가
 * facingAwareWidth와 worldBasedWidth 사이를 flip-flop하여
 * 거리별 스케일 점프가 발생한다.
 *
 * 해결: yaw 기반 가중 블렌드.
 * - 정면(|yaw| < 0.3rad): worldBasedWidth 영향 0 → 2D 투영값만 사용
 * - 측면(|yaw| > 0.7rad): worldBasedWidth 영향 1 → 3D 비율로 안정화
 * - 전환 구간: 부드러운 선형 보간
 */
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

  // 정면에서는 투영 기반 값을 신뢰하고, 측면에서만 world 보정을 적용한다.
  const absYaw = Math.abs(bodyYaw);
  const worldInfluence = clamp(
    (absYaw - WORLD_BLEND_YAW_START) / WORLD_BLEND_YAW_RANGE,
    0,
    1,
  );
  const maxWidth = Math.max(facingAwareWidth, worldBasedWidth);

  return facingAwareWidth + (maxWidth - facingAwareWidth) * worldInfluence;
}

/** 포즈 추적 결과에서 의류 그룹이 따라갈 기본 yaw를 계산한다. */
export function computeGarmentGroupYaw(poseRig: PoseRig | null): number {
  if (!poseRig) {
    return 0;
  }

  const combinedYaw = poseRig.hips.rotation.y * 0.85 + poseRig.chest.y * 0.15;
  return clamp(combinedYaw, -MAX_BODY_YAW_RADIANS, MAX_BODY_YAW_RADIANS);
}

/** 화면상 어깨 기울기를 앞뒤 전환과 무관한 안정적인 의류 roll 값으로 계산한다. */
export function computeGarmentGroupRoll(
  leftShoulder: Pick<NormalizedLandmark, 'x' | 'y'>,
  rightShoulder: Pick<NormalizedLandmark, 'x' | 'y'>,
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

/** 몸통 네 점으로 의류 루트가 따라가야 할 orientation을 계산한다. */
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
  a: Pick<NormalizedLandmark, 'x' | 'y' | 'z'>,
  b: Pick<NormalizedLandmark, 'x' | 'y' | 'z'>,
): { x: number; y: number; z: number } {
  return {
    x: (a.x + b.x) * 0.5,
    y: (a.y + b.y) * 0.5,
    z: ((a.z ?? 0) + (b.z ?? 0)) * 0.5,
  };
}

function distance3D(
  a: Pick<NormalizedLandmark, 'x' | 'y' | 'z'>,
  b: Pick<NormalizedLandmark, 'x' | 'y' | 'z'>,
): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z ?? 0) - (b.z ?? 0);

  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}
