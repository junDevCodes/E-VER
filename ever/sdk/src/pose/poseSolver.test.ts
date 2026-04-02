import { describe, expect, it } from "vitest";

import { LANDMARK, type PoseLandmarkLike } from "../types/pose";
import { resolvePoseTrackingConfidence } from "./trackingConfidence";
import { canSolvePoseTorso, solvePose } from "./poseSolver";

function createTrackableLandmarks(): PoseLandmarkLike[] {
  return Array.from({ length: 33 }, (_, index) => ({
    x: (index % 5) * 0.1,
    y: Math.floor(index / 5) * 0.1,
    z: 0,
    visibility: 1,
  }));
}

function createSolvedPoseLandmarks(): PoseLandmarkLike[] {
  const landmarks = createTrackableLandmarks();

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

  return landmarks;
}

describe("poseSolver", () => {
  it("랜드마크가 충분하지 않으면 torso solving을 실패로 본다", () => {
    expect(canSolvePoseTorso([])).toBe(false);
    expect(solvePose([])).toBeNull();
  });

  it("토르소 축을 풀 수 있으면 PoseRig를 생성한다", () => {
    const landmarks = createSolvedPoseLandmarks();

    expect(canSolvePoseTorso(landmarks)).toBe(true);
    expect(solvePose(landmarks)).not.toBeNull();
  });

  it("tracking confidence가 남아 있어도 토르소를 못 풀면 null을 반환해야 한다", () => {
    const landmarks = createSolvedPoseLandmarks();

    landmarks[LANDMARK.RIGHT_SHOULDER] = {
      ...landmarks[LANDMARK.RIGHT_SHOULDER],
      visibility: 0.29,
    };
    landmarks[LANDMARK.RIGHT_HIP] = {
      ...landmarks[LANDMARK.RIGHT_HIP],
      visibility: 0.18,
    };
    landmarks[LANDMARK.LEFT_ELBOW] = {
      ...landmarks[LANDMARK.LEFT_ELBOW],
      visibility: 0.88,
    };
    landmarks[LANDMARK.RIGHT_ELBOW] = {
      ...landmarks[LANDMARK.RIGHT_ELBOW],
      visibility: 0.24,
    };
    landmarks[LANDMARK.LEFT_WRIST] = {
      ...landmarks[LANDMARK.LEFT_WRIST],
      visibility: 0.79,
    };
    landmarks[LANDMARK.RIGHT_WRIST] = {
      ...landmarks[LANDMARK.RIGHT_WRIST],
      visibility: 0.19,
    };
    landmarks[LANDMARK.NOSE] = { ...landmarks[LANDMARK.NOSE], visibility: 0.86 };
    landmarks[LANDMARK.LEFT_EAR] = { ...landmarks[LANDMARK.LEFT_EAR], visibility: 0.78 };

    expect(resolvePoseTrackingConfidence(landmarks)).toBeGreaterThan(0.5);
    expect(canSolvePoseTorso(landmarks)).toBe(false);
    expect(solvePose(landmarks)).toBeNull();
  });

  it("world landmark가 불안정해도 normalized torso를 풀 수 있으면 추적을 유지해야 한다", () => {
    const landmarks = createSolvedPoseLandmarks();
    const unstableWorldLandmarks = createSolvedPoseLandmarks();

    unstableWorldLandmarks[LANDMARK.RIGHT_HIP] = {
      ...unstableWorldLandmarks[LANDMARK.RIGHT_HIP],
      visibility: 0.18,
    };
    unstableWorldLandmarks[LANDMARK.RIGHT_SHOULDER] = {
      ...unstableWorldLandmarks[LANDMARK.RIGHT_SHOULDER],
      visibility: 0.25,
    };

    expect(canSolvePoseTorso(landmarks)).toBe(true);
    expect(canSolvePoseTorso(unstableWorldLandmarks, "world")).toBe(false);
    expect(solvePose(landmarks, unstableWorldLandmarks)).not.toBeNull();
  });
});
