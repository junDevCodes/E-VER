import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { GarmentFitProfile } from '@/lib/garment/garmentInstance';
import {
  applyTrackedModelTransform,
  createTrackedModelTransformScratch,
  updateTrackedModelTransform,
} from '@/lib/garment/trackedModelTransform';
import { LANDMARK } from '@/types/pose';

function createLandmarks(): NormalizedLandmark[] {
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

function createFitProfile(): GarmentFitProfile {
  return {
    anchor: new THREE.Vector3(0, 1, 0),
    shoulderCenter: new THREE.Vector3(0, 2, 0),
    hipCenter: new THREE.Vector3(0, 0, 0),
    referenceWidth: 2,
    referenceTorsoHeight: 4,
    boundsCenter: new THREE.Vector3(),
    boundsSize: new THREE.Vector3(2, 4, 1),
    hasBoneAnchors: true,
  };
}

describe('trackedModelTransform', () => {
  it('랜드마크 기준으로 모델 위치와 스케일을 계산해야 한다', () => {
    const scratch = createTrackedModelTransformScratch();
    const updated = updateTrackedModelTransform(
      createFitProfile(),
      createLandmarks(),
      10,
      10,
      scratch,
    );

    expect(updated).toBe(true);
    expect(scratch.scale.x).toBeCloseTo(1);
    expect(scratch.scale.y).toBeCloseTo(1);
    expect(scratch.scale.z).toBeCloseTo(1);
    expect(scratch.position.x).toBeCloseTo(0);
    expect(scratch.position.y).toBeCloseTo(0);
    expect(scratch.position.z).toBeCloseTo(0);
  });

  it('추가 스케일과 깊이 오프셋을 반영해야 한다', () => {
    const scratch = createTrackedModelTransformScratch();
    updateTrackedModelTransform(
      createFitProfile(),
      createLandmarks(),
      10,
      10,
      scratch,
      {
        scaleX: 1.2,
        scaleY: 0.9,
        scaleZ: 1.3,
        scaleMultiplier: 1.1,
        depthOffset: 0.25,
      },
    );

    expect(scratch.scale.x).toBeCloseTo(1.32);
    expect(scratch.scale.y).toBeCloseTo(0.99);
    expect(scratch.scale.z).toBeCloseTo(1.43);
    expect(scratch.position.z).toBeCloseTo(0.25);
  });

  it('cover crop이 있는 비디오 프레임 크기를 반영해 스케일을 계산해야 한다', () => {
    const scratch = createTrackedModelTransformScratch();

    updateTrackedModelTransform(
      createFitProfile(),
      createLandmarks(),
      10,
      10,
      scratch,
      {
        sourceWidth: 16,
        sourceHeight: 9,
      },
    );

    expect(scratch.scale.x).toBeCloseTo(1.4666667);
    expect(scratch.scale.y).toBeCloseTo(1.4666667);
    expect(scratch.position.y).toBeCloseTo(-0.4666667);
  });

  it('계산 결과를 Object3D에 반영해야 한다', () => {
    const scratch = createTrackedModelTransformScratch();
    const object = new THREE.Group();

    updateTrackedModelTransform(
      createFitProfile(),
      createLandmarks(),
      10,
      10,
      scratch,
    );
    applyTrackedModelTransform(object, scratch);

    expect(object.position.x).toBeCloseTo(0);
    expect(object.position.y).toBeCloseTo(0);
    expect(object.position.z).toBeCloseTo(0);
    expect(object.scale.x).toBeCloseTo(1);
    expect(object.scale.y).toBeCloseTo(1);
    expect(object.scale.z).toBeCloseTo(1);
  });
});
