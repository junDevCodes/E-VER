import type { VRM } from "@pixiv/three-vrm";
import * as THREE from "three";

const SAM3BODY_TO_VRM: Record<string, string> = {
  root: "hips",
  c_spine0: "spine",
  c_spine1: "spine",
  c_spine2: "chest",
  c_spine3: "upperChest",
  c_neck: "neck",
  c_head: "head",
  l_clavicle: "leftShoulder",
  l_uparm: "leftUpperArm",
  l_lowarm: "leftLowerArm",
  l_wrist: "leftHand",
  r_clavicle: "rightShoulder",
  r_uparm: "rightUpperArm",
  r_lowarm: "rightLowerArm",
  r_wrist: "rightHand",
  l_upleg: "leftUpperLeg",
  l_lowleg: "leftLowerLeg",
  l_foot: "leftFoot",
  r_upleg: "rightUpperLeg",
  r_lowleg: "rightLowerLeg",
  r_foot: "rightFoot",
};

const NUMBERED_BONE_TO_VRM: Record<string, string> = {
  bone_0: "hips",
  bone_1: "spine",
  bone_2: "chest",
  bone_3: "upperChest",
  bone_4: "neck",
  bone_5: "head",
  bone_6: "leftShoulder",
  bone_7: "leftUpperArm",
  bone_8: "leftLowerArm",
  bone_9: "leftHand",
  bone_25: "rightShoulder",
  bone_26: "rightUpperArm",
  bone_27: "rightLowerArm",
  bone_28: "rightHand",
  bone_44: "leftUpperLeg",
  bone_45: "leftLowerLeg",
  bone_46: "leftFoot",
  bone_48: "rightUpperLeg",
  bone_49: "rightLowerLeg",
  bone_50: "rightFoot",
};

const STANDARD_TO_VRM: Record<string, string> = {
  Root: "hips",
  Hips: "hips",
  Spine: "spine",
  Chest: "chest",
  Neck: "neck",
  Head: "head",
  LeftShoulder: "leftShoulder",
  LeftUpperArm: "leftUpperArm",
  LeftLowerArm: "leftLowerArm",
  LeftHand: "leftHand",
  RightShoulder: "rightShoulder",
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

export interface VRMCompatHumanoid {
  getNormalizedBoneNode(boneName: string): THREE.Object3D | null;
  update(delta: number): void;
  vrm: VRM | null;
}

export function createVRMCompat(
  scene: THREE.Object3D,
  vrm: VRM | null | undefined,
): VRMCompatHumanoid {
  if (vrm?.humanoid) {
    return {
      getNormalizedBoneNode: (boneName: string) => {
        const boneNode = (
          vrm.humanoid as unknown as {
            getNormalizedBoneNode(name: string): THREE.Object3D | null;
          }
        ).getNormalizedBoneNode(boneName);
        return boneNode ?? null;
      },
      update: (delta: number) => vrm.update(delta),
      vrm,
    };
  }

  const boneMap = new Map<string, THREE.Object3D>();

  scene.traverse((child) => {
    if (!(child instanceof THREE.Bone)) {
      return;
    }

    const name = child.name;
    const vrmName = SAM3BODY_TO_VRM[name];
    if (vrmName && !boneMap.has(vrmName)) {
      boneMap.set(vrmName, child);
    }

    const stdVrmName = STANDARD_TO_VRM[name];
    if (stdVrmName && !boneMap.has(stdVrmName)) {
      boneMap.set(stdVrmName, child);
    }

    const numVrmName = NUMBERED_BONE_TO_VRM[name];
    if (numVrmName && !boneMap.has(numVrmName)) {
      boneMap.set(numVrmName, child);
    }
  });

  return {
    getNormalizedBoneNode: (boneName: string) => boneMap.get(boneName) ?? null,
    update: () => {},
    vrm: null,
  };
}
