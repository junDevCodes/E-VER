import * as THREE from "three";

import { LANDMARK, type PoseLandmarkLike } from "../types/pose";

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _selectorA = new THREE.Vector3();
const _selectorB = new THREE.Vector3();

export type LandmarkCoordinateSpace = "normalized" | "world";

interface BoneLandmarkDef {
  from: number | readonly [number, number];
  to: number | readonly [number, number];
  restDir: THREE.Vector3;
  influence?: number;
}

export type LandmarkSelector = number | readonly [number, number];

const DOWN = new THREE.Vector3(0, -1, 0);
const LEFT = new THREE.Vector3(1, 0, 0);
const RIGHT = new THREE.Vector3(-1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const SHOULDER_CENTER = [
  LANDMARK.LEFT_SHOULDER,
  LANDMARK.RIGHT_SHOULDER,
] as const;
const HIP_CENTER = [LANDMARK.LEFT_HIP, LANDMARK.RIGHT_HIP] as const;
const HEAD_CENTER = [LANDMARK.LEFT_EAR, LANDMARK.RIGHT_EAR] as const;
const LEFT_HAND_CENTER = [LANDMARK.LEFT_INDEX, LANDMARK.LEFT_PINKY] as const;
const RIGHT_HAND_CENTER = [LANDMARK.RIGHT_INDEX, LANDMARK.RIGHT_PINKY] as const;

const BONE_LANDMARK_MAP: Record<string, BoneLandmarkDef> = {
  Hips: { from: HIP_CENTER, to: SHOULDER_CENTER, restDir: UP, influence: 0.35 },
  Spine: { from: HIP_CENTER, to: SHOULDER_CENTER, restDir: UP, influence: 0.55 },
  Chest: { from: SHOULDER_CENTER, to: HEAD_CENTER, restDir: UP, influence: 0.7 },
  LeftShoulder: { from: SHOULDER_CENTER, to: LANDMARK.LEFT_SHOULDER, restDir: LEFT, influence: 0.45 },
  LeftUpperArm: { from: LANDMARK.LEFT_SHOULDER, to: LANDMARK.LEFT_ELBOW, restDir: LEFT },
  LeftLowerArm: { from: LANDMARK.LEFT_ELBOW, to: LANDMARK.LEFT_WRIST, restDir: LEFT },
  LeftHand: { from: LANDMARK.LEFT_WRIST, to: LEFT_HAND_CENTER, restDir: LEFT, influence: 0.65 },
  RightShoulder: { from: SHOULDER_CENTER, to: LANDMARK.RIGHT_SHOULDER, restDir: RIGHT, influence: 0.45 },
  RightUpperArm: { from: LANDMARK.RIGHT_SHOULDER, to: LANDMARK.RIGHT_ELBOW, restDir: RIGHT },
  RightLowerArm: { from: LANDMARK.RIGHT_ELBOW, to: LANDMARK.RIGHT_WRIST, restDir: RIGHT },
  RightHand: { from: LANDMARK.RIGHT_WRIST, to: RIGHT_HAND_CENTER, restDir: RIGHT, influence: 0.65 },
  LeftUpperLeg: { from: LANDMARK.LEFT_HIP, to: LANDMARK.LEFT_KNEE, restDir: DOWN },
  LeftLowerLeg: { from: LANDMARK.LEFT_KNEE, to: LANDMARK.LEFT_ANKLE, restDir: DOWN },
  LeftFoot: { from: LANDMARK.LEFT_ANKLE, to: LANDMARK.LEFT_FOOT_INDEX, restDir: new THREE.Vector3(0, 0, 1) },
  RightUpperLeg: { from: LANDMARK.RIGHT_HIP, to: LANDMARK.RIGHT_KNEE, restDir: DOWN },
  RightLowerLeg: { from: LANDMARK.RIGHT_KNEE, to: LANDMARK.RIGHT_ANKLE, restDir: DOWN },
  RightFoot: { from: LANDMARK.RIGHT_ANKLE, to: LANDMARK.RIGHT_FOOT_INDEX, restDir: new THREE.Vector3(0, 0, 1) },
};

function landmarkToVec3(
  landmark: PoseLandmarkLike,
  target: THREE.Vector3,
  coordinateSpace: LandmarkCoordinateSpace,
): THREE.Vector3 {
  if (coordinateSpace === "world") {
    target.set(-landmark.x, -landmark.y, -(landmark.z ?? 0));
    return target;
  }

  target.set(
    -(landmark.x - 0.5),
    -(landmark.y - 0.5),
    -(landmark.z ?? 0) * 0.5,
  );
  return target;
}

function resolveSelectorLandmark(
  selector: LandmarkSelector,
  landmarks: PoseLandmarkLike[],
  target: THREE.Vector3,
  coordinateSpace: LandmarkCoordinateSpace,
): boolean {
  if (typeof selector === "number") {
    const landmark = landmarks[selector];
    if (!landmark || (landmark.visibility ?? 0) < 0.4) {
      return false;
    }

    landmarkToVec3(landmark, target, coordinateSpace);
    return true;
  }

  const first = landmarks[selector[0]];
  const second = landmarks[selector[1]];
  if (
    !first ||
    !second ||
    (first.visibility ?? 0) < 0.4 ||
    (second.visibility ?? 0) < 0.4
  ) {
    return false;
  }

  landmarkToVec3(first, _selectorA, coordinateSpace);
  landmarkToVec3(second, _selectorB, coordinateSpace);
  target.copy(_selectorA).add(_selectorB).multiplyScalar(0.5);
  return true;
}

export function computeLandmarkSegmentDirection(
  from: LandmarkSelector,
  to: LandmarkSelector,
  landmarks: PoseLandmarkLike[],
  target: THREE.Vector3,
  coordinateSpace: LandmarkCoordinateSpace = "normalized",
): boolean {
  if (
    !resolveSelectorLandmark(from, landmarks, _v1, coordinateSpace) ||
    !resolveSelectorLandmark(to, landmarks, _v2, coordinateSpace)
  ) {
    return false;
  }

  target.subVectors(_v2, _v1);
  const length = target.length();
  if (length < 0.001) {
    return false;
  }

  target.divideScalar(length);
  return true;
}

export function computeBoneDirectionFromLandmarks(
  boneName: string,
  landmarks: PoseLandmarkLike[],
  target: THREE.Vector3,
  coordinateSpace: LandmarkCoordinateSpace = "normalized",
): boolean {
  const def = BONE_LANDMARK_MAP[boneName];
  if (!def) {
    return false;
  }

  return computeLandmarkSegmentDirection(
    def.from,
    def.to,
    landmarks,
    target,
    coordinateSpace,
  );
}

export function getBoneLandmarkInfluence(
  boneName: string,
): number | undefined {
  return BONE_LANDMARK_MAP[boneName]?.influence;
}

export function computeBoneRotationFromLandmarks(
  boneName: string,
  landmarks: PoseLandmarkLike[],
  target: THREE.Quaternion,
  coordinateSpace: LandmarkCoordinateSpace = "normalized",
): boolean {
  const def = BONE_LANDMARK_MAP[boneName];
  if (!def) {
    return false;
  }

  if (
    !computeBoneDirectionFromLandmarks(
      boneName,
      landmarks,
      _dir,
      coordinateSpace,
    )
  ) {
    return false;
  }

  target.setFromUnitVectors(def.restDir, _dir);

  if (def.influence !== undefined) {
    target.slerp(_quat.identity(), 1 - def.influence);
  }

  return true;
}

export function hasLandmarkMapping(boneName: string): boolean {
  return boneName in BONE_LANDMARK_MAP;
}
