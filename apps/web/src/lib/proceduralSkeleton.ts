import * as THREE from "three";
import type { VRMBoneName } from "../types";

/** Bone definition: name, parent, local offset from parent in T-pose */
interface BoneDef {
  name: VRMBoneName;
  parent: VRMBoneName | null;
  offset: [number, number, number];
}

/**
 * Humanoid T-pose skeleton definition.
 * Offsets are in local space relative to parent (meters).
 * Rest rotations are identity — Kalidokit expects this.
 */
const BONE_DEFS: BoneDef[] = [
  { name: "hips", parent: null, offset: [0, 0, 0] },
  { name: "spine", parent: "hips", offset: [0, 0.12, 0] },
  { name: "chest", parent: "spine", offset: [0, 0.12, 0] },
  { name: "upperChest", parent: "chest", offset: [0, 0.10, 0] },
  { name: "neck", parent: "upperChest", offset: [0, 0.08, 0] },
  { name: "head", parent: "neck", offset: [0, 0.12, 0] },
  { name: "leftUpperArm", parent: "upperChest", offset: [-0.18, 0, 0] },
  { name: "leftLowerArm", parent: "leftUpperArm", offset: [-0.25, 0, 0] },
  { name: "leftHand", parent: "leftLowerArm", offset: [-0.22, 0, 0] },
  { name: "rightUpperArm", parent: "upperChest", offset: [0.18, 0, 0] },
  { name: "rightLowerArm", parent: "rightUpperArm", offset: [0.25, 0, 0] },
  { name: "rightHand", parent: "rightLowerArm", offset: [0.22, 0, 0] },
  { name: "leftUpperLeg", parent: "hips", offset: [-0.10, -0.05, 0] },
  { name: "leftLowerLeg", parent: "leftUpperLeg", offset: [0, -0.42, 0] },
  { name: "leftFoot", parent: "leftLowerLeg", offset: [0, -0.40, 0] },
  { name: "rightUpperLeg", parent: "hips", offset: [0.10, -0.05, 0] },
  { name: "rightLowerLeg", parent: "rightUpperLeg", offset: [0, -0.42, 0] },
  { name: "rightFoot", parent: "rightLowerLeg", offset: [0, -0.40, 0] },
];

/** Pairs of bone names for stick figure line segments */
export const BONE_CONNECTIONS: [VRMBoneName, VRMBoneName][] = [
  ["hips", "spine"],
  ["spine", "chest"],
  ["chest", "upperChest"],
  ["upperChest", "neck"],
  ["neck", "head"],
  ["upperChest", "leftUpperArm"],
  ["leftUpperArm", "leftLowerArm"],
  ["leftLowerArm", "leftHand"],
  ["upperChest", "rightUpperArm"],
  ["rightUpperArm", "rightLowerArm"],
  ["rightLowerArm", "rightHand"],
  ["hips", "leftUpperLeg"],
  ["leftUpperLeg", "leftLowerLeg"],
  ["leftLowerLeg", "leftFoot"],
  ["hips", "rightUpperLeg"],
  ["rightUpperLeg", "rightLowerLeg"],
  ["rightLowerLeg", "rightFoot"],
];

export interface HumanoidSkeleton {
  root: THREE.Bone;
  bones: Map<VRMBoneName, THREE.Bone>;
  skeleton: THREE.Skeleton;
}

/**
 * Create a humanoid skeleton entirely in code.
 * No VRM file needed — bones have identity rest rotations
 * so Kalidokit euler angles apply directly.
 */
export function createHumanoidSkeleton(): HumanoidSkeleton {
  const bones = new Map<VRMBoneName, THREE.Bone>();

  // Create all bones
  for (const def of BONE_DEFS) {
    const bone = new THREE.Bone();
    bone.name = def.name;
    bone.position.set(...def.offset);
    bones.set(def.name, bone);
  }

  // Set up hierarchy
  for (const def of BONE_DEFS) {
    if (def.parent) {
      const parent = bones.get(def.parent);
      const child = bones.get(def.name);
      if (parent && child) {
        parent.add(child);
      }
    }
  }

  const root = bones.get("hips")!;
  const boneArray = Array.from(bones.values());
  const skeleton = new THREE.Skeleton(boneArray);

  return { root, bones, skeleton };
}
