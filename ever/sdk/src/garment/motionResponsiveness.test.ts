import { describe, expect, it } from "vitest";
import * as THREE from "three";

import { resolveAdaptiveSlerpFactor } from "./poseApplication";
import { resolveAdaptiveBlendFactor } from "./trackedGarmentMotion";

describe("motion responsiveness", () => {
  it("빠른 각도 변화일수록 본 slerp 계수가 커져야 한다", () => {
    const slowFactor = resolveAdaptiveSlerpFactor(1 / 60, THREE.MathUtils.degToRad(1));
    const fastFactor = resolveAdaptiveSlerpFactor(1 / 60, THREE.MathUtils.degToRad(28));

    expect(fastFactor).toBeGreaterThan(slowFactor);
    expect(fastFactor).toBeLessThanOrEqual(1);
  });

  it("빠른 이동일수록 루트 blend 계수가 커져야 한다", () => {
    const slowFactor = resolveAdaptiveBlendFactor(0.35, 0.85, 0.01, 0.02, 0.18, 1 / 60);
    const fastFactor = resolveAdaptiveBlendFactor(0.35, 0.85, 0.24, 0.02, 0.18, 1 / 60);

    expect(fastFactor).toBeGreaterThan(slowFactor);
    expect(fastFactor).toBeLessThanOrEqual(1);
  });
});
