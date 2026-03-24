import * as THREE from 'three';
import {
  captureBoneBinding,
  type GarmentBoneBindingMap,
} from '@/lib/ar/garment/garmentInstance';

interface HumanoidBoneSource {
  getNormalizedBoneNode(name: string): THREE.Object3D | null;
}

const STANDARD_BONE_CANDIDATES: Record<string, readonly string[]> = {
  Hips: ['hips'],
  Spine: ['spine'],
  Chest: ['chest', 'upperChest'],
  Neck: ['neck'],
  Head: ['head'],
  LeftShoulder: ['leftShoulder'],
  LeftUpperArm: ['leftUpperArm'],
  LeftLowerArm: ['leftLowerArm'],
  LeftHand: ['leftHand'],
  RightShoulder: ['rightShoulder'],
  RightUpperArm: ['rightUpperArm'],
  RightLowerArm: ['rightLowerArm'],
  RightHand: ['rightHand'],
  LeftUpperLeg: ['leftUpperLeg'],
  LeftLowerLeg: ['leftLowerLeg'],
  LeftFoot: ['leftFoot'],
  RightUpperLeg: ['rightUpperLeg'],
  RightLowerLeg: ['rightLowerLeg'],
  RightFoot: ['rightFoot'],
};

/** VRM 호환 humanoid에서 표준 본 바인딩 맵을 구성한다. */
export function createHumanoidBoneBindings(
  humanoid: HumanoidBoneSource,
): GarmentBoneBindingMap {
  const bones: GarmentBoneBindingMap = new Map();

  Object.entries(STANDARD_BONE_CANDIDATES).forEach(([standardName, candidates]) => {
    for (let index = 0; index < candidates.length; index += 1) {
      const boneNode = humanoid.getNormalizedBoneNode(candidates[index]);

      if (!boneNode) {
        continue;
      }

      bones.set(standardName, [captureBoneBinding(boneNode as THREE.Bone)]);
      break;
    }
  });

  return bones;
}
