import { describe, expect, it } from "vitest";

import { LANDMARK, type PoseLandmarkLike } from "../types/pose";
import { resolvePoseTrackingConfidence } from "./trackingConfidence";

function createLandmarks(
  overrides: Partial<Record<number, number>>,
): PoseLandmarkLike[] {
  return Array.from({ length: 33 }, (_, index) => ({
    x: (index % 5) * 0.1,
    y: Math.floor(index / 5) * 0.1,
    z: 0,
    visibility: overrides[index] ?? 0.02,
  }));
}

function resolveNaiveVisibilityMean(landmarks: PoseLandmarkLike[]): number {
  return (
    landmarks.reduce((sum, landmark) => sum + (landmark.visibility ?? 0), 0) /
    landmarks.length
  );
}

describe("resolvePoseTrackingConfidence", () => {
  it("전신 visibility 평균이 낮아도 상체 핵심 관절이 안정적이면 tracking confidence를 유지해야 한다", () => {
    const landmarks = createLandmarks({
      [LANDMARK.LEFT_SHOULDER]: 0.95,
      [LANDMARK.RIGHT_SHOULDER]: 0.94,
      [LANDMARK.LEFT_HIP]: 0.42,
      [LANDMARK.RIGHT_HIP]: 0.4,
      [LANDMARK.LEFT_ELBOW]: 0.88,
      [LANDMARK.RIGHT_ELBOW]: 0.86,
      [LANDMARK.LEFT_WRIST]: 0.82,
      [LANDMARK.RIGHT_WRIST]: 0.8,
      [LANDMARK.NOSE]: 0.9,
      [LANDMARK.LEFT_EAR]: 0.84,
      [LANDMARK.RIGHT_EAR]: 0.83,
    });

    expect(resolveNaiveVisibilityMean(landmarks)).toBeLessThan(0.35);
    expect(resolvePoseTrackingConfidence(landmarks)).toBeGreaterThan(0.7);
  });

  it("한쪽 어깨만 보이는 수준이면 과신하지 않아야 한다", () => {
    const landmarks = createLandmarks({
      [LANDMARK.LEFT_SHOULDER]: 0.92,
      [LANDMARK.NOSE]: 0.9,
      [LANDMARK.LEFT_EAR]: 0.88,
    });

    expect(resolvePoseTrackingConfidence(landmarks)).toBeLessThan(0.35);
  });

  it("측면 회전으로 반대편 visibility가 떨어져도 상체 추적 confidence를 유지해야 한다", () => {
    const landmarks = createLandmarks({
      [LANDMARK.LEFT_SHOULDER]: 0.93,
      [LANDMARK.RIGHT_SHOULDER]: 0.29,
      [LANDMARK.LEFT_HIP]: 0.72,
      [LANDMARK.RIGHT_HIP]: 0.18,
      [LANDMARK.LEFT_ELBOW]: 0.88,
      [LANDMARK.RIGHT_ELBOW]: 0.24,
      [LANDMARK.LEFT_WRIST]: 0.79,
      [LANDMARK.RIGHT_WRIST]: 0.19,
      [LANDMARK.NOSE]: 0.86,
      [LANDMARK.LEFT_EAR]: 0.78,
    });

    expect(resolvePoseTrackingConfidence(landmarks)).toBeGreaterThan(0.5);
  });
});
