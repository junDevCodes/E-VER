/**
 * GLB 본 이름과 PoseRig 필드 매핑이다.
 *
 * Blender 리깅 스크립트 기준 본 이름:
 * Hips, Spine, Chest, Neck, Head,
 * LeftShoulder, LeftUpperArm, LeftLowerArm, LeftHand,
 * RightShoulder, RightUpperArm, RightLowerArm, RightHand,
 * LeftUpperLeg, LeftLowerLeg, LeftFoot,
 * RightUpperLeg, RightLowerLeg, RightFoot
 */
import type { JointRotation, PoseRig } from '@/types/pose';

type RotationScale =
  | number
  | Partial<Record<keyof JointRotation, number>>;

interface BoneMappingEntry {
  /** PoseRig에서 회전값을 가져올 필드 */
  rigKey: keyof PoseRig | null;
  /** 축별 회전 스케일 */
  rotationScale?: RotationScale;
  /** 축별 회전 제한 범위 */
  rotationLimits?: Partial<Record<keyof JointRotation, { min: number; max: number }>>;
}

const DEG_TO_RAD = Math.PI / 180;

const SHOULDER_X_LIMIT = { min: -70 * DEG_TO_RAD, max: 70 * DEG_TO_RAD };
const SHOULDER_Z_LIMIT = { min: -45 * DEG_TO_RAD, max: 45 * DEG_TO_RAD };
const UPPER_ARM_X_LIMIT = { min: -150 * DEG_TO_RAD, max: 150 * DEG_TO_RAD };
const UPPER_ARM_Z_LIMIT = { min: -90 * DEG_TO_RAD, max: 90 * DEG_TO_RAD };
const LOWER_ARM_X_LIMIT = { min: 0, max: 150 * DEG_TO_RAD };

export const BONE_MAPPING: Record<string, BoneMappingEntry> = {
  // 몸통 전신 방향은 그룹 yaw가 담당하므로 torso 본의 y 축은 약하게만 따라간다.
  Hips: { rigKey: 'hips', rotationScale: { x: 0.4, y: 0.05, z: 0.4 } },
  Spine: { rigKey: 'spine', rotationScale: { x: 0.7, y: 0.18, z: 0.7 } },
  Chest: { rigKey: 'chest', rotationScale: { x: 0.5, y: 0.12, z: 0.5 } },
  Neck: { rigKey: null },
  Head: { rigKey: null },

  // 왼팔
  LeftShoulder: {
    rigKey: 'leftUpperArm',
    rotationScale: 0.45,
    rotationLimits: { x: SHOULDER_X_LIMIT, z: SHOULDER_Z_LIMIT },
  },
  LeftUpperArm: {
    rigKey: 'leftUpperArm',
    rotationScale: 1.0,
    rotationLimits: { x: UPPER_ARM_X_LIMIT, z: UPPER_ARM_Z_LIMIT },
  },
  LeftLowerArm: {
    rigKey: 'leftLowerArm',
    rotationScale: 1.0,
    rotationLimits: { x: LOWER_ARM_X_LIMIT },
  },
  LeftHand: { rigKey: null },

  // 오른팔
  RightShoulder: {
    rigKey: 'rightUpperArm',
    rotationScale: 0.45,
    rotationLimits: { x: SHOULDER_X_LIMIT, z: SHOULDER_Z_LIMIT },
  },
  RightUpperArm: {
    rigKey: 'rightUpperArm',
    rotationScale: 1.0,
    rotationLimits: { x: UPPER_ARM_X_LIMIT, z: UPPER_ARM_Z_LIMIT },
  },
  RightLowerArm: {
    rigKey: 'rightLowerArm',
    rotationScale: 1.0,
    rotationLimits: { x: LOWER_ARM_X_LIMIT },
  },
  RightHand: { rigKey: null },

  // 왼다리
  LeftUpperLeg: { rigKey: 'leftUpperLeg', rotationScale: 0.8 },
  LeftLowerLeg: { rigKey: 'leftLowerLeg', rotationScale: 0.8 },
  LeftFoot: { rigKey: null },

  // 오른다리
  RightUpperLeg: { rigKey: 'rightUpperLeg', rotationScale: 0.8 },
  RightLowerLeg: { rigKey: 'rightLowerLeg', rotationScale: 0.8 },
  RightFoot: { rigKey: null },
};

/** PoseRig에서 특정 본의 회전값을 추출한다. */
export function getBoneRotation(
  boneName: string,
  poseRig: PoseRig,
): JointRotation | null {
  const mapping = BONE_MAPPING[boneName];
  if (!mapping || !mapping.rigKey) {
    return null;
  }

  const rigValue = poseRig[mapping.rigKey];
  if (!rigValue) {
    return null;
  }

  let rotation: JointRotation;
  if (mapping.rigKey === 'hips' && 'rotation' in rigValue) {
    rotation = (rigValue as { rotation: JointRotation }).rotation;
  } else {
    rotation = rigValue as JointRotation;
  }

  const scaledRotation = applyRotationScale(rotation, mapping.rotationScale);

  return {
    x: clampRotationAxis(scaledRotation.x, mapping.rotationLimits?.x),
    y: clampRotationAxis(scaledRotation.y, mapping.rotationLimits?.y),
    z: clampRotationAxis(scaledRotation.z, mapping.rotationLimits?.z),
  };
}

function applyRotationScale(
  rotation: JointRotation,
  scale: RotationScale = 1,
): JointRotation {
  if (typeof scale === 'number') {
    return {
      x: rotation.x * scale,
      y: rotation.y * scale,
      z: rotation.z * scale,
    };
  }

  return {
    x: rotation.x * (scale.x ?? 1),
    y: rotation.y * (scale.y ?? 1),
    z: rotation.z * (scale.z ?? 1),
  };
}

function clampRotationAxis(
  value: number,
  limit?: { min: number; max: number },
): number {
  if (!limit) {
    return value;
  }

  return Math.min(limit.max, Math.max(limit.min, value));
}
