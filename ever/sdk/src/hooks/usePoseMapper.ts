import { useCallback } from "react";
import * as THREE from "three";
import { computeBoneRotationFromLandmarks } from "../pose/landmarkPoseSolver";
import { LANDMARK, type PoseLandmarkLike } from "../types/pose";

/**
 * Custom hook to map MediaPipe 2D/3D landmarks to 3D bones (Quaternions).
 */
export const usePoseMapper = () => {
  const mapPoseToBones = useCallback((landmarks: PoseLandmarkLike[], targetBones: Record<string, THREE.Bone>) => {
    if (!landmarks || landmarks.length === 0 || !targetBones) return;
    const mappedBoneNames = [
      "Hips",
      "Spine",
      "Chest",
      "LeftUpperArm",
      "LeftLowerArm",
      "RightUpperArm",
      "RightLowerArm",
      "LeftUpperLeg",
      "LeftLowerLeg",
      "RightUpperLeg",
      "RightLowerLeg",
    ] as const;

    for (const boneName of mappedBoneNames) {
      const bone = targetBones[boneName];
      if (!bone) {
        continue;
      }

      if (computeBoneRotationFromLandmarks(boneName, landmarks, bone.quaternion)) {
        bone.quaternion.normalize();
      }
    }

    const leftHip = landmarks[LANDMARK.LEFT_HIP];
    const rightHip = landmarks[LANDMARK.RIGHT_HIP];
    const hipsBone = targetBones["Hips"];
    if (hipsBone && leftHip && rightHip) {
      hipsBone.position.set(
        (leftHip.x + rightHip.x) * 0.5,
        -((leftHip.y + rightHip.y) * 0.5) + 1,
        ((leftHip.z ?? 0) + (rightHip.z ?? 0)) * 0.5,
      );
    }
  }, []);

  return { mapPoseToBones };
};
