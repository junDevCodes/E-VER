import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const mockLandmarks = Array.from({ length: 33 }, () => ({
  x: 0.5,
  y: 0.5,
  z: 0,
  visibility: 1,
}));
mockLandmarks[0] = { x: 0.5, y: 0.2, z: 0, visibility: 1 };
mockLandmarks[2] = { x: 0.48, y: 0.24, z: 0, visibility: 1 };
mockLandmarks[11] = { x: 0.42, y: 0.36, z: 0, visibility: 1 };
mockLandmarks[12] = { x: 0.58, y: 0.36, z: 0, visibility: 1 };
mockLandmarks[13] = { x: 0.38, y: 0.5, z: 0, visibility: 1 };
mockLandmarks[14] = { x: 0.62, y: 0.5, z: 0, visibility: 1 };
mockLandmarks[15] = { x: 0.34, y: 0.66, z: 0, visibility: 1 };
mockLandmarks[16] = { x: 0.66, y: 0.66, z: 0, visibility: 1 };
mockLandmarks[23] = { x: 0.45, y: 0.58, z: 0, visibility: 1 };
mockLandmarks[24] = { x: 0.55, y: 0.58, z: 0, visibility: 1 };
mockLandmarks[25] = { x: 0.45, y: 0.73, z: 0, visibility: 1 };
mockLandmarks[26] = { x: 0.55, y: 0.73, z: 0, visibility: 1 };
mockLandmarks[27] = { x: 0.45, y: 0.92, z: 0, visibility: 1 };
mockLandmarks[28] = { x: 0.55, y: 0.92, z: 0, visibility: 1 };

// Store 모킹
const mockSetFitResult = vi.fn();
vi.mock("../store/useEverStore", () => ({
  useEverStore: () => ({
    landmarks: mockLandmarks,
    setFitResult: mockSetFitResult,
  }),
}));

import { useBodyMeasurer } from "./useBodyMeasurer";

describe("useBodyMeasurer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockSetFitResult.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("초기 dimensions는 null이다", () => {
    const { result } = renderHook(() => useBodyMeasurer());
    expect(result.current.dimensions).toBeNull();
  });

  it("1초 후 dimensions가 설정된다", () => {
    const { result } = renderHook(() => useBodyMeasurer());

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.dimensions).toEqual({
      shoulder: expect.any(Number),
      chest: expect.any(Number),
      waist: expect.any(Number),
    });
  });

  it("인터벌에서 setFitResult를 호출한다", () => {
    renderHook(() => useBodyMeasurer());

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(mockSetFitResult).toHaveBeenCalledWith({
      type: expect.stringMatching(/slim|regular|oversize/),
      suitability: expect.any(Number),
    });
  });

  it("언마운트 시 인터벌이 클리어된다", () => {
    const { unmount } = renderHook(() => useBodyMeasurer());

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    const callCountBefore = mockSetFitResult.mock.calls.length;
    unmount();

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    // 언마운트 후 추가 호출이 없어야 한다
    expect(mockSetFitResult.mock.calls.length).toBe(callCountBefore);
  });
});
