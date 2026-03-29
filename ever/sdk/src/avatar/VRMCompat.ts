import type { VRM } from "@pixiv/three-vrm";
import * as THREE from "three";
import { inferNumberedHumanoidBoneAliases } from "../humanoid/numberedBoneAliases";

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
  const numberedSkeletons: THREE.Skeleton[] = [];

  scene.traverse((child) => {
    if (child instanceof THREE.SkinnedMesh) {
      numberedSkeletons.push(child.skeleton);
    }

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
  });

  // 이름 기반 매핑으로 충분하지 않으면 위치 기반 동적 추론 실행
  numberedSkeletons.forEach((skeleton) => {
    const inferredAliases = inferNumberedHumanoidBoneAliases(skeleton);
    inferredAliases.forEach((alias, bone) => {
      const vrmName = STANDARD_TO_VRM[alias];
      if (vrmName && !boneMap.has(vrmName)) {
        boneMap.set(vrmName, bone);
      }
    });
  });

  return {
    getNormalizedBoneNode: (boneName: string) => boneMap.get(boneName) ?? null,
    update: () => {},
    vrm: null,
  };
}
