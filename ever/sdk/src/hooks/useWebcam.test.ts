import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useWebcam } from "./useWebcam";

describe("useWebcam", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(HTMLMediaElement.prototype, "play", {
      configurable: true,
      value: vi.fn().mockResolvedValue(undefined),
    });
    Object.defineProperty(HTMLMediaElement.prototype, "pause", {
      configurable: true,
      value: vi.fn(),
    });
  });

  it("mockMode에서는 카메라 없이 ready 상태가 된다", async () => {
    const { result } = renderHook(() => useWebcam({ mockMode: true }));

    await vi.waitFor(() => {
      expect(result.current.isReady).toBe(true);
      expect(result.current.error).toBeNull();
      expect(result.current.videoRef.current).not.toBeNull();
    });
  });

  it("getUserMedia 성공 시 스트림을 비디오에 연결한다", async () => {
    const trackStop = vi.fn();
    const stream = {
      getTracks: () => [{ stop: trackStop }],
    } as unknown as MediaStream;

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue(stream),
      },
    });

    const { result } = renderHook(() => useWebcam());

    await vi.waitFor(() => {
      expect(result.current.isReady).toBe(true);
      expect(result.current.videoRef.current?.srcObject).toBe(stream);
    });

    act(() => {
      result.current.stop();
    });

    expect(trackStop).toHaveBeenCalled();
  });

  it("지원하지 않는 환경에서는 에러를 반환한다", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: undefined,
    });

    const { result } = renderHook(() => useWebcam());

    await vi.waitFor(() => {
      expect(result.current.isReady).toBe(false);
      expect(result.current.error).toBe("This browser does not support camera access.");
    });
  });
});
