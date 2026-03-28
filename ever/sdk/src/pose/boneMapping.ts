import type { JointRotation, PoseRig } from "../types/pose";

type RotationScale = number | Partial<Record<keyof JointRotation, number>>;

interface BoneMappingEntry {
  rigKey: keyof PoseRig | null;
  rotationScale?: RotationScale;
  rotationLimits?: Partial<Record<keyof JointRotation, { min: number; max: number }>>;
}

const DEG_TO_RAD = Math.PI / 180;
const SHOULDER_X_LIMIT = { min: -70 * DEG_TO_RAD, max: 70 * DEG_TO_RAD };
const SHOULDER_Z_LIMIT = { min: -45 * DEG_TO_RAD, max: 45 * DEG_TO_RAD };
const UPPER_ARM_X_LIMIT = { min: -150 * DEG_TO_RAD, max: 150 * DEG_TO_RAD };
const UPPER_ARM_Z_LIMIT = { min: -90 * DEG_TO_RAD, max: 90 * DEG_TO_RAD };
const LOWER_ARM_X_LIMIT = { min: 0, max: 150 * DEG_TO_RAD };

export const BONE_MAPPING: Record<string, BoneMappingEntry> = {
  Hips: { rigKey: "hips", rotationScale: { x: 0.7, y: 0.3, z: 0.7 } },
  Spine: { rigKey: "spine", rotationScale: { x: 0.85, y: 0.4, z: 0.85 } },
  Chest: { rigKey: "chest", rotationScale: { x: 0.75, y: 0.35, z: 0.75 } },
  Neck: { rigKey: null },
  Head: { rigKey: null },
  LeftShoulder: {
    rigKey: "leftUpperArm",
    rotationScale: 0.45,
    rotationLimits: { x: SHOULDER_X_LIMIT, z: SHOULDER_Z_LIMIT },
  },
  LeftUpperArm: {
    rigKey: "leftUpperArm",
    rotationScale: 1.0,
    rotationLimits: { x: UPPER_ARM_X_LIMIT, z: UPPER_ARM_Z_LIMIT },
  },
  LeftLowerArm: {
    rigKey: "leftLowerArm",
    rotationScale: 1.0,
    rotationLimits: { x: LOWER_ARM_X_LIMIT },
  },
  LeftHand: { rigKey: "leftLowerArm", rotationScale: 0.5 },
  RightShoulder: {
    rigKey: "rightUpperArm",
    rotationScale: 0.45,
    rotationLimits: { x: SHOULDER_X_LIMIT, z: SHOULDER_Z_LIMIT },
  },
  RightUpperArm: {
    rigKey: "rightUpperArm",
    rotationScale: 1.0,
    rotationLimits: { x: UPPER_ARM_X_LIMIT, z: UPPER_ARM_Z_LIMIT },
  },
  RightLowerArm: {
    rigKey: "rightLowerArm",
    rotationScale: 1.0,
    rotationLimits: { x: LOWER_ARM_X_LIMIT },
  },
  RightHand: { rigKey: "rightLowerArm", rotationScale: 0.5 },
  LeftUpperLeg: { rigKey: "leftUpperLeg", rotationScale: 0.9 },
  LeftLowerLeg: { rigKey: "leftLowerLeg", rotationScale: 0.9 },
  LeftFoot: { rigKey: null },
  RightUpperLeg: { rigKey: "rightUpperLeg", rotationScale: 0.9 },
  RightLowerLeg: { rigKey: "rightLowerLeg", rotationScale: 0.9 },
  RightFoot: { rigKey: null },
};

const BONE_NAME_ALIASES: Record<string, string> = {
  Root: "Hips",
  root: "Hips",
  c_spine0: "Spine",
  c_spine1: "Spine",
  c_spine2: "Chest",
  c_spine3: "Chest",
  c_neck: "Neck",
  c_head: "Head",
  l_clavicle: "LeftShoulder",
  l_uparm: "LeftUpperArm",
  l_lowarm: "LeftLowerArm",
  l_wrist: "LeftHand",
  r_clavicle: "RightShoulder",
  r_uparm: "RightUpperArm",
  r_lowarm: "RightLowerArm",
  r_wrist: "RightHand",
  l_upleg: "LeftUpperLeg",
  l_lowleg: "LeftLowerLeg",
  l_foot: "LeftFoot",
  r_upleg: "RightUpperLeg",
  r_lowleg: "RightLowerLeg",
  r_foot: "RightFoot",
  mixamorig_Hips: "Hips",
  mixamorig_Spine: "Spine",
  mixamorig_Spine1: "Chest",
  mixamorig_Neck: "Neck",
  mixamorig_Head: "Head",
  mixamorig_LeftShoulder: "LeftShoulder",
  mixamorig_LeftArm: "LeftUpperArm",
  mixamorig_LeftForeArm: "LeftLowerArm",
  mixamorig_LeftHand: "LeftHand",
  mixamorig_RightShoulder: "RightShoulder",
  mixamorig_RightArm: "RightUpperArm",
  mixamorig_RightForeArm: "RightLowerArm",
  mixamorig_RightHand: "RightHand",
  mixamorig_LeftUpLeg: "LeftUpperLeg",
  mixamorig_LeftLeg: "LeftLowerLeg",
  mixamorig_LeftFoot: "LeftFoot",
  mixamorig_RightUpLeg: "RightUpperLeg",
  mixamorig_RightLeg: "RightLowerLeg",
  mixamorig_RightFoot: "RightFoot",
};

export function normalizeBoneName(boneName: string): string {
  if (BONE_MAPPING[boneName]) {
    return boneName;
  }
  return BONE_NAME_ALIASES[boneName] ?? boneName;
}

export function getBoneRotation(
  boneName: string,
  poseRig: PoseRig,
): JointRotation | null {
  const standardName = normalizeBoneName(boneName);
  const mapping = BONE_MAPPING[standardName];
  if (!mapping || !mapping.rigKey) {
    return null;
  }

  const rigValue = poseRig[mapping.rigKey];
  if (!rigValue) {
    return null;
  }

  const rotation =
    mapping.rigKey === "hips" && "rotation" in rigValue
      ? (rigValue as { rotation: JointRotation }).rotation
      : (rigValue as JointRotation);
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
  if (typeof scale === "number") {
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
