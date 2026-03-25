import { useCallback } from "react";
import * as THREE from "three";

interface PoseLandmark {
  x: number;
  y: number;
  z: number;
}

/**
 * Custom hook to map MediaPipe 2D/3D landmarks to 3D bones (Quaternions).
 */
export const usePoseMapper = () => {
  const mapPoseToBones = useCallback((landmarks: PoseLandmark[], targetBones: Record<string, THREE.Bone>) => {
    if (!landmarks || landmarks.length === 0 || !targetBones) return;

    // Helper to calculate rotation between two points in 3D
    const getRotation = (p1: PoseLandmark, p2: PoseLandmark, axis = new THREE.Vector3(1, 0, 0)) => {
      const v = new THREE.Vector3(p2.x - p1.x, -(p2.y - p1.y), p2.z - p1.z).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(axis, v);
      return q;
    };

    // 13 Essential Bones Mapping (Simplified for MVP)
    // MediaPipe Landmarks: 11: L Shoulder, 12: R Shoulder, 13: L Elbow, 14: R Elbow, 23: L Hip, 24: R Hip
    
    // 1. Spine/Hips calculation
    const hipCenter = new THREE.Vector3(
      (landmarks[23].x + landmarks[24].x) / 2,
      -(landmarks[23].y + landmarks[24].y) / 2,
      (landmarks[23].z + landmarks[24].z) / 2
    );
    if (targetBones["Hips"]) {
       targetBones["Hips"].position.set(hipCenter.x, hipCenter.y + 1, hipCenter.z);
    }

    // 2. Shoulders and Arms
    if (targetBones["LeftUpperArm"]) {
      targetBones["LeftUpperArm"].quaternion.copy(getRotation(landmarks[11], landmarks[13]));
    }
    if (targetBones["RightUpperArm"]) {
      targetBones["RightUpperArm"].quaternion.copy(getRotation(landmarks[12], landmarks[14]));
    }
    
    // 3. Legs
    if (targetBones["LeftUpperLeg"]) {
      targetBones["LeftUpperLeg"].quaternion.copy(getRotation(landmarks[23], landmarks[25], new THREE.Vector3(0, -1, 0)));
    }
    if (targetBones["RightUpperLeg"]) {
      targetBones["RightUpperLeg"].quaternion.copy(getRotation(landmarks[24], landmarks[26], new THREE.Vector3(0, -1, 0)));
    }

    // ... Additional 13 bones logic here ...
  }, []);

  return { mapPoseToBones };
};
