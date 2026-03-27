import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { GarmentFitProfile } from '@/lib/ar/garment/garmentInstance';
import { LANDMARK } from '@/types/pose';
import type { PoseApplicationRefs } from '@/components/ar/scene/garment/usePoseApplication';
import {
  createTrackedGarmentMotionState,
  resetTrackedGarmentMotionState,
  updateTrackedGarmentMotion,
} from '@/components/ar/scene/garment/trackedGarmentMotion';

function createPoseRefs(): PoseApplicationRefs {
  const timer = new THREE.Timer();
  timer.update(0);

  return {
    prevRotationsRef: {
      current: new Map(),
    },
    clockRef: {
      current: timer,
    },
  };
}

function createFrontLandmarks(): NormalizedLandmark[] {
  const landmarks = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.4, y: 0.2, z: 0, visibility: 1 };
  landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.6, y: 0.2, z: 0, visibility: 1 };
  landmarks[LANDMARK.LEFT_HIP] = { x: 0.45, y: 0.6, z: 0, visibility: 1 };
  landmarks[LANDMARK.RIGHT_HIP] = { x: 0.55, y: 0.6, z: 0, visibility: 1 };

  return landmarks;
}

function createWorldLandmarks(): NormalizedLandmark[] {
  const landmarks = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    visibility: 1,
  }));

  landmarks[LANDMARK.LEFT_SHOULDER] = { x: -0.21, y: 0.62, z: 0, visibility: 1 };
  landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.21, y: 0.62, z: 0, visibility: 1 };
  landmarks[LANDMARK.LEFT_HIP] = { x: -0.14, y: 0.12, z: 0, visibility: 1 };
  landmarks[LANDMARK.RIGHT_HIP] = { x: 0.14, y: 0.12, z: 0, visibility: 1 };

  return landmarks;
}

function createFitProfile(): GarmentFitProfile {
  return {
    anchor: new THREE.Vector3(0, 1, 0),
    shoulderCenter: new THREE.Vector3(0, 2, 0),
    hipCenter: new THREE.Vector3(0, 0, 0),
    referenceWidth: 2,
    referenceTorsoHeight: 4,
    trackingHeight: 8,
    boundsCenter: new THREE.Vector3(),
    boundsSize: new THREE.Vector3(2, 4, 1),
    hasBoneAnchors: true,
  };
}

describe('trackedGarmentMotion', () => {
  it('정면 추적 시 루트 위치와 스케일을 갱신해야 한다', () => {
    const root = new THREE.Group();
    const poseRefs = createPoseRefs();
    const motionState = createTrackedGarmentMotionState();

    root.position.set(9, 9, 9);
    root.scale.set(3, 3, 3);

    const result = updateTrackedGarmentMotion({
      fitProfile: createFitProfile(),
      garmentRoot: root,
      boneBindingMap: new Map(),
      poseRefs,
      motionState,
      landmarks: createFrontLandmarks(),
      viewportWidth: 10,
      viewportHeight: 10,
      poseFrameWidth: 10,
      poseFrameHeight: 10,
      delta: 1 / 60,
    });

    expect(result).not.toBeNull();
    expect(result?.facingState.zone).toBe('front');
    // 토르소 앵커 스케일링: globalScale = torsoScale = 1.0
    // anchor(0,1,0) * globalScale = scaledAnchor → position = smoothedAnchor - scaledAnchor
    // smoothedXDeviation = lerp(1, 1.1, 0.35) ≈ 1.035
    expect(root.position.x).toBeCloseTo(0);
    expect(root.position.y).toBeCloseTo(0);
    expect(root.scale.x).toBeCloseTo(1.035, 2);
    expect(root.scale.y).toBeCloseTo(1.0);
  });

  it('world landmark가 있어도 본 회전에는 normalized 좌표를 사용해야 한다', () => {
    const result = updateTrackedGarmentMotion({
      fitProfile: createFitProfile(),
      garmentRoot: new THREE.Group(),
      boneBindingMap: new Map(),
      poseRefs: createPoseRefs(),
      motionState: createTrackedGarmentMotionState(),
      landmarks: createFrontLandmarks(),
      worldLandmarks: createWorldLandmarks(),
      viewportWidth: 10,
      viewportHeight: 10,
      poseFrameWidth: 10,
      poseFrameHeight: 10,
      delta: 1 / 60,
    });

    // world landmark의 z-노이즈가 본 회전을 불안정하게 만들므로
    // 스케일 계산에만 worldLandmarks를 활용하고 본 회전은 normalized를 사용한다
    expect(result?.poseCoordinateSpace).toBe('normalized');
  });

  it('추적 데이터가 비면 마지막 루트 상태를 유지해야 한다', () => {
    const root = new THREE.Group();
    const motionState = createTrackedGarmentMotionState();

    updateTrackedGarmentMotion({
      fitProfile: createFitProfile(),
      garmentRoot: root,
      boneBindingMap: new Map(),
      poseRefs: createPoseRefs(),
      motionState,
      landmarks: createFrontLandmarks(),
      viewportWidth: 10,
      viewportHeight: 10,
      poseFrameWidth: 10,
      poseFrameHeight: 10,
      delta: 1 / 60,
    });

    const previousPosition = root.position.clone();
    const previousScale = root.scale.clone();

    const result = updateTrackedGarmentMotion({
      fitProfile: createFitProfile(),
      garmentRoot: root,
      boneBindingMap: new Map(),
      poseRefs: createPoseRefs(),
      motionState,
      landmarks: null,
      viewportWidth: 10,
      viewportHeight: 10,
      poseFrameWidth: 10,
      poseFrameHeight: 10,
      delta: 1 / 60,
    });

    expect(result).toBeNull();
    expect(root.position.equals(previousPosition)).toBe(true);
    expect(root.scale.equals(previousScale)).toBe(true);
  });

  it('모션 상태 리셋 시 누적 yaw와 facing 상태를 초기화해야 한다', () => {
    const motionState = createTrackedGarmentMotionState();

    updateTrackedGarmentMotion({
      fitProfile: createFitProfile(),
      garmentRoot: new THREE.Group(),
      boneBindingMap: new Map(),
      poseRefs: createPoseRefs(),
      motionState,
      landmarks: createFrontLandmarks(),
      viewportWidth: 10,
      viewportHeight: 10,
      poseFrameWidth: 10,
      poseFrameHeight: 10,
      delta: 1 / 60,
    });

    expect(motionState.displayYaw).not.toBeNull();
    expect(motionState.lastFacingState?.zone).toBe('front');

    resetTrackedGarmentMotionState(motionState);

    expect(motionState.displayYaw).toBeNull();
    expect(motionState.lastFacingState).toBeNull();
    expect(motionState.facingDetector.zone).toBe('front');
  });
});
