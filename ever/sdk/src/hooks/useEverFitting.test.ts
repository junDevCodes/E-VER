import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useEverFitting } from "./useEverFitting";

const useWebcamMock = vi.fn();
const usePoseTrackerMock = vi.fn();
const useMeasurementMock = vi.fn();
const useBodyPresetSelectionMock = vi.fn();

vi.mock("./useWebcam", () => ({
  useWebcam: (...args: unknown[]) => useWebcamMock(...args),
}));

vi.mock("./usePoseTracker", () => ({
  usePoseTracker: (...args: unknown[]) => usePoseTrackerMock(...args),
}));

vi.mock("./useMeasurement", () => ({
  useMeasurement: (...args: unknown[]) => useMeasurementMock(...args),
}));

vi.mock("./useBodyPresetSelection", () => ({
  useBodyPresetSelection: (...args: unknown[]) => useBodyPresetSelectionMock(...args),
}));

describe("useEverFitting", () => {
  beforeEach(() => {
    useWebcamMock.mockReset();
    usePoseTrackerMock.mockReset();
    useMeasurementMock.mockReset();
    useBodyPresetSelectionMock.mockReset();

    useWebcamMock.mockReturnValue({
      videoRef: { current: null },
      isReady: true,
      error: null,
      start: vi.fn(),
      stop: vi.fn(),
    });
    usePoseTrackerMock.mockReturnValue({
      isTrackerReady: true,
      landmarks: null,
      worldLandmarks: null,
      poseRig: null,
      confidence: 0.95,
      fps: 30,
      isTracking: true,
      drawLandmarks: vi.fn(),
      silhouetteWidths: null,
      poseFrameWidth: 1280,
      poseFrameHeight: 720,
      detectedPersonCount: 1,
      lockedPersonId: "pose-0",
      trackingQuality: { level: "good", reasons: [], updatedAt: Date.now() },
    });
    useMeasurementMock.mockReturnValue({
      config: {
        referenceHeightCm: 170,
        weightKg: null,
        stableFrameCount: 15,
        motionThreshold: 0.015,
      },
      measurements: {
        heightCm: 182,
        shoulderWidthCm: 49,
        chestCircumferenceCm: 104,
        waistCircumferenceCm: 91,
        hipWidthCm: 36,
        armLengthCm: 64,
        legLengthCm: 82,
        torsoLengthCm: 60,
      },
      sizeRecommendation: null,
      garmentScale: {
        scaleX: 1.2,
        scaleY: 1.08,
        scaleZ: 1.16,
        sleeveScale: 1.1,
        fitEaseScale: 1.04,
      },
      isMeasuring: false,
      measure: vi.fn(),
      startMeasurement: vi.fn(),
      updateConfig: vi.fn(),
    });
    useBodyPresetSelectionMock.mockReturnValue({
      selection: {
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
      },
      loading: false,
      error: null,
    });
  });

  it("최종 보정 garment scale을 반환한다", () => {
    const { result } = renderHook(() =>
      useEverFitting({
        fitType: "oversize",
        garmentScaleHint: 1.06,
      }),
    );

    expect(result.current.finalGarmentScale.scaleX).toBeGreaterThan(1.15);
    expect(result.current.finalGarmentScale.scaleZ).toBeGreaterThan(1.2);
    expect(result.current.bodyMorphResult?.chestScale).toBeGreaterThan(1);
  });
});
