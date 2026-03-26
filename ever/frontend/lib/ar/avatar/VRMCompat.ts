/**
 * VRM 호환 레이어.
 *
 * VRM 파일이면 three-vrm의 VRMHumanoid를 직접 사용하고,
 * 일반 GLB(SAM3Body 등)이면 본 이름 매핑으로 동일한 인터페이스를 제공한다.
 *
 * 사용법은 Wawa Sensei VTuber 패턴과 동일:
 *   const bone = compat.getNormalizedBoneNode('leftUpperArm');
 *   bone.quaternion.slerp(targetQuat, factor);
 */
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';

/**
 * SAM3Body 본 이름 → VRM humanoid 본 이름 매핑.
 * VRM humanoid 본 이름은 camelCase (Wawa Sensei 패턴).
 */
const SAM3BODY_TO_VRM: Record<string, string> = {
  root: 'hips',
  c_spine0: 'spine',
  c_spine1: 'spine',
  c_spine2: 'chest',
  c_spine3: 'upperChest',
  c_neck: 'neck',
  c_head: 'head',
  l_clavicle: 'leftShoulder',
  l_uparm: 'leftUpperArm',
  l_lowarm: 'leftLowerArm',
  l_wrist: 'leftHand',
  r_clavicle: 'rightShoulder',
  r_uparm: 'rightUpperArm',
  r_lowarm: 'rightLowerArm',
  r_wrist: 'rightHand',
  l_upleg: 'leftUpperLeg',
  l_lowleg: 'leftLowerLeg',
  l_foot: 'leftFoot',
  r_upleg: 'rightUpperLeg',
  r_lowleg: 'rightLowerLeg',
  r_foot: 'rightFoot',
};

/** VRM humanoid 본 이름 → SAM3Body 본 이름 (역방향) */
const VRM_TO_SAM3BODY: Record<string, string> = {};
for (const [sam, vrm] of Object.entries(SAM3BODY_TO_VRM)) {
  // 첫 매핑만 사용 (c_spine0과 c_spine1이 둘 다 spine이면 c_spine0 사용)
  if (!(vrm in VRM_TO_SAM3BODY)) {
    VRM_TO_SAM3BODY[vrm] = sam;
  }
}

/**
 * [임시] rigged_clothing_v3.glb 번호 본 → VRM humanoid 본 이름 매핑.
 * 위치 기반 분석으로 도출한 매핑 (bone_0=hips, bone_6=leftShoulder 등).
 */
const NUMBERED_BONE_TO_VRM: Record<string, string> = {
  bone_0: 'hips',
  bone_1: 'spine',
  bone_2: 'chest',
  bone_3: 'upperChest',
  bone_4: 'neck',
  bone_5: 'head',
  bone_6: 'leftShoulder',
  bone_7: 'leftUpperArm',
  bone_8: 'leftLowerArm',
  bone_9: 'leftHand',
  bone_25: 'rightShoulder',
  bone_26: 'rightUpperArm',
  bone_27: 'rightLowerArm',
  bone_28: 'rightHand',
  bone_44: 'leftUpperLeg',
  bone_45: 'leftLowerLeg',
  bone_46: 'leftFoot',
  bone_48: 'rightUpperLeg',
  bone_49: 'rightLowerLeg',
  bone_50: 'rightFoot',
};

/** 표준 20-본(add_skeleton.py) → VRM humanoid �� 이름 매핑 */
const STANDARD_TO_VRM: Record<string, string> = {
  Root: 'hips',
  Hips: 'hips',
  Spine: 'spine',
  Chest: 'chest',
  Neck: 'neck',
  Head: 'head',
  LeftShoulder: 'leftShoulder',
  LeftUpperArm: 'leftUpperArm',
  LeftLowerArm: 'leftLowerArm',
  LeftHand: 'leftHand',
  RightShoulder: 'rightShoulder',
  RightUpperArm: 'rightUpperArm',
  RightLowerArm: 'rightLowerArm',
  RightHand: 'rightHand',
  LeftUpperLeg: 'leftUpperLeg',
  LeftLowerLeg: 'leftLowerLeg',
  LeftFoot: 'leftFoot',
  RightUpperLeg: 'rightUpperLeg',
  RightLowerLeg: 'rightLowerLeg',
  RightFoot: 'rightFoot',
};

export interface VRMCompatHumanoid {
  /** VRM humanoid 본 이름으로 본 노드를 반환한다. */
  getNormalizedBoneNode(boneName: string): THREE.Object3D | null;
  /** VRM update (SpringBone 등). VRM이면 호출, 아니면 무시. */
  update(delta: number): void;
  /** VRM 객체 (있으면) */
  vrm: VRM | null;
}

/**
 * GLB 씬에서 VRM 호환 humanoid를 생성한다.
 * - VRM 파일: userData.vrm.humanoid 사용
 * - 일반 GLB: 본 이름 매핑으로 호환 레이어 구성
 */
export function createVRMCompat(
  scene: THREE.Object3D,
  vrm: VRM | null | undefined,
): VRMCompatHumanoid {
  // VRM 파일이면 네이티브 사용
  if (vrm?.humanoid) {
    console.info('[VRMCompat] VRM humanoid 감지 — 네이티브 모드');
    return {
      getNormalizedBoneNode: (boneName: string) => {
        // VRMHumanBoneName enum 대신 문자열로 접근
        const boneNode = (vrm.humanoid as unknown as { getNormalizedBoneNode(name: string): THREE.Object3D | null })
          .getNormalizedBoneNode(boneName);
        return boneNode ?? null;
      },
      update: (delta: number) => vrm.update(delta),
      vrm,
    };
  }

  // 일반 GLB — 본 이름으로 매핑
  const boneMap = new Map<string, THREE.Object3D>();

  scene.traverse((child) => {
    if (!(child instanceof THREE.Bone)) {
      return;
    }

    const name = child.name;

    // SAM3Body 매핑
    const vrmName = SAM3BODY_TO_VRM[name];
    if (vrmName && !boneMap.has(vrmName)) {
      boneMap.set(vrmName, child);
    }

    // 표준 20-본 매핑
    const stdVrmName = STANDARD_TO_VRM[name];
    if (stdVrmName && !boneMap.has(stdVrmName)) {
      boneMap.set(stdVrmName, child);
    }

    // 번호 본 매핑 (rigged_clothing_v3 등)
    const numVrmName = NUMBERED_BONE_TO_VRM[name];
    if (numVrmName && !boneMap.has(numVrmName)) {
      boneMap.set(numVrmName, child);
    }
  });

  console.info(
    '[VRMCompat] GLB 호환 모드 — 매핑된 본:',
    [...boneMap.keys()].sort(),
  );

  return {
    getNormalizedBoneNode: (boneName: string) => boneMap.get(boneName) ?? null,
    update: () => {},
    vrm: null,
  };
}
