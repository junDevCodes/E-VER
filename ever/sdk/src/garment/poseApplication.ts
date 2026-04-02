import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";

import {
  computeBoneDirectionFromLandmarks,
  computeLandmarkSegmentDirection,
  computeBoneRotationFromLandmarks,
  getBoneLandmarkInfluence,
  hasLandmarkMapping,
  type LandmarkCoordinateSpace,
} from "../pose/landmarkPoseSolver";
import { normalizeBoneName } from "../pose/boneMapping";
import {
  resetBoneRotations,
  type GarmentBoneBinding,
  type GarmentBoneBindingMap,
} from "./garmentFitProfile";

const SLERP_BASE_SPEED = 14;
const SLERP_MAX_SPEED = 30;
const FAST_MOTION_ANGLE_START = THREE.MathUtils.degToRad(4);
const FAST_MOTION_ANGLE_RANGE = THREE.MathUtils.degToRad(20);

const _targetQuat = new THREE.Quaternion();
const _landmarkQuat = new THREE.Quaternion();
const _identityQuat = new THREE.Quaternion();
const _landmarkDir = new THREE.Vector3();
const _restDirParent = new THREE.Vector3();
const _desiredDirParent = new THREE.Vector3();
const _restSideParent = new THREE.Vector3();
const _desiredSideParent = new THREE.Vector3();
const _alignedRestSideParent = new THREE.Vector3();
const _projectedRestSideParent = new THREE.Vector3();
const _projectedDesiredSideParent = new THREE.Vector3();
const _twistAxis = new THREE.Vector3();
const _restParentWorldQuat = new THREE.Quaternion();
const _currentParentWorldQuat = new THREE.Quaternion();
const _inverseParentWorldQuat = new THREE.Quaternion();
const _twistQuat = new THREE.Quaternion();

const REST_DIRECTION_REFERENCE_BONES: Record<string, readonly string[]> = {
  Hips: ["Spine", "Chest", "Neck"],
  Spine: ["Chest", "Neck"],
  Chest: ["Neck", "Head"],
  Neck: ["Head"],
  LeftShoulder: ["LeftUpperArm"],
  LeftUpperArm: ["LeftLowerArm"],
  LeftLowerArm: ["LeftHand"],
  RightShoulder: ["RightUpperArm"],
  RightUpperArm: ["RightLowerArm"],
  RightLowerArm: ["RightHand"],
  LeftUpperLeg: ["LeftLowerLeg"],
  LeftLowerLeg: ["LeftFoot"],
  RightUpperLeg: ["RightLowerLeg"],
  RightLowerLeg: ["RightFoot"],
};

const TORSO_TWIST_REFERENCE_BONE_PAIRS: Record<
  string,
  readonly (readonly [string, string])[]
> = {
  Hips: [
    ["LeftUpperLeg", "RightUpperLeg"],
    ["LeftShoulder", "RightShoulder"],
    ["LeftUpperArm", "RightUpperArm"],
  ],
  Spine: [
    ["LeftShoulder", "RightShoulder"],
    ["LeftUpperArm", "RightUpperArm"],
    ["LeftUpperLeg", "RightUpperLeg"],
  ],
  Chest: [
    ["LeftShoulder", "RightShoulder"],
    ["LeftUpperArm", "RightUpperArm"],
    ["LeftUpperLeg", "RightUpperLeg"],
  ],
};

import { LANDMARK } from "../types/pose";

const TORSO_TWIST_LANDMARK_PAIRS: Record<string, readonly [number, number]> = {
  Hips: [LANDMARK.RIGHT_HIP, LANDMARK.LEFT_HIP],
  Spine: [LANDMARK.RIGHT_SHOULDER, LANDMARK.LEFT_SHOULDER],
  Chest: [LANDMARK.RIGHT_SHOULDER, LANDMARK.LEFT_SHOULDER],
};

function resolveMirroredSourceBoneName(boneName: string): string {
  if (boneName.startsWith("Left")) {
    return `Right${boneName.slice(4)}`;
  }
  if (boneName.startsWith("Right")) {
    return `Left${boneName.slice(5)}`;
  }
  return boneName;
}


export function resolveAdaptiveSlerpFactor(
  delta: number,
  angularDelta: number,
): number {
  const motionWeight = THREE.MathUtils.clamp(
    (angularDelta - FAST_MOTION_ANGLE_START) / FAST_MOTION_ANGLE_RANGE,
    0,
    1,
  );
  const speed = THREE.MathUtils.lerp(
    SLERP_BASE_SPEED,
    SLERP_MAX_SPEED,
    motionWeight,
  );

  return Math.min(1, delta * speed);
}

export interface PoseApplicationRefs {
  clockRef: MutableRefObject<THREE.Timer>;
  prevRotationsRef: MutableRefObject<Map<string, THREE.Quaternion>>;
}

interface ApplyLandmarkPoseOptions {
  coordinateSpace?: LandmarkCoordinateSpace;
  excludeBones?: Set<string>;
}

function resolveRestDirectionParent(
  standardName: string,
  binding: GarmentBoneBinding,
  bones: GarmentBoneBindingMap,
  target: THREE.Vector3,
): boolean {
  const referenceBoneNames = REST_DIRECTION_REFERENCE_BONES[standardName];
  if (!referenceBoneNames) {
    return false;
  }

  for (let index = 0; index < referenceBoneNames.length; index += 1) {
    const referenceBinding = bones.get(referenceBoneNames[index])?.[0];
    if (
      !referenceBinding ||
      referenceBinding.bone === binding.bone ||
      !binding.restWorldPosition ||
      !binding.restParentWorldQuaternion ||
      !referenceBinding.restWorldPosition
    ) {
      continue;
    }

    target.copy(referenceBinding.restWorldPosition).sub(binding.restWorldPosition);
    if (target.lengthSq() < 1e-6) {
      continue;
    }

    target
      .applyQuaternion(_restParentWorldQuat.copy(binding.restParentWorldQuaternion).invert())
      .normalize();
    return true;
  }

  return false;
}

function isTorsoTwistBone(standardName: string): boolean {
  return standardName in TORSO_TWIST_REFERENCE_BONE_PAIRS;
}

function resolveRestSideDirectionParent(
  standardName: string,
  binding: GarmentBoneBinding,
  bones: GarmentBoneBindingMap,
  target: THREE.Vector3,
): boolean {
  const referencePairs = TORSO_TWIST_REFERENCE_BONE_PAIRS[standardName];
  if (!referencePairs || !binding.restParentWorldQuaternion) {
    return false;
  }

  for (let index = 0; index < referencePairs.length; index += 1) {
    const [leftBoneName, rightBoneName] = referencePairs[index];
    const leftBinding = bones.get(leftBoneName)?.[0];
    const rightBinding = bones.get(rightBoneName)?.[0];

    if (!leftBinding?.restWorldPosition || !rightBinding?.restWorldPosition) {
      continue;
    }

    target
      .copy(rightBinding.restWorldPosition)
      .sub(leftBinding.restWorldPosition)
      .applyQuaternion(_restParentWorldQuat.copy(binding.restParentWorldQuaternion).invert());

    if (target.lengthSq() < 1e-6) {
      continue;
    }

    target.normalize();
    return true;
  }

  return false;
}

function resolveDesiredTorsoSideDirectionParent(
  standardName: string,
  landmarks: NormalizedLandmark[],
  coordinateSpace: LandmarkCoordinateSpace,
  parentWorldQuaternion: THREE.Quaternion,
  target: THREE.Vector3,
): boolean {
  const landmarkPair = TORSO_TWIST_LANDMARK_PAIRS[standardName];
  if (!landmarkPair) {
    return false;
  }

  if (
    !computeLandmarkSegmentDirection(
      landmarkPair[0],
      landmarkPair[1],
      landmarks,
      target,
      coordinateSpace,
    )
  ) {
    return false;
  }

  target
    .applyQuaternion(_inverseParentWorldQuat.copy(parentWorldQuaternion).invert())
    .normalize();
  return target.lengthSq() >= 1e-6;
}

function applyTorsoTwistCorrection(
  standardName: string,
  currentBinding: GarmentBoneBinding,
  bones: GarmentBoneBindingMap,
  landmarks: NormalizedLandmark[],
  coordinateSpace: LandmarkCoordinateSpace,
  parentWorldQuaternion: THREE.Quaternion,
  influence: number | undefined,
  target: THREE.Quaternion,
): boolean {
  if (
    !resolveRestSideDirectionParent(standardName, currentBinding, bones, _restSideParent) ||
    !resolveDesiredTorsoSideDirectionParent(
      standardName,
      landmarks,
      coordinateSpace,
      parentWorldQuaternion,
      _desiredSideParent,
    )
  ) {
    target.copy(_landmarkQuat);
    return false;
  }

  _alignedRestSideParent.copy(_restSideParent).applyQuaternion(_landmarkQuat);
  _projectedRestSideParent.copy(_alignedRestSideParent).projectOnPlane(_desiredDirParent).normalize();
  _projectedDesiredSideParent.copy(_desiredSideParent).projectOnPlane(_desiredDirParent).normalize();

  if (_projectedRestSideParent.lengthSq() < 1e-6 || _projectedDesiredSideParent.lengthSq() < 1e-6) {
    target.copy(_landmarkQuat);
    return false;
  }

  _twistAxis.crossVectors(_projectedRestSideParent, _projectedDesiredSideParent);
  const twistAngle = Math.atan2(
    _desiredDirParent.dot(_twistAxis),
    _projectedRestSideParent.dot(_projectedDesiredSideParent),
  );

  _twistQuat.setFromAxisAngle(_desiredDirParent, twistAngle);
  target.copy(_twistQuat).multiply(_landmarkQuat);

  if (influence !== undefined) {
    target.slerp(_identityQuat, 1 - influence);
  }

  return true;
}

export function usePoseApplicationRefs(): PoseApplicationRefs {
  const clockRef = useRef(new THREE.Timer());
  const prevRotationsRef = useRef<Map<string, THREE.Quaternion>>(new Map());
  return useMemo(() => ({ clockRef, prevRotationsRef }), []);
}

export function applyLandmarkPoseToGarment(
  landmarks: NormalizedLandmark[],
  bones: GarmentBoneBindingMap,
  refs: PoseApplicationRefs,
  options: ApplyLandmarkPoseOptions = {},
): void {
  if (bones.size === 0) {
    return;
  }

  const { coordinateSpace = "normalized", excludeBones } = options;
  refs.clockRef.current.update();
  const delta = refs.clockRef.current.getDelta();

  for (const [boneName, boneBindings] of bones) {
    const standardName = normalizeBoneName(boneName);
    if (excludeBones?.has(standardName)) continue;
    const sourceBoneName = resolveMirroredSourceBoneName(standardName);
    if (standardName !== boneName && bones.has(standardName)) {
      continue;
    }

    const supportsDirection = hasLandmarkMapping(sourceBoneName);
    if (!supportsDirection) {
      continue;
    }

    const hasDirectionRotation =
      supportsDirection &&
      computeBoneDirectionFromLandmarks(
        sourceBoneName,
        landmarks,
        _landmarkDir,
        coordinateSpace,
      );
    if (!hasDirectionRotation) {
      continue;
    }

    let hasLegacyRotation = false;
    const influence = getBoneLandmarkInfluence(sourceBoneName);

    for (const currentBinding of boneBindings) {
      const { bone, restQuaternion } = currentBinding;

      if (
        hasDirectionRotation &&
        resolveRestDirectionParent(standardName, currentBinding, bones, _restDirParent)
      ) {
        if (bone.parent) {
          bone.parent.updateWorldMatrix(true, false);
          bone.parent.getWorldQuaternion(_currentParentWorldQuat);
        } else {
          bone.updateWorldMatrix(true, false);
          _currentParentWorldQuat.identity();
        }

        _desiredDirParent
          .copy(_landmarkDir)
          .applyQuaternion(_inverseParentWorldQuat.copy(_currentParentWorldQuat).invert())
          .normalize();
        _landmarkQuat.setFromUnitVectors(_restDirParent, _desiredDirParent);

        if (
          isTorsoTwistBone(standardName) &&
          applyTorsoTwistCorrection(
            standardName,
            currentBinding,
            bones,
            landmarks,
            coordinateSpace,
            _currentParentWorldQuat,
            influence,
            _landmarkQuat,
          )
        ) {
          // torso twist corrected
        } else if (influence !== undefined) {
          _landmarkQuat.slerp(_identityQuat, 1 - influence);
        }

        _targetQuat.copy(_landmarkQuat).multiply(restQuaternion);
      } else {
        if (!hasLegacyRotation) {
          hasLegacyRotation = computeBoneRotationFromLandmarks(
            sourceBoneName,
            landmarks,
            _landmarkQuat,
            coordinateSpace,
          );
        }

        if (!hasLegacyRotation) {
          continue;
        }

        _targetQuat.copy(restQuaternion).multiply(_landmarkQuat);
      }
      const slerpFactor = resolveAdaptiveSlerpFactor(
        delta,
        bone.quaternion.angleTo(_targetQuat),
      );
      bone.quaternion.slerp(_targetQuat, slerpFactor);
      bone.updateWorldMatrix(false, true);
    }
  }
}

export function resetPoseState(
  bones: GarmentBoneBindingMap,
  refs: PoseApplicationRefs,
): void {
  resetBoneRotations(bones);
  refs.prevRotationsRef.current.clear();
}

export function blendBonesToRest(
  bones: GarmentBoneBindingMap,
  factor: number,
  delta: number,
  onlyBones?: Set<string>,
): void {
  for (const [boneName, bindings] of bones) {
    const standardName = normalizeBoneName(boneName);
    if (onlyBones && !onlyBones.has(standardName)) continue;
    for (const { bone, restQuaternion } of bindings) {
      const speed = resolveAdaptiveSlerpFactor(
        delta,
        bone.quaternion.angleTo(restQuaternion),
      );
      bone.quaternion.slerp(restQuaternion, factor * speed);
    }
  }
}
