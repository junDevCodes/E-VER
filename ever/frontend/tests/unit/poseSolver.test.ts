import { describe, expect, it } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

import { LANDMARK } from '@/types/pose';
import { solvePose } from '@/lib/ar/pose/poseSolver';

function createLandmarks(): NormalizedLandmark[] {
  return Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));
}

describe('poseSolver', () => {
  it('랜드마크가 충분하지 않으면 null을 반환해야 한다', () => {
    expect(solvePose([])).toBeNull();
  });

  it('normalized landmark만으로도 PoseRig를 생성해야 한다', () => {
    const landmarks = createLandmarks();
    landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.42, y: 0.32, z: 0, visibility: 1 };
    landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.58, y: 0.32, z: 0, visibility: 1 };
    landmarks[LANDMARK.LEFT_ELBOW] = { x: 0.3, y: 0.46, z: 0, visibility: 1 };
    landmarks[LANDMARK.RIGHT_ELBOW] = { x: 0.7, y: 0.46, z: 0, visibility: 1 };
    landmarks[LANDMARK.LEFT_WRIST] = { x: 0.22, y: 0.58, z: 0, visibility: 1 };
    landmarks[LANDMARK.RIGHT_WRIST] = { x: 0.78, y: 0.58, z: 0, visibility: 1 };
    landmarks[LANDMARK.LEFT_HIP] = { x: 0.46, y: 0.58, z: 0, visibility: 1 };
    landmarks[LANDMARK.RIGHT_HIP] = { x: 0.54, y: 0.58, z: 0, visibility: 1 };
    landmarks[LANDMARK.LEFT_KNEE] = { x: 0.44, y: 0.78, z: 0, visibility: 1 };
    landmarks[LANDMARK.RIGHT_KNEE] = { x: 0.56, y: 0.78, z: 0, visibility: 1 };
    landmarks[LANDMARK.LEFT_ANKLE] = { x: 0.43, y: 0.94, z: 0, visibility: 1 };
    landmarks[LANDMARK.RIGHT_ANKLE] = { x: 0.57, y: 0.94, z: 0, visibility: 1 };

    const poseRig = solvePose(landmarks);

    expect(poseRig).not.toBeNull();
    expect(poseRig?.leftUpperArm.z).not.toBe(0);
    expect(poseRig?.rightUpperArm.z).not.toBe(0);
    expect(poseRig?.hips.position.x).toBeCloseTo(0.5);
    expect(poseRig?.hips.position.y).toBeCloseTo(0.58);
  });

  it('world landmark가 있으면 world 좌표계를 우선 사용해야 한다', () => {
    const landmarks = createLandmarks();
    const worldLandmarks = createLandmarks();

    landmarks[LANDMARK.LEFT_HIP] = { x: 0.4, y: 0.6, z: 0, visibility: 1 };
    landmarks[LANDMARK.RIGHT_HIP] = { x: 0.6, y: 0.6, z: 0, visibility: 1 };

    worldLandmarks[LANDMARK.LEFT_SHOULDER] = { x: 0, y: 0, z: 0, visibility: 1 };
    worldLandmarks[LANDMARK.LEFT_ELBOW] = { x: -0.2, y: 0.1, z: -0.35, visibility: 1 };
    worldLandmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0, y: 0, z: 0, visibility: 1 };
    worldLandmarks[LANDMARK.RIGHT_ELBOW] = { x: 0.2, y: 0.1, z: -0.35, visibility: 1 };
    worldLandmarks[LANDMARK.LEFT_HIP] = { x: -0.08, y: -0.35, z: 0, visibility: 1 };
    worldLandmarks[LANDMARK.RIGHT_HIP] = { x: 0.08, y: -0.35, z: 0, visibility: 1 };
    worldLandmarks[LANDMARK.LEFT_KNEE] = { x: -0.08, y: -0.7, z: 0, visibility: 1 };
    worldLandmarks[LANDMARK.RIGHT_KNEE] = { x: 0.08, y: -0.7, z: 0, visibility: 1 };
    worldLandmarks[LANDMARK.LEFT_ANKLE] = { x: -0.08, y: -1, z: 0, visibility: 1 };
    worldLandmarks[LANDMARK.RIGHT_ANKLE] = { x: 0.08, y: -1, z: 0, visibility: 1 };

    const poseRig = solvePose(landmarks, worldLandmarks);

    expect(poseRig).not.toBeNull();
    expect(Math.abs(poseRig?.leftUpperArm.z ?? 0)).toBeGreaterThan(0.1);
    expect(Math.abs(poseRig?.rightUpperArm.z ?? 0)).toBeGreaterThan(0.1);
    expect(poseRig?.hips.position.x).toBeCloseTo(0.5);
  });
});
