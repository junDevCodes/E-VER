import { describe, expect, it } from "vitest";

import { LANDMARK, type PoseLandmarkLike } from "../types/pose";
import { stabilizeTorsoLandmarks } from "./torsoLandmarkStability";

function createLandmarks(): PoseLandmarkLike[] {
  return Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.95,
  }));
}

function createStableTorsoLandmarks(): PoseLandmarkLike[] {
  const landmarks = createLandmarks();

  landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.42, y: 0.32, z: 0, visibility: 0.95 };
  landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.58, y: 0.32, z: 0, visibility: 0.95 };
  landmarks[LANDMARK.LEFT_HIP] = { x: 0.45, y: 0.6, z: 0, visibility: 0.92 };
  landmarks[LANDMARK.RIGHT_HIP] = { x: 0.55, y: 0.6, z: 0, visibility: 0.92 };

  return landmarks;
}

describe("torsoLandmarkStability", () => {
  it("골반 visibility가 무너지면 이전 안정 torso를 현재 어깨 기준으로 재투영해야 한다", () => {
    const previousStable = createStableTorsoLandmarks();
    const current = createStableTorsoLandmarks();

    current[LANDMARK.LEFT_SHOULDER] = { x: 0.44, y: 0.34, z: 0, visibility: 0.95 };
    current[LANDMARK.RIGHT_SHOULDER] = { x: 0.6, y: 0.34, z: 0, visibility: 0.95 };
    current[LANDMARK.LEFT_HIP] = { x: 0.36, y: 0.84, z: 0, visibility: 0.08 };
    current[LANDMARK.RIGHT_HIP] = { x: 0.68, y: 0.86, z: 0, visibility: 0.05 };

    const stabilized = stabilizeTorsoLandmarks(current, previousStable);

    expect(stabilized[LANDMARK.LEFT_HIP].x).toBeCloseTo(0.47, 6);
    expect(stabilized[LANDMARK.RIGHT_HIP].x).toBeCloseTo(0.57, 6);
    expect(stabilized[LANDMARK.LEFT_HIP].y).toBeCloseTo(0.62, 6);
    expect(stabilized[LANDMARK.RIGHT_HIP].y).toBeCloseTo(0.62, 6);
    expect(stabilized[LANDMARK.LEFT_HIP].visibility).toBeGreaterThanOrEqual(0.55);
    expect(stabilized[LANDMARK.RIGHT_HIP].visibility).toBeGreaterThanOrEqual(0.55);
  });

  it("골반 점프가 torso 기준에서 과도하면 이전 안정 값 쪽으로 되돌려야 한다", () => {
    const previousStable = createStableTorsoLandmarks();
    const current = createStableTorsoLandmarks();

    current[LANDMARK.LEFT_SHOULDER] = { x: 0.43, y: 0.33, z: 0, visibility: 0.95 };
    current[LANDMARK.RIGHT_SHOULDER] = { x: 0.59, y: 0.33, z: 0, visibility: 0.95 };
    current[LANDMARK.LEFT_HIP] = { x: 0.34, y: 0.72, z: 0, visibility: 0.9 };
    current[LANDMARK.RIGHT_HIP] = { x: 0.7, y: 0.73, z: 0, visibility: 0.9 };

    const stabilized = stabilizeTorsoLandmarks(current, previousStable);

    expect(stabilized[LANDMARK.LEFT_HIP].x).toBeGreaterThan(0.34);
    expect(stabilized[LANDMARK.RIGHT_HIP].x).toBeLessThan(0.7);
    expect(stabilized[LANDMARK.LEFT_HIP].y).toBeLessThan(0.72);
    expect(stabilized[LANDMARK.RIGHT_HIP].y).toBeLessThan(0.73);
  });

  it("어깨가 내려가도 visible hip가 안정적이면 현재 torso를 그대로 신뢰해야 한다", () => {
    const previousStable = createStableTorsoLandmarks();
    const current = createStableTorsoLandmarks();

    current[LANDMARK.LEFT_SHOULDER] = { x: 0.42, y: 0.39, z: 0, visibility: 0.95 };
    current[LANDMARK.RIGHT_SHOULDER] = { x: 0.58, y: 0.39, z: 0, visibility: 0.95 };
    current[LANDMARK.LEFT_HIP] = { x: 0.45, y: 0.6, z: 0, visibility: 0.92 };
    current[LANDMARK.RIGHT_HIP] = { x: 0.55, y: 0.6, z: 0, visibility: 0.92 };

    const stabilized = stabilizeTorsoLandmarks(current, previousStable);

    expect(stabilized[LANDMARK.LEFT_HIP].x).toBeCloseTo(current[LANDMARK.LEFT_HIP].x, 6);
    expect(stabilized[LANDMARK.RIGHT_HIP].x).toBeCloseTo(current[LANDMARK.RIGHT_HIP].x, 6);
    expect(stabilized[LANDMARK.LEFT_HIP].y).toBeCloseTo(current[LANDMARK.LEFT_HIP].y, 6);
    expect(stabilized[LANDMARK.RIGHT_HIP].y).toBeCloseTo(current[LANDMARK.RIGHT_HIP].y, 6);
  });
});
