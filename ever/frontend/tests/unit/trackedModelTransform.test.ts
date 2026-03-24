import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { GarmentFitProfile } from '@/lib/ar/garment/garmentInstance';
import {
  applyTrackedModelTransform,
  createTrackedModelTransformScratch,
  updateTrackedModelTransform,
} from '@/lib/ar/garment/trackedModelTransform';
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

function createSideFacingLandmarks(): NormalizedLandmark[] {
  const landmarks = createLandmarks();

  landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.46, y: 0.2, z: 0.08, visibility: 1 };
  landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.54, y: 0.2, z: -0.12, visibility: 1 };
  landmarks[LANDMARK.LEFT_HIP] = { x: 0.48, y: 0.6, z: 0.03, visibility: 1 };
  landmarks[LANDMARK.RIGHT_HIP] = { x: 0.52, y: 0.6, z: -0.07, visibility: 1 };

  return landmarks;
}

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

function applyFullBodyLandmarks(
  landmarks: NormalizedLandmark[],
  options: {
    topZ?: number;
    bottomZ?: number;
    visibility?: number;
  } = {},
): void {
  const topZ = options.topZ ?? 0;
  const bottomZ = options.bottomZ ?? 0;
  const visibility = options.visibility ?? 1;

  landmarks[LANDMARK.LEFT_EAR] = { x: 0.47, y: 0.08, z: topZ, visibility };
  landmarks[LANDMARK.RIGHT_EAR] = { x: 0.53, y: 0.08, z: topZ, visibility };
  landmarks[LANDMARK.LEFT_ANKLE] = { x: 0.46, y: 0.94, z: bottomZ, visibility };
  landmarks[LANDMARK.RIGHT_ANKLE] = { x: 0.54, y: 0.94, z: bottomZ, visibility };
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

  it('world landmark 비율이 있으면 측면에서도 어깨 폭 축소를 완화해야 한다', () => {
    const scratch = createTrackedModelTransformScratch();
    const landmarks = createLandmarks();

    landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.46, y: 0.2, z: 0, visibility: 1 };
    landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.54, y: 0.2, z: 0, visibility: 1 };

    updateTrackedModelTransform(
      createFitProfile(),
      landmarks,
      10,
      10,
      scratch,
      {
        bodyYaw: 0.95,
        worldLandmarks: createWorldLandmarks(),
      },
    );

    expect(scratch.scale.x).toBeGreaterThan(1.3);
    expect(scratch.scale.y).toBeGreaterThan(1.3);
    expect(scratch.position.y).toBeLessThan(-0.3);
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

  it('bodyYaw 입력이 없어도 측면 landmark 깊이에서 안정 폭 보정을 유도해야 한다', () => {
    const scratch = createTrackedModelTransformScratch();

    updateTrackedModelTransform(
      createFitProfile(),
      createSideFacingLandmarks(),
      10,
      10,
      scratch,
    );

    expect(scratch.scale.x).toBeGreaterThan(0.55);
    expect(scratch.scale.y).toBeGreaterThan(0.55);
  });

  it('전신 landmark가 보이면 trackingHeight 기준으로 아바타 루트 스케일을 추가 보정해야 한다', () => {
    const scratch = createTrackedModelTransformScratch();
    const landmarks = createLandmarks();
    const fitProfile = {
      ...createFitProfile(),
      trackingHeight: 10,
    };

    applyFullBodyLandmarks(landmarks);

    updateTrackedModelTransform(
      fitProfile,
      landmarks,
      10,
      10,
      scratch,
    );

    expect(scratch.scale.x).toBeLessThan(0.95);
    expect(scratch.scale.y).toBeLessThan(0.95);
  });

  it('전신 landmark의 깊이 차이가 커도 루트 스케일은 화면 투영 크기를 기준으로 유지해야 한다', () => {
    const scratch = createTrackedModelTransformScratch();
    const landmarks = createLandmarks();
    const fitProfile = {
      ...createFitProfile(),
      trackingHeight: 10,
    };

    applyFullBodyLandmarks(landmarks, { topZ: 0.6, bottomZ: -0.6 });

    updateTrackedModelTransform(
      fitProfile,
      landmarks,
      10,
      10,
      scratch,
    );

    expect(scratch.scale.x).toBeLessThan(0.95);
    expect(scratch.scale.y).toBeLessThan(0.95);
  });

  it('전신 landmark가 잠깐 끊겨도 직전 아바타 스케일을 유지해야 한다', () => {
    const scratch = createTrackedModelTransformScratch();
    const fitProfile = {
      ...createFitProfile(),
      trackingHeight: 10,
    };
    const fullBodyLandmarks = createLandmarks();
    applyFullBodyLandmarks(fullBodyLandmarks);

    updateTrackedModelTransform(
      fitProfile,
      fullBodyLandmarks,
      10,
      10,
      scratch,
    );
    const fittedScale = scratch.scale.x;

    updateTrackedModelTransform(
      fitProfile,
      createLandmarks(),
      10,
      10,
      scratch,
    );

    expect(fittedScale).toBeLessThan(0.95);
    expect(scratch.scale.x).toBeCloseTo(fittedScale);
    expect(scratch.scale.y).toBeCloseTo(fittedScale);
  });

  it('전신 landmark 부재가 길어지면 torso 폴백으로 천천히 복귀해야 한다', () => {
    const scratch = createTrackedModelTransformScratch();
    const fitProfile = {
      ...createFitProfile(),
      trackingHeight: 10,
    };
    const fullBodyLandmarks = createLandmarks();
    applyFullBodyLandmarks(fullBodyLandmarks);

    updateTrackedModelTransform(
      fitProfile,
      fullBodyLandmarks,
      10,
      10,
      scratch,
    );
    const fittedScale = scratch.scale.x;

    for (let index = 0; index < 12; index += 1) {
      updateTrackedModelTransform(
        fitProfile,
        createLandmarks(),
        10,
        10,
        scratch,
      );
    }

    expect(fittedScale).toBeLessThan(0.95);
    expect(scratch.scale.x).toBeGreaterThan(fittedScale);
    expect(scratch.scale.x).toBeLessThan(1);
  });
});
