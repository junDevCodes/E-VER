import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { PoseLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";

// Store 모킹
const mockSetLandmarks = vi.fn();
vi.mock("../store/useEverStore", () => ({
  useEverStore: () => ({
    isWebcamActive: false,
    setLandmarks: mockSetLandmarks,
  }),
}));

import { usePoseTracker } from "./usePoseTracker";

describe("usePoseTracker", () => {
  const mockClose = vi.fn();
  const mockLandmarker = { close: mockClose, detectForVideo: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();

    (FilesetResolver.forVisionTasks as ReturnType<typeof vi.fn>).mockResolvedValue({});
    (PoseLandmarker.createFromOptions as ReturnType<typeof vi.fn>).mockResolvedValue(
      mockLandmarker,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("초기 isTrackerReady는 false이다", () => {
    const videoRef = { current: null };
    const { result } = renderHook(() => usePoseTracker(videoRef));
    expect(result.current.isTrackerReady).toBe(false);
  });

  it("FilesetResolver와 PoseLandmarker를 초기화한다", async () => {
    const videoRef = { current: null };
    renderHook(() => usePoseTracker(videoRef));

    // waitFor로 비동기 초기화 완료 대기
    await vi.waitFor(() => {
      expect(FilesetResolver.forVisionTasks).toHaveBeenCalled();
      expect(PoseLandmarker.createFromOptions).toHaveBeenCalled();
    });
  });

  it("초기화 실패 시 크래시하지 않는다", async () => {
    (FilesetResolver.forVisionTasks as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("WASM load failed"),
    );

    const videoRef = { current: null };
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    renderHook(() => usePoseTracker(videoRef));

    await vi.waitFor(() => {
      expect(consoleError).toHaveBeenCalled();
    });

    consoleError.mockRestore();
  });

  it("언마운트 시 landmarker를 닫는다", async () => {
    const videoRef = { current: null };
    const { unmount } = renderHook(() => usePoseTracker(videoRef));

    await vi.waitFor(() => {
      expect(PoseLandmarker.createFromOptions).toHaveBeenCalled();
    });

    unmount();
    expect(mockClose).toHaveBeenCalled();
  });
});
