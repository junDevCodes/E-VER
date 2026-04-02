import * as THREE from "three";

import type {
  JointRotation,
  PoseLandmarkLike,
  PoseRig,
} from "../types/pose";
import {
  computeBoneRotationFromLandmarks,
  type LandmarkCoordinateSpace,
} from "./landmarkPoseSolver";
import { LANDMARK } from "../types/pose";

const _quaternion = new THREE.Quaternion();
const _euler = new THREE.Euler();
const REQUIRED_TORSO_BONES = ["Hips", "Spine"] as const;

function createZeroRotation(): JointRotation {
  return { x: 0, y: 0, z: 0 };
}

function toJointRotationFromQuaternion(quaternion: THREE.Quaternion): JointRotation {
  _euler.setFromQuaternion(quaternion, "XYZ");
  return {
    x: _euler.x,
    y: _euler.y,
    z: _euler.z,
  };
}

function resolveJointRotation(
  boneName: string,
  landmarks: PoseLandmarkLike[],
  coordinateSpace: LandmarkCoordinateSpace,
): JointRotation {
  if (!computeBoneRotationFromLandmarks(boneName, landmarks, _quaternion, coordinateSpace)) {
    return createZeroRotation();
  }

  return toJointRotationFromQuaternion(_quaternion);
}

function resolveOptionalJointRotation(
  boneName: string,
  landmarks: PoseLandmarkLike[],
  coordinateSpace: LandmarkCoordinateSpace,
): JointRotation | undefined {
  if (!computeBoneRotationFromLandmarks(boneName, landmarks, _quaternion, coordinateSpace)) {
    return undefined;
  }

  return toJointRotationFromQuaternion(_quaternion);
}

function getHipCenter(landmarks: PoseLandmarkLike[]): { x: number; y: number; z: number } {
  const leftHip = landmarks[LANDMARK.LEFT_HIP];
  const rightHip = landmarks[LANDMARK.RIGHT_HIP];

  return {
    x: ((leftHip?.x ?? 0) + (rightHip?.x ?? 0)) * 0.5,
    y: ((leftHip?.y ?? 0) + (rightHip?.y ?? 0)) * 0.5,
    z: ((leftHip?.z ?? 0) + (rightHip?.z ?? 0)) * 0.5,
  };
}

function resolveRotationSource(
  landmarks: PoseLandmarkLike[],
  worldLandmarks?: PoseLandmarkLike[] | null,
): {
  rotationSource: PoseLandmarkLike[];
  coordinateSpace: LandmarkCoordinateSpace;
} | null {
  const hasWorldLandmarks = Boolean(worldLandmarks && worldLandmarks.length >= 33);

  if (hasWorldLandmarks && canSolvePoseTorso(worldLandmarks!, "world")) {
    return {
      rotationSource: worldLandmarks!,
      coordinateSpace: "world",
    };
  }

  if (canSolvePoseTorso(landmarks, "normalized")) {
    return {
      rotationSource: landmarks,
      coordinateSpace: "normalized",
    };
  }

  return null;
}

export function canSolvePoseTorso(
  landmarks: PoseLandmarkLike[],
  coordinateSpace: LandmarkCoordinateSpace = "normalized",
): boolean {
  if (landmarks.length < 33) {
    return false;
  }

  return REQUIRED_TORSO_BONES.every((boneName) =>
    computeBoneRotationFromLandmarks(boneName, landmarks, _quaternion, coordinateSpace),
  );
}

export function solvePose(
  landmarks: PoseLandmarkLike[],
  worldLandmarks?: PoseLandmarkLike[] | null,
): PoseRig | null {
  if (landmarks.length < 33) {
    return null;
  }

  const resolvedSource = resolveRotationSource(landmarks, worldLandmarks);

  if (!resolvedSource) {
    return null;
  }

  const { rotationSource, coordinateSpace } = resolvedSource;

  return {
    hips: {
      position: getHipCenter(landmarks),
      rotation: resolveJointRotation("Hips", rotationSource, coordinateSpace),
    },
    spine: resolveJointRotation("Spine", rotationSource, coordinateSpace),
    chest: resolveJointRotation("Chest", rotationSource, coordinateSpace),
    leftUpperArm: resolveJointRotation("LeftUpperArm", rotationSource, coordinateSpace),
    leftLowerArm: resolveJointRotation("LeftLowerArm", rotationSource, coordinateSpace),
    rightUpperArm: resolveJointRotation("RightUpperArm", rotationSource, coordinateSpace),
    rightLowerArm: resolveJointRotation("RightLowerArm", rotationSource, coordinateSpace),
    leftUpperLeg: resolveOptionalJointRotation("LeftUpperLeg", rotationSource, coordinateSpace),
    leftLowerLeg: resolveOptionalJointRotation("LeftLowerLeg", rotationSource, coordinateSpace),
    rightUpperLeg: resolveOptionalJointRotation("RightUpperLeg", rotationSource, coordinateSpace),
    rightLowerLeg: resolveOptionalJointRotation("RightLowerLeg", rotationSource, coordinateSpace),
  };
}
