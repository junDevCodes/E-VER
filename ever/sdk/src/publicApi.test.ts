import { describe, expect, it } from "vitest";

import {
  EverClient,
  EverFittingScene,
  EverTrackedGarment,
  resolvePoseTrackingConfidence,
  useBodyPresetSelection,
  useEverFitting,
  useEverGeneration,
} from "./index";

describe("public API", () => {
  it("외부 프로젝트에서 사용하는 고수준 export를 제공한다", () => {
    expect(typeof EverClient).toBe("function");
    expect(typeof EverFittingScene).toBe("function");
    expect(typeof EverTrackedGarment).toBe("function");
    expect(typeof useEverGeneration).toBe("function");
    expect(typeof useEverFitting).toBe("function");
    expect(typeof useBodyPresetSelection).toBe("function");
    expect(typeof resolvePoseTrackingConfidence).toBe("function");
  });
});
