import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { GarmentBoneBinding, GarmentBoneBindingMap } from '@/lib/ar/garment/garmentInstance';
import type { PoseRig } from '@/types/pose';
import { LANDMARK } from '@/types/pose';

function captureTestBinding(
  bone: THREE.Bone,
): GarmentBoneBinding {
  bone.updateWorldMatrix(true, false);

  const restWorldPosition = new THREE.Vector3();
  const restWorldQuaternion = new THREE.Quaternion();
  const restParentWorldQuaternion = new THREE.Quaternion();
  bone.getWorldPosition(restWorldPosition);
  bone.getWorldQuaternion(restWorldQuaternion);
  bone.parent?.getWorldQuaternion(restParentWorldQuaternion);

  return {
    bone,
    restQuaternion: bone.quaternion.clone(),
    restScale: bone.scale.clone(),
    restWorldPosition,
    restWorldQuaternion,
    restParentWorldQuaternion: bone.parent ? restParentWorldQuaternion : new THREE.Quaternion(),
  };
}

function createTestBoneBinding(
  name: string,
  configure?: (bone: THREE.Bone) => void,
): { binding: GarmentBoneBinding; bone: THREE.Bone } {
  const bone = new THREE.Bone();
  bone.name = name;
  configure?.(bone);

  return {
    binding: captureTestBinding(bone),
    bone,
  };
}

function createTestLandmarks(): NormalizedLandmark[] {
  const lm: NormalizedLandmark[] = [];
  for (let i = 0; i < 33; i++) lm.push({ x: 0.5, y: 0.5, z: 0, visibility: 1.0 });
  return lm;
}

function createTestPoseRig(): PoseRig {
  return {
    hips: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
    spine: { x: 0, y: 0, z: 0 },
    chest: { x: 0, y: 0, z: 0 },
    leftUpperArm: { x: 0, y: 0, z: 0.5 },
    rightUpperArm: { x: 0, y: 0, z: -0.5 },
    leftLowerArm: { x: 0, y: 0, z: 0 },
    rightLowerArm: { x: 0, y: 0, z: 0 },
    leftUpperLeg: { x: 0, y: 0, z: 0 },
    rightUpperLeg: { x: 0, y: 0, z: 0 },
    leftLowerLeg: { x: 0, y: 0, z: 0 },
    rightLowerLeg: { x: 0, y: 0, z: 0 },
  };
}

function createTestRefs() {
  const clock = new THREE.Timer();
  clock.update(0);
  clock.getDelta = () => 0.2; // slerpFactor = min(1, 0.2*6) = 1.0
  return {
    prevRotationsRef: { current: new Map<string, THREE.Quaternion>() },
    clockRef: { current: clock },
  };
}

describe('usePoseApplication (PoseRig/landmark rest*delta + slerp)', () => {
  it('포즈 구동 본에 회전이 적용되어야 한다', async () => {
    const { applyPoseToGarment } = await import('@/components/ar/scene/garment/usePoseApplication');
    const { binding, bone } = createTestBoneBinding('LeftUpperArm');
    const bones: GarmentBoneBindingMap = new Map([['LeftUpperArm', [binding]]]);
    const refs = createTestRefs();

    applyPoseToGarment(createTestPoseRig(), createTestLandmarks(), bones, refs);
    expect(bone.quaternion.equals(binding.restQuaternion)).toBe(false);
  });

  it('미러 웹캠 기준으로 왼팔 본은 오른팔 poseRig 소스를 따라야 한다', async () => {
    const { applyPoseToGarment } = await import('@/components/ar/scene/garment/usePoseApplication');
    const { binding, bone } = createTestBoneBinding('LeftUpperArm');
    const bones: GarmentBoneBindingMap = new Map([['LeftUpperArm', [binding]]]);
    const refs = createTestRefs();
    const poseRig = createTestPoseRig();
    poseRig.leftUpperArm = { x: 0, y: 0, z: 0 };
    poseRig.rightUpperArm = { x: 0, y: 0, z: -0.7 };

    applyPoseToGarment(poseRig, createTestLandmarks(), bones, refs);

    const expected = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.7));
    expect(bone.quaternion.angleTo(expected)).toBeLessThan(1e-6);
  });

  it('가시성 부족 시 본이 업데이트되지 않아야 한다', async () => {
    const { applyPoseToGarment } = await import('@/components/ar/scene/garment/usePoseApplication');
    const { binding, bone } = createTestBoneBinding('LeftShoulder');
    const bones: GarmentBoneBindingMap = new Map([['LeftShoulder', [binding]]]);
    const lm = createTestLandmarks();
    lm[LANDMARK.RIGHT_SHOULDER] = { x: 0.5, y: 0.5, z: 0, visibility: 0.1 };
    lm[LANDMARK.RIGHT_ELBOW] = { x: 0.5, y: 0.5, z: 0, visibility: 0.1 };
    const refs = createTestRefs();
    const orig = bone.quaternion.clone();

    applyPoseToGarment(createTestPoseRig(), lm, bones, refs);
    expect(bone.quaternion.equals(orig)).toBe(true);
  });

  it('resetPoseState로 rest 복원되어야 한다', async () => {
    const { applyPoseToGarment, resetPoseState } = await import('@/components/ar/scene/garment/usePoseApplication');
    const { binding, bone } = createTestBoneBinding('LeftUpperArm');
    const bones: GarmentBoneBindingMap = new Map([['LeftUpperArm', [binding]]]);
    const refs = createTestRefs();

    applyPoseToGarment(createTestPoseRig(), createTestLandmarks(), bones, refs);
    expect(bone.quaternion.equals(binding.restQuaternion)).toBe(false);

    resetPoseState(bones, refs);
    expect(bone.quaternion.equals(binding.restQuaternion)).toBe(true);
  });

  it('빈 본 맵에서 에러 없이 동작해야 한다', async () => {
    const { applyPoseToGarment } = await import('@/components/ar/scene/garment/usePoseApplication');
    const refs = createTestRefs();
    expect(() => applyPoseToGarment(createTestPoseRig(), createTestLandmarks(), new Map(), refs)).not.toThrow();
  });

  it('랜드마크 기반 회전도 generic 본 체인에 적용되어야 한다', async () => {
    const { applyLandmarkPoseToGarment } = await import('@/components/ar/scene/garment/usePoseApplication');
    const { binding, bone } = createTestBoneBinding('LeftUpperArm');
    const bones: GarmentBoneBindingMap = new Map([['LeftUpperArm', [binding]]]);
    const refs = createTestRefs();
    const landmarks = createTestLandmarks();

    landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.55, y: 0.35, z: 0, visibility: 1 };
    landmarks[LANDMARK.RIGHT_ELBOW] = { x: 0.68, y: 0.52, z: 0, visibility: 1 };

    applyLandmarkPoseToGarment(landmarks, bones, refs);

    expect(bone.quaternion.equals(binding.restQuaternion)).toBe(false);
  });

  it('미러 웹캠 기준으로 왼팔 본은 오른팔 랜드마크를 따라야 한다', async () => {
    const { applyLandmarkPoseToGarment } = await import('@/components/ar/scene/garment/usePoseApplication');
    const { binding, bone } = createTestBoneBinding('LeftUpperArm');
    const bones: GarmentBoneBindingMap = new Map([['LeftUpperArm', [binding]]]);
    const refs = createTestRefs();
    const landmarks = createTestLandmarks();

    landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.55, y: 0.35, z: 0, visibility: 1 };
    landmarks[LANDMARK.RIGHT_ELBOW] = { x: 0.68, y: 0.52, z: 0, visibility: 1 };
    landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.45, y: 0.35, z: 0, visibility: 1 };
    landmarks[LANDMARK.LEFT_ELBOW] = { x: 0.45, y: 0.35, z: 0, visibility: 0.1 };

    applyLandmarkPoseToGarment(landmarks, bones, refs);

    expect(bone.quaternion.equals(binding.restQuaternion)).toBe(false);
  });

  it('bind pose가 회전된 본은 rigged_avatar 방식 보정 후 rest 방향을 유지해야 한다', async () => {
    const { applyLandmarkPoseToGarment } = await import('@/components/ar/scene/garment/usePoseApplication');
    const root = new THREE.Bone();
    root.name = 'Hips';

    const { binding: upperBinding, bone: upperBone } = createTestBoneBinding(
      'LeftUpperArm',
      (bone) => {
        root.add(bone);
        bone.quaternion.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
      },
    );
    const { binding: lowerBinding } = createTestBoneBinding(
      'LeftLowerArm',
      (bone) => {
        upperBone.add(bone);
        bone.position.set(1, 0, 0);
      },
    );

    root.updateWorldMatrix(true, true);

    const bones: GarmentBoneBindingMap = new Map([
      ['LeftUpperArm', [upperBinding]],
      ['LeftLowerArm', [lowerBinding]],
    ]);
    const refs = createTestRefs();
    const landmarks = createTestLandmarks();

    landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0, y: 0, z: 0, visibility: 1 };
    landmarks[LANDMARK.LEFT_ELBOW] = { x: 0, y: -1, z: 0, visibility: 1 };

    applyLandmarkPoseToGarment(landmarks, bones, refs, { coordinateSpace: 'world' });

    expect(upperBone.quaternion.angleTo(upperBinding.restQuaternion)).toBeLessThan(1e-6);
  });

  it('world 좌표는 normalized 좌표와 다른 깊이 비율로 해석되어야 한다', async () => {
    const { computeBoneRotationFromLandmarks } = await import('@/lib/ar/pose/landmarkPoseSolver');
    const landmarks = createTestLandmarks();
    const actual = new THREE.Quaternion();
    const expected = new THREE.Quaternion();

    landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0, y: 0, z: 0, visibility: 1 };
    landmarks[LANDMARK.LEFT_ELBOW] = { x: -0.2, y: 0.1, z: -0.4, visibility: 1 };

    const solved = computeBoneRotationFromLandmarks(
      'LeftUpperArm',
      landmarks,
      actual,
      'world',
    );

    expected.setFromUnitVectors(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0.2, -0.1, 0.4).normalize(),
    );

    expect(solved).toBe(true);
    expect(actual.angleTo(expected)).toBeLessThan(1e-6);
  });

  it('측면 회전 시 hips 본이 torso twist를 포함해 yaw를 복원해야 한다', async () => {
    const { applyLandmarkPoseToGarment } = await import('@/components/ar/scene/garment/usePoseApplication');
    const hips = new THREE.Bone();
    hips.name = 'Hips';

    const spine = new THREE.Bone();
    spine.name = 'Spine';
    spine.position.set(0, 1, 0);
    hips.add(spine);

    const leftUpperLeg = new THREE.Bone();
    leftUpperLeg.name = 'LeftUpperLeg';
    leftUpperLeg.position.set(-0.45, -1, 0);
    hips.add(leftUpperLeg);

    const rightUpperLeg = new THREE.Bone();
    rightUpperLeg.name = 'RightUpperLeg';
    rightUpperLeg.position.set(0.45, -1, 0);
    hips.add(rightUpperLeg);

    hips.updateWorldMatrix(true, true);

    const bones: GarmentBoneBindingMap = new Map([
      ['Hips', [captureTestBinding(hips)]],
      ['Spine', [captureTestBinding(spine)]],
      ['LeftUpperLeg', [captureTestBinding(leftUpperLeg)]],
      ['RightUpperLeg', [captureTestBinding(rightUpperLeg)]],
    ]);
    const refs = createTestRefs();
    const landmarks = createTestLandmarks();

    landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.46, y: 0.3, z: 0.12, visibility: 1 };
    landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.54, y: 0.3, z: -0.12, visibility: 1 };
    landmarks[LANDMARK.LEFT_HIP] = { x: 0.47, y: 0.58, z: 0.06, visibility: 1 };
    landmarks[LANDMARK.RIGHT_HIP] = { x: 0.53, y: 0.58, z: -0.06, visibility: 1 };

    applyLandmarkPoseToGarment(landmarks, bones, refs);

    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(hips.quaternion);

    expect(Math.abs(forward.x)).toBeGreaterThan(0.1);
    expect(hips.quaternion.equals(new THREE.Quaternion())).toBe(false);
  });
});
