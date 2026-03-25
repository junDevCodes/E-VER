import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

// Store 모킹
const mockSetFitResult = vi.fn();
vi.mock("../store/useEverStore", () => ({
  useEverStore: () => ({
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
      shoulder: 45,
      chest: 100,
      waist: 80,
    });
  });

  it("인터벌에서 setFitResult를 호출한다", () => {
    renderHook(() => useBodyMeasurer());

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(mockSetFitResult).toHaveBeenCalledWith({
      type: "regular",
      suitability: 85,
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
