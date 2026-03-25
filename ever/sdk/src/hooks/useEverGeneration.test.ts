import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

// EverClient 모킹 — vi.hoisted()로 호이스팅 보장
const {
  mockMatchBodyPreset,
  mockCreateGarment,
  mockUploadGarmentImage,
  mockGenerateGarment3D,
  mockWaitForGarmentModel,
  mockPickGarmentModelUrl,
} = vi.hoisted(() => ({
  mockMatchBodyPreset: vi.fn(),
  mockCreateGarment: vi.fn(),
  mockUploadGarmentImage: vi.fn(),
  mockGenerateGarment3D: vi.fn(),
  mockWaitForGarmentModel: vi.fn(),
  mockPickGarmentModelUrl: vi.fn(),
}));

vi.mock("../api/EverClient", () => ({
  EverClient: vi.fn().mockImplementation(() => ({
    matchBodyPreset: mockMatchBodyPreset,
    createGarment: mockCreateGarment,
    uploadGarmentImage: mockUploadGarmentImage,
    generateGarment3D: mockGenerateGarment3D,
    waitForGarmentModel: mockWaitForGarmentModel,
    pickGarmentModelUrl: mockPickGarmentModelUrl,
  })),
}));

import { useEverGeneration } from "./useEverGeneration";

describe("useEverGeneration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("초기 상태는 idle/null/null이다", () => {
    const { result } = renderHook(() => useEverGeneration());
    expect(result.current.status).toBe("idle");
    expect(result.current.resultUrl).toBeNull();
    expect(result.current.error).toBeNull();
  });

  describe("generateAvatar", () => {
    it("BodyPresetMatchRequest로 프리셋을 매칭하고 model_url을 반환한다", async () => {
      mockMatchBodyPreset.mockResolvedValue({
        model_url: "http://example.com/avatar.glb",
      });

      const { result } = renderHook(() => useEverGeneration());

      let url: string | undefined;
      await act(async () => {
        url = await result.current.generateAvatar({ gender: "male", height_cm: 175 });
      });

      expect(url).toBe("http://example.com/avatar.glb");
      expect(result.current.status).toBe("ready");
      expect(result.current.resultUrl).toBe("http://example.com/avatar.glb");
    });

    it("Blob 입력 시 기본 매칭 요청을 사용한다", async () => {
      mockMatchBodyPreset.mockResolvedValue({
        model_url: "http://example.com/default.glb",
      });

      const { result } = renderHook(() => useEverGeneration());
      const blob = new Blob(["photo"], { type: "image/png" });

      await act(async () => {
        await result.current.generateAvatar(blob);
      });

      expect(mockMatchBodyPreset).toHaveBeenCalledWith({ gender: "female" });
    });

    it("model_url이 없으면 error 상태가 된다", async () => {
      mockMatchBodyPreset.mockResolvedValue({ model_url: null });

      const { result } = renderHook(() => useEverGeneration());

      await act(async () => {
        await expect(result.current.generateAvatar({ gender: "male" })).rejects.toThrow();
      });

      expect(result.current.status).toBe("error");
      expect(result.current.error).toBeTruthy();
    });
  });

  describe("createGarment", () => {
    it("4단계 워크플로우를 순서대로 실행한다", async () => {
      mockCreateGarment.mockResolvedValue({ id: "g1" });
      mockUploadGarmentImage.mockResolvedValue([]);
      mockGenerateGarment3D.mockResolvedValue({});
      mockWaitForGarmentModel.mockResolvedValue({ model_url: "/model.glb", variants: [] });
      mockPickGarmentModelUrl.mockReturnValue("/model.glb");

      const { result } = renderHook(() => useEverGeneration());
      const frontBlob = new Blob(["front"], { type: "image/png" });

      let url: string | undefined;
      await act(async () => {
        url = await result.current.createGarment(
          { name: "Test", category: "top" },
          frontBlob,
        );
      });

      expect(url).toBe("/model.glb");
      expect(mockCreateGarment).toHaveBeenCalledTimes(1);
      expect(mockUploadGarmentImage).toHaveBeenCalledTimes(1);
      expect(mockGenerateGarment3D).toHaveBeenCalledTimes(1);
      expect(mockWaitForGarmentModel).toHaveBeenCalledTimes(1);
      expect(result.current.status).toBe("ready");
    });

    it("front+back 이미지를 모두 업로드한다", async () => {
      mockCreateGarment.mockResolvedValue({ id: "g1" });
      mockUploadGarmentImage.mockResolvedValue([]);
      mockGenerateGarment3D.mockResolvedValue({});
      mockWaitForGarmentModel.mockResolvedValue({ model_url: "/model.glb", variants: [] });
      mockPickGarmentModelUrl.mockReturnValue("/model.glb");

      const { result } = renderHook(() => useEverGeneration());
      const front = new Blob(["front"]);
      const back = new Blob(["back"]);

      await act(async () => {
        await result.current.createGarment({ name: "Test", category: "top" }, front, back);
      });

      expect(mockUploadGarmentImage).toHaveBeenCalledTimes(2);
    });

    it("model_url이 없으면 에러를 던진다", async () => {
      mockCreateGarment.mockResolvedValue({ id: "g1" });
      mockUploadGarmentImage.mockResolvedValue([]);
      mockGenerateGarment3D.mockResolvedValue({});
      mockWaitForGarmentModel.mockResolvedValue({ model_url: null, variants: [] });
      mockPickGarmentModelUrl.mockReturnValue(null);

      const { result } = renderHook(() => useEverGeneration());

      await act(async () => {
        await expect(
          result.current.createGarment({ name: "Test", category: "top" }, new Blob(["f"])),
        ).rejects.toThrow();
      });

      expect(result.current.status).toBe("error");
    });
  });

  describe("reset", () => {
    it("상태를 초기값으로 되돌린다", async () => {
      mockMatchBodyPreset.mockResolvedValue({ model_url: "http://x.com/a.glb" });

      const { result } = renderHook(() => useEverGeneration());

      await act(async () => {
        await result.current.generateAvatar({ gender: "male" });
      });

      expect(result.current.status).toBe("ready");

      act(() => {
        result.current.reset();
      });

      expect(result.current.status).toBe("idle");
      expect(result.current.resultUrl).toBeNull();
      expect(result.current.error).toBeNull();
    });
  });
});
