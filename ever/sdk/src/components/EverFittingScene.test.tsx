import { render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";

import { EverFittingScene } from "./EverFittingScene";

const useEverFittingMock = vi.fn();
const trackedGarmentMock = vi.fn();

vi.mock("@react-three/drei", () => ({
  OrthographicCamera: () => <div data-testid="orthographic-camera" />,
  Stats: () => <div data-testid="scene-stats" />,
}));

vi.mock("./EverCanvas", () => ({
  EverCanvas: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="ever-canvas">{children}</div>
  ),
}));

vi.mock("./WebcamPlaneBackground", () => ({
  WebcamPlaneBackground: () => <div data-testid="webcam-background" />,
}));

vi.mock("./EverTrackedGarment", () => ({
  EverTrackedGarment: (props: {
    url: string;
    onLoadStateChange?: (state: { loaded: boolean; error: string | null }) => void;
  }) => {
    trackedGarmentMock(props);

    useEffect(() => {
      props.onLoadStateChange?.({ loaded: true, error: null });
    }, [props]);

    return <div data-testid="tracked-garment">{props.url}</div>;
  },
}));

vi.mock("../hooks/useEverFitting", () => ({
  useEverFitting: (...args: unknown[]) => useEverFittingMock(...args),
}));

describe("EverFittingScene", () => {
  beforeEach(() => {
    trackedGarmentMock.mockReset();
    useEverFittingMock.mockReset();
    useEverFittingMock.mockReturnValue({
      videoRef: { current: null },
      webcamReady: true,
      webcamError: null,
      startWebcam: vi.fn(),
      stopWebcam: vi.fn(),
      isTrackerReady: true,
      landmarks: null,
      worldLandmarks: null,
      poseRig: null,
      confidence: 0.92,
      fps: 28,
      isTracking: true,
      drawLandmarks: vi.fn(),
      silhouetteWidths: null,
      poseFrameWidth: 1280,
      poseFrameHeight: 720,
      detectedPersonCount: 1,
      lockedPersonId: "pose-0",
      trackingQuality: { level: "good", reasons: [], updatedAt: Date.now() },
      config: { referenceHeightCm: 170, weightKg: null, stableFrameCount: 15, motionThreshold: 0.015 },
      measurements: null,
      sizeRecommendation: null,
      garmentScale: null,
      finalGarmentScale: {
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        sleeveScale: 1,
        fitEaseScale: 1.02,
      },
      bodyMorphResult: null,
      isMeasuring: false,
      canMeasure: true,
      startMeasurement: vi.fn(),
      updateConfig: vi.fn(),
      bodyPresetSelection: null,
      bodyPresetLoading: false,
      bodyPresetError: null,
    });
  });

  it("runtime state callback을 전달하고 garment를 렌더링한다", async () => {
    const onRuntimeStateChange = vi.fn();
    const onGarmentLoadStateChange = vi.fn();

    render(
      <EverFittingScene
        garmentUrl="/models/top.glb"
        onRuntimeStateChange={onRuntimeStateChange}
        onGarmentLoadStateChange={onGarmentLoadStateChange}
        showStats
        showWebcamBackground
      />,
    );

    expect(screen.getByTestId("ever-canvas")).toBeTruthy();
    expect(screen.getByTestId("tracked-garment").textContent).toContain("/models/top.glb");
    expect(screen.getByTestId("scene-stats")).toBeTruthy();
    expect(screen.getByTestId("webcam-background")).toBeTruthy();

    await waitFor(() => {
      expect(onRuntimeStateChange).toHaveBeenCalledTimes(1);
      expect(onRuntimeStateChange.mock.calls[0]?.[0]?.finalGarmentScale).toEqual({
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        sleeveScale: 1,
        fitEaseScale: 1.02,
      });
      expect(onGarmentLoadStateChange).toHaveBeenCalledWith({
        loaded: true,
        error: null,
      });
    });
  });

  it("garmentUrl이 없으면 의류 렌더링을 생략한다", () => {
    render(<EverFittingScene garmentUrl={null} showWebcamBackground={false} />);

    expect(screen.queryByTestId("tracked-garment")).toBeNull();
    expect(screen.queryByTestId("webcam-background")).toBeNull();
    expect(trackedGarmentMock).not.toHaveBeenCalled();
  });
});
