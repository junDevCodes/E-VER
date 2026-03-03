import { useCallback, useRef } from "react";
import * as THREE from "three";
import { VRMHumanBoneName } from "@pixiv/three-vrm";
import type { VRM } from "@pixiv/three-vrm";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import * as Kalidokit from "kalidokit";
import { KALIDOKIT_TO_VRM, BONE_SLERP_FACTOR } from "../lib/boneMap";
import { useARStore } from "../stores/arStore";

/** VRM bone name string → VRMHumanBoneName enum mapping */
const VRM_BONE_ENUM: Record<string, VRMHumanBoneName> = {
  hips: VRMHumanBoneName.Hips,
  spine: VRMHumanBoneName.Spine,
  chest: VRMHumanBoneName.Chest,
  upperChest: VRMHumanBoneName.UpperChest,
  neck: VRMHumanBoneName.Neck,
  head: VRMHumanBoneName.Head,
  leftUpperArm: VRMHumanBoneName.LeftUpperArm,
  leftLowerArm: VRMHumanBoneName.LeftLowerArm,
  leftHand: VRMHumanBoneName.LeftHand,
  rightUpperArm: VRMHumanBoneName.RightUpperArm,
  rightLowerArm: VRMHumanBoneName.RightLowerArm,
  rightHand: VRMHumanBoneName.RightHand,
  leftUpperLeg: VRMHumanBoneName.LeftUpperLeg,
  leftLowerLeg: VRMHumanBoneName.LeftLowerLeg,
  leftFoot: VRMHumanBoneName.LeftFoot,
  rightUpperLeg: VRMHumanBoneName.RightUpperLeg,
  rightLowerLeg: VRMHumanBoneName.RightLowerLeg,
  rightFoot: VRMHumanBoneName.RightFoot,
};

interface BoneMappingReturn {
  updateBones: (
    vrm: VRM,
    landmarks: NormalizedLandmark[],
    worldLandmarks: NormalizedLandmark[],
  ) => void;
}

/**
 * Hook that maps Kalidokit pose solution to VRM humanoid bones.
 * Uses slerp interpolation for smooth bone rotations.
 */
export function useBoneMapping(): BoneMappingReturn {
  const setBoneMs = useARStore((s) => s.setBoneMs);
  const targetQuat = useRef(new THREE.Quaternion());

  const updateBones = useCallback(
    (
      vrm: VRM,
      landmarks: NormalizedLandmark[],
      worldLandmarks: NormalizedLandmark[],
    ) => {
      const start = performance.now();

      // Solve pose using Kalidokit
      const poseRig = Kalidokit.Pose.solve(worldLandmarks, landmarks, {
        runtime: "mediapipe",
        enableLegs: true,
      });

      if (!poseRig) return;

      // Apply rotations to each bone
      for (const [kalidoName, vrmBoneName] of Object.entries(
        KALIDOKIT_TO_VRM,
      )) {
        const boneEnum = VRM_BONE_ENUM[vrmBoneName];
        if (!boneEnum) continue;

        const boneNode = vrm.humanoid.getNormalizedBoneNode(boneEnum);
        if (!boneNode) continue;

        // Get Kalidokit rotation for this bone
        const rigData = poseRig[kalidoName as keyof typeof poseRig] as
          | { rotation?: { x: number; y: number; z: number } }
          | undefined;

        if (!rigData?.rotation) continue;

        const { x, y, z } = rigData.rotation;

        // Convert Euler rotation to Quaternion
        targetQuat.current.setFromEuler(new THREE.Euler(x, y, z));

        // Slerp from current rotation to target
        boneNode.quaternion.slerp(targetQuat.current, BONE_SLERP_FACTOR);
      }

      // Apply hips position
      if (poseRig.Hips) {
        const hipsNode = vrm.humanoid.getNormalizedBoneNode(
          VRMHumanBoneName.Hips,
        );
        if (hipsNode && poseRig.Hips.position) {
          const { x, y, z } = poseRig.Hips.position;
          hipsNode.position.lerp(
            new THREE.Vector3(x, y + 1, -z),
            BONE_SLERP_FACTOR,
          );
        }
      }

      // Update VRM
      vrm.update(0);

      setBoneMs(Math.round(performance.now() - start));
    },
    [setBoneMs],
  );

  return { updateBones };
}
