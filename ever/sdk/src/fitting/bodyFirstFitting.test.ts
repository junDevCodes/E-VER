import { describe, expect, it } from "vitest";

import {
  computeBodyFirstFitting,
  deriveBodyMorphResult,
} from "./bodyFirstFitting";
import type { BodyPresetSelection } from "../types/bodyPreset";
import type { BodyMeasurements, GarmentScaleParams } from "../types/measurement";

function createPresetSelection(
  overrides: Partial<BodyPresetSelection> = {},
): BodyPresetSelection {
  return {
    id: "preset-1",
    presetId: "male_l_broad_full",
    label: "남성 L",
    modelUrl: "/assets/body-presets/body_male_l_broad_full.vrm",
    gender: "male",
    source: "match",
    taxonomy: {
      sizeBand: "L",
      upperBodySilhouette: "broad",
      torsoOrPelvisProfile: "full",
    },
    metrics: {
      heightCm: 179,
      chestCm: 100,
      waistCm: 88,
      hipCm: 102,
      shoulderWidthCm: 47.5,
      armLengthCm: 62,
      inseamCm: 80,
      torsoLengthCm: 58.5,
      neckToHipCm: 76,
    },
    ...overrides,
  };
}

describe("bodyFirstFitting", () => {
  it("preset anchor와 residual morph를 합쳐 최종 garment scale을 계산해야 한다", () => {
    const measurements: BodyMeasurements = {
      heightCm: 182,
      shoulderWidthCm: 49,
      chestCircumferenceCm: 104,
      waistCircumferenceCm: 91,
      hipWidthCm: 36,
      armLengthCm: 64,
      legLengthCm: 82,
      torsoLengthCm: 60,
    };
    const result = computeBodyFirstFitting({
      measurements,
      measurementScale: {
        scaleX: 1.2,
        scaleY: 1.08,
        scaleZ: 1.16,
        sleeveScale: 1.1,
        fitEaseScale: 1.04,
      },
      presetSelection: createPresetSelection(),
      fitType: "oversize",
      garmentScaleHint: 1.06,
    });

    expect(result.morph).not.toBeNull();
    expect(result.morph?.chestScale).toBeGreaterThan(1);
    expect(result.morph?.waistScale).toBeGreaterThan(1);
    expect(result.scale.scaleX).toBeGreaterThan(1.15);
    expect(result.scale.scaleZ).toBeGreaterThan(1.2);
    expect(result.scale.sleeveScale).toBeGreaterThan(1.05);
    expect(result.scale.fitEaseScale).toBeGreaterThan(1.03);
  });

  it("preset metadata가 없으면 measurement scale을 fallback으로 사용해야 한다", () => {
    const measurementScale: GarmentScaleParams = {
      scaleX: 1.12,
      scaleY: 1.04,
      scaleZ: 1.09,
      sleeveScale: 1.03,
      fitEaseScale: 1.05,
    };
    const result = computeBodyFirstFitting({
      measurements: null,
      measurementScale,
      presetSelection: createPresetSelection({
        source: "fallback",
        metrics: {
          heightCm: null,
          chestCm: null,
          waistCm: null,
          hipCm: null,
          shoulderWidthCm: null,
          armLengthCm: null,
          inseamCm: null,
          torsoLengthCm: null,
          neckToHipCm: null,
        },
      }),
      fitType: "slim",
      garmentScaleHint: 1.1,
    });

    expect(result.morph).toBeNull();
    expect(result.scale.scaleX).toBeCloseTo(1.1704, 4);
    expect(result.scale.scaleY).toBeCloseTo(1.0226, 4);
    expect(result.scale.scaleZ).toBeCloseTo(1.199, 4);
    expect(result.scale.sleeveScale).toBeCloseTo(1.0661, 4);
    expect(result.scale.fitEaseScale).toBeCloseTo(1.1435, 4);
  });

  it("hip morph는 waist/profile proxy를 사용하더라도 안정적으로 계산되어야 한다", () => {
    const measurements: BodyMeasurements = {
      heightCm: 168,
      shoulderWidthCm: 41,
      chestCircumferenceCm: 88,
      waistCircumferenceCm: 71,
      hipWidthCm: 31,
      armLengthCm: 56,
      legLengthCm: 76,
      torsoLengthCm: 54,
    };
    const fullMorph = deriveBodyMorphResult(
      measurements,
      createPresetSelection(),
    );
    const taperedMorph = deriveBodyMorphResult(
      measurements,
      createPresetSelection({
        taxonomy: {
          sizeBand: "M",
          upperBodySilhouette: "balanced",
          torsoOrPelvisProfile: "tapered",
        },
      }),
    );

    expect(fullMorph.hipScale).toBeGreaterThan(taperedMorph.hipScale);
    expect(fullMorph.hipScale).toBeGreaterThan(0.95);
    expect(taperedMorph.hipScale).toBeLessThan(1.02);
  });
});
