import { describe, expect, it } from "vitest";

import { measureBody } from "./scaleCalculator";

function createLandmarks() {
  const landmarks = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  landmarks[0] = { x: 0.5, y: 0.2, z: 0, visibility: 1 };
  landmarks[2] = { x: 0.48, y: 0.24, z: 0, visibility: 1 };
  landmarks[11] = { x: 0.42, y: 0.36, z: 0, visibility: 1 };
  landmarks[12] = { x: 0.58, y: 0.36, z: 0, visibility: 1 };
  landmarks[13] = { x: 0.38, y: 0.5, z: 0, visibility: 1 };
  landmarks[14] = { x: 0.62, y: 0.5, z: 0, visibility: 1 };
  landmarks[15] = { x: 0.34, y: 0.66, z: 0, visibility: 1 };
  landmarks[16] = { x: 0.66, y: 0.66, z: 0, visibility: 1 };
  landmarks[23] = { x: 0.45, y: 0.58, z: 0, visibility: 1 };
  landmarks[24] = { x: 0.55, y: 0.58, z: 0, visibility: 1 };
  landmarks[25] = { x: 0.45, y: 0.73, z: 0, visibility: 1 };
  landmarks[26] = { x: 0.55, y: 0.73, z: 0, visibility: 1 };
  landmarks[27] = { x: 0.45, y: 0.92, z: 0, visibility: 1 };
  landmarks[28] = { x: 0.55, y: 0.92, z: 0, visibility: 1 };

  return landmarks;
}

describe("measureBody", () => {
  it("랜드마크 기반 치수를 계산한다", () => {
    const result = measureBody(createLandmarks(), 170);

    expect(result.heightCm).toBe(170);
    expect(result.shoulderWidthCm).not.toBeNull();
    expect(result.chestCircumferenceCm).not.toBeNull();
    expect(result.waistCircumferenceCm).not.toBeNull();
    expect(result.measurementMethod).toBe("keypoint");
    expect(result.confidenceScore).toBeGreaterThan(0);
  });
});
