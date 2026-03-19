import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  computeFacingAwareShoulderWidth,
  computeGarmentGroupRoll,
  computeGarmentRootQuaternion,
  computeGarmentGroupYaw,
  computeStableShoulderWidth,
} from '@/lib/garment/fitMotion';
import { LANDMARK, type PoseRig } from '@/types/pose';

function createWorldLandmarks(): NormalizedLandmark[] {
  const landmarks = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    visibility: 1,
  }));

  landmarks[LANDMARK.LEFT_SHOULDER] = {
    x: -0.21,
    y: 0.62,
    z: 0,
    visibility: 1,
  };
  landmarks[LANDMARK.RIGHT_SHOULDER] = {
    x: 0.21,
    y: 0.62,
    z: 0,
    visibility: 1,
  };
  landmarks[LANDMARK.LEFT_HIP] = {
    x: -0.14,
    y: 0.12,
    z: 0,
    visibility: 1,
  };
  landmarks[LANDMARK.RIGHT_HIP] = {
    x: 0.14,
    y: 0.12,
    z: 0,
    visibility: 1,
  };

  return landmarks;
}

function createPoseRig(overrides?: Partial<PoseRig>): PoseRig {
  return {
    hips: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0.08, y: 0.9, z: 0 },
      ...overrides?.hips,
    },
    spine: overrides?.spine ?? { x: 0.04, y: 0.2, z: 0 },
    chest: overrides?.chest ?? { x: 0.02, y: 0.5, z: 0 },
    leftUpperArm: overrides?.leftUpperArm ?? { x: 0.1, y: 0, z: 0.08 },
    leftLowerArm: overrides?.leftLowerArm ?? { x: 0.12, y: 0, z: 0.02 },
    rightUpperArm: overrides?.rightUpperArm ?? { x: 0.1, y: 0, z: -0.08 },
    rightLowerArm: overrides?.rightLowerArm ?? { x: 0.12, y: 0, z: -0.02 },
    leftUpperLeg: overrides?.leftUpperLeg ?? { x: 0.02, y: 0, z: 0 },
    leftLowerLeg: overrides?.leftLowerLeg ?? { x: 0.02, y: 0, z: 0 },
    rightUpperLeg: overrides?.rightUpperLeg ?? { x: 0.02, y: 0, z: 0 },
    rightLowerLeg: overrides?.rightLowerLeg ?? { x: 0.02, y: 0, z: 0 },
  };
}

describe('fitMotion', () => {
  it('측면 yaw에서도 어깨 폭이 과도하게 줄지 않아야 한다', () => {
    const width = computeFacingAwareShoulderWidth(0.18, 0.9, 0.95);

    expect(width).toBeGreaterThanOrEqual(0.64);
  });

  it('world landmark 비율을 반영해서 넓은 체형 폭을 유지해야 한다', () => {
    const width = computeStableShoulderWidth({
      projectedShoulderWidth: 0.18,
      projectedTorsoHeight: 0.9,
      bodyYaw: 0.95,
      worldLandmarks: createWorldLandmarks(),
    });

    expect(width).toBeCloseTo(0.756, 2);
    expect(width).toBeGreaterThan(0.7);
  });

  it('그룹 yaw는 torso 회전을 반영하되 안전 범위로 제한해야 한다', () => {
    const yaw = computeGarmentGroupYaw(
      createPoseRig({
        hips: {
          position: { x: 0, y: 0, z: 0 },
          rotation: { x: 0, y: 2, z: 0 },
        },
        chest: { x: 0, y: 1.2, z: 0 },
      }),
    );

    expect(yaw).toBeCloseTo(1.1);
  });

  it('앞뒤가 바뀌어도 화면상의 어깨 기울기는 같은 roll로 계산되어야 한다', () => {
    const frontFacingRoll = computeGarmentGroupRoll(
      { x: 0.78, y: 0.44 },
      { x: 0.22, y: 0.56 },
      0,
    );
    const backFacingRoll = computeGarmentGroupRoll(
      { x: 0.22, y: 0.56 },
      { x: 0.78, y: 0.44 },
      0,
    );

    expect(frontFacingRoll).toBeCloseTo(backFacingRoll, 5);
    expect(Math.abs(frontFacingRoll)).toBeLessThan(Math.PI / 6);
  });

  it('측면 yaw가 커질수록 화면상의 어깨 roll 영향은 약해져야 한다', () => {
    const frontFacingRoll = computeGarmentGroupRoll(
      { x: 0.78, y: 0.44 },
      { x: 0.22, y: 0.56 },
      0,
    );
    const profileRoll = computeGarmentGroupRoll(
      { x: 0.78, y: 0.44 },
      { x: 0.22, y: 0.56 },
      1.1,
    );

    expect(Math.abs(frontFacingRoll)).toBeGreaterThan(0.15);
    expect(profileRoll).toBeCloseTo(0, 5);
  });

  it('몸통 기준축이 정면을 볼 때 의류 루트 quaternion은 기본 방향을 유지해야 한다', () => {
    const quaternion = computeGarmentRootQuaternion({
      leftShoulder: new THREE.Vector3(-0.5, 1, 0),
      rightShoulder: new THREE.Vector3(0.5, 1, 0),
      leftHip: new THREE.Vector3(-0.35, 0, 0),
      rightHip: new THREE.Vector3(0.35, 0, 0),
    });
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(
      quaternion ?? new THREE.Quaternion(),
    );

    expect(quaternion).not.toBeNull();
    expect(forward.x).toBeCloseTo(0, 5);
    expect(forward.y).toBeCloseTo(0, 5);
    expect(forward.z).toBeGreaterThan(0.99);
  });

  it('오른쪽으로 몸을 기울이면 의류도 같은 방향으로 기울어야 한다', () => {
    const quaternion = computeGarmentRootQuaternion({
      leftShoulder: new THREE.Vector3(-0.5, 1.2, 0),
      rightShoulder: new THREE.Vector3(0.5, 0.8, 0),
      leftHip: new THREE.Vector3(-0.35, 0.2, 0),
      rightHip: new THREE.Vector3(0.35, -0.2, 0),
    });
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(
      quaternion ?? new THREE.Quaternion(),
    );

    expect(quaternion).not.toBeNull();
    expect(up.x).toBeGreaterThan(0.25);
    expect(up.y).toBeGreaterThan(0.9);
  });

  it('뒤를 볼 때 의류 루트 forward 축도 반대로 돌아가야 한다', () => {
    const quaternion = computeGarmentRootQuaternion({
      leftShoulder: new THREE.Vector3(0.5, 1, 0),
      rightShoulder: new THREE.Vector3(-0.5, 1, 0),
      leftHip: new THREE.Vector3(0.35, 0, 0),
      rightHip: new THREE.Vector3(-0.35, 0, 0),
    });
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(
      quaternion ?? new THREE.Quaternion(),
    );

    expect(quaternion).not.toBeNull();
    expect(forward.z).toBeLessThan(-0.99);
  });
});
