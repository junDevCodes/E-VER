// PoseRig 또는 landmark direct solver 결과를 아바타 본에 적용한다.
// rest * delta 합성 + slerp 스무딩을 공통으로 사용한다.

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import {
  computeBoneDirectionFromLandmarks,
  computeLandmarkSegmentDirection,
  computeBoneRotationFromLandmarks,
  getBoneLandmarkInfluence,
  hasLandmarkMapping,
  type LandmarkCoordinateSpace,
} from '@/lib/ar/pose/landmarkPoseSolver';
import {
  resetBoneRotations,
  type GarmentBoneBinding,
  type GarmentBoneBindingMap,
} from '@/lib/ar/garment/garmentInstance';
import { getBoneRotation, normalizeBoneName } from '@/lib/ar/pose/boneMapping';
import { DEFAULT_SMOOTHING, LANDMARK, type PoseRig } from '@/types/pose';
import { BONE_VISIBILITY_MAP } from './constants';

/**
 * slerp 스무딩 속도.
 * 60fps 기준 slerpFactor = delta * SLERP_SPEED ≈ 0.2/frame.
 * 90% 수렴까지 ~11프레임(0.18초). 충분히 빠르면서도 부드러운 추종.
 * (이전 값 6은 90% 도달에 ~23프레임(0.38초)이 소요되어 영구적 지연 유발)
 */
const SLERP_SPEED = 12;

const _tmpEuler = new THREE.Euler();
const _tmpQuat = new THREE.Quaternion();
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
  Hips: ['Spine', 'Chest', 'Neck'],
  Spine: ['Chest', 'Neck'],
  Chest: ['Neck', 'Head'],
  Neck: ['Head'],
  LeftShoulder: ['LeftUpperArm'],
  LeftUpperArm: ['LeftLowerArm'],
  LeftLowerArm: ['LeftHand'],
  RightShoulder: ['RightUpperArm'],
  RightUpperArm: ['RightLowerArm'],
  RightLowerArm: ['RightHand'],
  LeftUpperLeg: ['LeftLowerLeg'],
  LeftLowerLeg: ['LeftFoot'],
  RightUpperLeg: ['RightLowerLeg'],
  RightLowerLeg: ['RightFoot'],
};

const TORSO_TWIST_REFERENCE_BONE_PAIRS: Record<
  string,
  readonly (readonly [string, string])[]
> = {
  Hips: [
    ['LeftUpperLeg', 'RightUpperLeg'],
    ['LeftShoulder', 'RightShoulder'],
    ['LeftUpperArm', 'RightUpperArm'],
  ],
  Spine: [
    ['LeftShoulder', 'RightShoulder'],
    ['LeftUpperArm', 'RightUpperArm'],
    ['LeftUpperLeg', 'RightUpperLeg'],
  ],
  Chest: [
    ['LeftShoulder', 'RightShoulder'],
    ['LeftUpperArm', 'RightUpperArm'],
    ['LeftUpperLeg', 'RightUpperLeg'],
  ],
};

const TORSO_TWIST_LANDMARK_PAIRS: Record<string, readonly [number, number]> = {
  Hips: [LANDMARK.RIGHT_HIP, LANDMARK.LEFT_HIP],
  Spine: [LANDMARK.RIGHT_SHOULDER, LANDMARK.LEFT_SHOULDER],
  Chest: [LANDMARK.RIGHT_SHOULDER, LANDMARK.LEFT_SHOULDER],
};

function resolveMirroredSourceBoneName(
  boneName: string,
): string {
  if (boneName.startsWith('Left')) {
    return `Right${boneName.slice(4)}`;
  }

  if (boneName.startsWith('Right')) {
    return `Left${boneName.slice(5)}`;
  }

  return boneName;
}

function isBoneVisible(
  boneName: string,
  landmarks: NormalizedLandmark[],
): boolean {
  const standardName = normalizeBoneName(boneName);
  const landmarkIndices = BONE_VISIBILITY_MAP[standardName];
  if (!landmarkIndices) {
    return true;
  }
  return landmarkIndices.every(
    (idx) => (landmarks[idx]?.visibility ?? 0) >= DEFAULT_SMOOTHING.visibilityThreshold,
  );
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
    !resolveRestSideDirectionParent(
      standardName,
      currentBinding,
      bones,
      _restSideParent,
    ) ||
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
  _projectedRestSideParent
    .copy(_alignedRestSideParent)
    .projectOnPlane(_desiredDirParent)
    .normalize();
  _projectedDesiredSideParent
    .copy(_desiredSideParent)
    .projectOnPlane(_desiredDirParent)
    .normalize();

  if (
    _projectedRestSideParent.lengthSq() < 1e-6 ||
    _projectedDesiredSideParent.lengthSq() < 1e-6
  ) {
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

/**
 * PoseRig 결과를 아바타 본에 적용한다.
 * rest * delta 합성 후 slerp로 부드럽게 보간.
 */
export function applyPoseToGarment(
  poseRig: PoseRig | null,
  landmarks: NormalizedLandmark[],
  bones: GarmentBoneBindingMap,
  refs: PoseApplicationRefs,
): void {
  if (bones.size === 0 || !poseRig) {
    return;
  }

  refs.clockRef.current.update();
  const delta = refs.clockRef.current.getDelta();
  const slerpFactor = Math.min(1, delta * SLERP_SPEED);

  for (const [boneName, boneBindings] of bones) {
    const standardName = normalizeBoneName(boneName);
    const sourceBoneName = resolveMirroredSourceBoneName(standardName);

    // 이미 표준 이름으로 처리된 본은 건너뛴다 (중복 방지)
    if (standardName !== boneName && bones.has(standardName)) {
      continue;
    }

    if (!isBoneVisible(sourceBoneName, landmarks)) {
      continue;
    }

    const rotation = getBoneRotation(sourceBoneName, poseRig);
    if (!rotation) {
      // 비구동 본: rest 유지 (변경 없음)
      continue;
    }

    _tmpEuler.set(rotation.x, rotation.y, rotation.z);
    _tmpQuat.setFromEuler(_tmpEuler);

    for (const { bone, restQuaternion } of boneBindings) {
      // rest * delta → 목표 quaternion 계산
      _targetQuat.copy(restQuaternion).multiply(_tmpQuat);
      // slerp로 현재 → 목표 부드럽게 보간
      bone.quaternion.slerp(_targetQuat, slerpFactor);
    }
  }
}

/** 랜드마크 방향 벡터를 직접 사용해 generic GLB 본 체인에 회전을 적용한다. */
export function applyLandmarkPoseToGarment(
  landmarks: NormalizedLandmark[],
  bones: GarmentBoneBindingMap,
  refs: PoseApplicationRefs,
  options: ApplyLandmarkPoseOptions = {},
): void {
  if (bones.size === 0) {
    return;
  }

  const { coordinateSpace = 'normalized', excludeBones } = options;
  refs.clockRef.current.update();
  const delta = refs.clockRef.current.getDelta();
  const slerpFactor = Math.min(1, delta * SLERP_SPEED);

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
          // 몸통 본은 up 축 정렬 뒤 side 축 twist까지 반영해 yaw를 복원한다.
        } else if (influence !== undefined) {
          _landmarkQuat.slerp(_identityQuat, 1 - influence);
        }

        // delta * rest 순서로 합성해야 bind pose 축을 보존한다.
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

export function clearPoseHistory(refs: PoseApplicationRefs): void {
  refs.prevRotationsRef.current.clear();
  refs.clockRef.current.reset();
}

/**
 * 지정된 본들을 rest 방향으로 블렌딩한다.
 * factor: 0 = 유지, 1 = 완전 rest.
 * delta: 프레임 delta (초).
 * onlyBones: 지정 시 해당 본만 블렌딩 (pitch용 몸통 제한).
 */
export function blendBonesToRest(
  bones: GarmentBoneBindingMap,
  factor: number,
  delta: number,
  onlyBones?: Set<string>,
): void {
  const speed = Math.min(1, delta * SLERP_SPEED);
  for (const [boneName, bindings] of bones) {
    const standardName = normalizeBoneName(boneName);
    if (onlyBones && !onlyBones.has(standardName)) continue;
    for (const { bone, restQuaternion } of bindings) {
      bone.quaternion.slerp(restQuaternion, factor * speed);
    }
  }
}
