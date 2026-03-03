import type { VRMBoneName } from "../types";

/**
 * Maps Kalidokit pose result keys to VRM humanoid bone names.
 * Kalidokit.Pose.solve() returns an object with these keys.
 * We map them to @pixiv/three-vrm HumanoidBoneName values.
 */
export const KALIDOKIT_TO_VRM: Record<string, VRMBoneName> = {
  Hips: "hips",
  Spine: "spine",
  Chest: "chest",
  UpperChest: "upperChest",
  Neck: "neck",
  Head: "head",
  LeftUpperArm: "leftUpperArm",
  LeftLowerArm: "leftLowerArm",
  LeftHand: "leftHand",
  RightUpperArm: "rightUpperArm",
  RightLowerArm: "rightLowerArm",
  RightHand: "rightHand",
  LeftUpperLeg: "leftUpperLeg",
  LeftLowerLeg: "leftLowerLeg",
  LeftFoot: "leftFoot",
  RightUpperLeg: "rightUpperLeg",
  RightLowerLeg: "rightLowerLeg",
  RightFoot: "rightFoot",
};

/** All VRM bone names we drive (17 bones + hips for position) */
export const DRIVEN_BONES: VRMBoneName[] = [
  "hips",
  "spine",
  "chest",
  "upperChest",
  "neck",
  "head",
  "leftUpperArm",
  "leftLowerArm",
  "leftHand",
  "rightUpperArm",
  "rightLowerArm",
  "rightHand",
  "leftUpperLeg",
  "leftLowerLeg",
  "leftFoot",
  "rightUpperLeg",
  "rightLowerLeg",
  "rightFoot",
];

/**
 * Slerp interpolation factor for bone rotations.
 * 0.5 = balanced between current and target (smooth).
 * Higher = more responsive but jittery.
 */
export const BONE_SLERP_FACTOR = 0.5;
