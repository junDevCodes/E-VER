import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

import {
  computeBoneRotationFromLandmarks,
  type LandmarkCoordinateSpace,
} from '@/lib/ar/pose/landmarkPoseSolver';
import { LANDMARK } from '@/types/pose';
import type { JointRotation, PoseRig } from '@/types/pose';

const _quaternion = new THREE.Quaternion();
const _euler = new THREE.Euler();

function createZeroRotation(): JointRotation {
  return { x: 0, y: 0, z: 0 };
}

function toJointRotationFromQuaternion(quaternion: THREE.Quaternion): JointRotation {
  _euler.setFromQuaternion(quaternion, 'XYZ');

  return {
    x: _euler.x,
    y: _euler.y,
    z: _euler.z,
  };
}

function resolveJointRotation(
  boneName: string,
  landmarks: NormalizedLandmark[],
  coordinateSpace: LandmarkCoordinateSpace,
): JointRotation {
  if (!computeBoneRotationFromLandmarks(boneName, landmarks, _quaternion, coordinateSpace)) {
    return createZeroRotation();
  }

  return toJointRotationFromQuaternion(_quaternion);
}

function resolveOptionalJointRotation(
  boneName: string,
  landmarks: NormalizedLandmark[],
  coordinateSpace: LandmarkCoordinateSpace,
): JointRotation | undefined {
  if (!computeBoneRotationFromLandmarks(boneName, landmarks, _quaternion, coordinateSpace)) {
    return undefined;
  }

  return toJointRotationFromQuaternion(_quaternion);
}

function getHipCenter(landmarks: NormalizedLandmark[]): { x: number; y: number; z: number } {
  const leftHip = landmarks[LANDMARK.LEFT_HIP];
  const rightHip = landmarks[LANDMARK.RIGHT_HIP];

  return {
    x: ((leftHip?.x ?? 0) + (rightHip?.x ?? 0)) * 0.5,
    y: ((leftHip?.y ?? 0) + (rightHip?.y ?? 0)) * 0.5,
    z: (((leftHip?.z ?? 0) + (rightHip?.z ?? 0)) * 0.5),
  };
}

/** direct landmark solver로 PoseRig 호환 구조를 생성한다. */
export function solvePose(
  landmarks: NormalizedLandmark[],
  worldLandmarks?: NormalizedLandmark[] | null,
): PoseRig | null {
  if (landmarks.length < 33) {
    return null;
  }

  const rotationSource =
    worldLandmarks && worldLandmarks.length >= 33 ? worldLandmarks : landmarks;
  const coordinateSpace: LandmarkCoordinateSpace =
    worldLandmarks && worldLandmarks.length >= 33 ? 'world' : 'normalized';

  return {
    hips: {
      position: getHipCenter(landmarks),
      rotation: resolveJointRotation('Hips', rotationSource, coordinateSpace),
    },
    spine: resolveJointRotation('Spine', rotationSource, coordinateSpace),
    chest: resolveJointRotation('Chest', rotationSource, coordinateSpace),
    leftUpperArm: resolveJointRotation('LeftUpperArm', rotationSource, coordinateSpace),
    leftLowerArm: resolveJointRotation('LeftLowerArm', rotationSource, coordinateSpace),
    rightUpperArm: resolveJointRotation('RightUpperArm', rotationSource, coordinateSpace),
    rightLowerArm: resolveJointRotation('RightLowerArm', rotationSource, coordinateSpace),
    leftUpperLeg: resolveOptionalJointRotation('LeftUpperLeg', rotationSource, coordinateSpace),
    leftLowerLeg: resolveOptionalJointRotation('LeftLowerLeg', rotationSource, coordinateSpace),
    rightUpperLeg: resolveOptionalJointRotation('RightUpperLeg', rotationSource, coordinateSpace),
    rightLowerLeg: resolveOptionalJointRotation('RightLowerLeg', rotationSource, coordinateSpace),
  };
}
