// PoseRig 또는 landmark direct solver 결과를 아바타 본에 적용한다.
// rest * delta 합성 + slerp 스무딩을 공통으로 사용한다.

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  computeBoneDirectionFromLandmarks,
  computeBoneRotationFromLandmarks,
  getBoneLandmarkInfluence,
  hasLandmarkMapping,
  type LandmarkCoordinateSpace,
} from '@/lib/pose/landmarkPoseSolver';
import {
  resetBoneRotations,
  type GarmentBoneBinding,
  type GarmentBoneBindingMap,
} from '@/lib/garment/garmentInstance';
import { getBoneRotation, normalizeBoneName } from '@/lib/pose/boneMapping';
import { DEFAULT_SMOOTHING, type PoseRig } from '@/types/pose';
import { BONE_VISIBILITY_MAP } from './constants';

/** slerp 스무딩 속도 */
const SLERP_SPEED = 6;

const _tmpEuler = new THREE.Euler();
const _tmpQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();
const _landmarkQuat = new THREE.Quaternion();
const _identityQuat = new THREE.Quaternion();
const _landmarkDir = new THREE.Vector3();
const _restDirParent = new THREE.Vector3();
const _desiredDirParent = new THREE.Vector3();
const _restParentWorldQuat = new THREE.Quaternion();
const _currentParentWorldQuat = new THREE.Quaternion();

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

interface PoseApplicationRefs {
  clockRef: React.MutableRefObject<THREE.Clock>;
  prevRotationsRef: React.MutableRefObject<Map<string, THREE.Quaternion>>;
}

interface ApplyLandmarkPoseOptions {
  coordinateSpace?: LandmarkCoordinateSpace;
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

export function usePoseApplicationRefs(): PoseApplicationRefs {
  const clockRef = useRef(new THREE.Clock());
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

  const { coordinateSpace = 'normalized' } = options;
  const delta = refs.clockRef.current.getDelta();
  const slerpFactor = Math.min(1, delta * SLERP_SPEED);

  for (const [boneName, boneBindings] of bones) {
    const standardName = normalizeBoneName(boneName);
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
          .applyQuaternion(_currentParentWorldQuat.invert())
          .normalize();

        _landmarkQuat.setFromUnitVectors(_restDirParent, _desiredDirParent);

        if (influence !== undefined) {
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
  refs.clockRef.current.start();
}
