import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { EverClient, type GarmentDetail, type GarmentVariant } from "./EverClient";

function mockFetchOk(body: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: true,
    status,
    json: () => Promise.resolve(body),
  });
}

function mockFetchError(body: unknown, status = 400) {
  return vi.fn().mockResolvedValue({
    ok: false,
    status,
    json: () => Promise.resolve(body),
  });
}

describe("EverClient", () => {
  let client: EverClient;
  const defaultVariant: GarmentVariant = {
    id: "variant-default",
    color: null,
    pattern: null,
    is_default: true,
    model_url: "/default.glb",
    size: null,
    fit_type: null,
    shoulder_width_cm: null,
    chest_cm: null,
    total_length_cm: null,
    waist_cm: null,
    hip_cm: null,
    sleeve_length_cm: null,
    inseam_cm: null,
    rise_cm: null,
    thigh_cm: null,
    hem_cm: null,
  };
  const alternateVariant: GarmentVariant = {
    ...defaultVariant,
    id: "variant-alt",
    is_default: false,
    model_url: "/v1.glb",
  };

  beforeEach(() => {
    client = new EverClient("http://localhost:8000/api/v1");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("constructor", () => {
    it("trailing slash를 제거한다", () => {
      const c = new EverClient("http://localhost:8000/api/v1/");
      expect(c.resolveAssetUrl("/test.glb")).toBe("http://localhost:8000/test.glb");
    });

    it("config 객체를 받을 수 있다", () => {
      const c = new EverClient({ baseUrl: "http://localhost:8000/api/v1" });
      expect(c.resolveAssetUrl("/test.glb")).toBe("http://localhost:8000/test.glb");
    });

    it("인수 없이 기본값으로 생성할 수 있다", () => {
      const c = new EverClient();
      expect(c).toBeInstanceOf(EverClient);
      expect(c.resolveAssetUrl("/test.glb")).toBe("http://localhost:8000/test.glb");
    });
  });

  describe("apiKey 모드", () => {
    let apiKeyClient: EverClient;

    beforeEach(() => {
      apiKeyClient = new EverClient({
        baseUrl: "http://localhost:8000/api/v1",
        apiKey: "test-api-key-123",
      });
    });

    it("요청에 X-API-Key 헤더를 자동 첨부한다", async () => {
      globalThis.fetch = mockFetchOk([]);
      await apiKeyClient.listBodyPresets();

      const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(init.headers.get("X-API-Key")).toBe("test-api-key-123");
    });

    it("경로를 /sdk/public/* 로 분기한다", async () => {
      globalThis.fetch = mockFetchOk([]);
      await apiKeyClient.listBodyPresets();

      const [url] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(url.toString()).toContain("/sdk/public/");
    });

    it("credentials를 omit으로 설정한다", async () => {
      globalThis.fetch = mockFetchOk([]);
      await apiKeyClient.listBodyPresets();

      const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(init.credentials).toBe("omit");
    });

    it("apiKey 미제공 시 기존 쿠키 인증을 유지한다", async () => {
      globalThis.fetch = mockFetchOk([]);
      await client.listBodyPresets();

      const [url, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(url.toString()).not.toContain("/sdk/public/");
      expect(init.credentials).toBe("include");
      expect(init.headers.has("X-API-Key")).toBe(false);
    });
  });

  describe("resolveAssetUrl", () => {
    it("null 입력은 null을 반환한다", () => {
      expect(client.resolveAssetUrl(null)).toBeNull();
    });

    it("빈 문자열은 null을 반환한다", () => {
      expect(client.resolveAssetUrl("")).toBeNull();
    });

    it("절대 URL은 그대로 반환한다", () => {
      expect(client.resolveAssetUrl("https://cdn.example.com/model.glb")).toBe(
        "https://cdn.example.com/model.glb",
      );
    });

    it("슬래시로 시작하는 경로는 origin을 prepend한다", () => {
      expect(client.resolveAssetUrl("/assets/model.glb")).toBe(
        "http://localhost:8000/assets/model.glb",
      );
    });

    it("상대 경로는 origin과 슬래시를 prepend한다", () => {
      expect(client.resolveAssetUrl("assets/model.glb")).toBe(
        "http://localhost:8000/assets/model.glb",
      );
    });
  });

  describe("listBodyPresets", () => {
    it("프리셋 목록을 정규화하여 반환한다", async () => {
      const presets = [
        { id: "1", preset_id: "p1", model_url: "/assets/p1.glb", base_gender: "male", size_band: "M" },
      ];
      globalThis.fetch = mockFetchOk(presets);

      const result = await client.listBodyPresets("male");
      expect(result).toHaveLength(1);
      expect(result[0].model_url).toBe("http://localhost:8000/assets/p1.glb");
    });

    it("gender 없이 호출 가능하다", async () => {
      globalThis.fetch = mockFetchOk([]);
      const result = await client.listBodyPresets();
      expect(result).toEqual([]);
    });
  });

  describe("matchBodyPreset", () => {
    it("POST로 매칭 요청을 보낸다", async () => {
      const preset = { id: "1", preset_id: "p1", model_url: "/assets/p1.glb", base_gender: "male" };
      globalThis.fetch = mockFetchOk(preset);

      const result = await client.matchBodyPreset({ gender: "male", height_cm: 175 });
      expect(result.model_url).toBe("http://localhost:8000/assets/p1.glb");

      const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(init.method).toBe("POST");
    });
  });

  describe("listGarments", () => {
    it("의류 목록의 thumbnail/model URL을 정규화한다", async () => {
      const data = {
        items: [
          { id: "g1", name: "Shirt", thumbnail_url: "/thumb.png", model_url: null },
        ],
        total: 1,
        page: 1,
        size: 20,
      };
      globalThis.fetch = mockFetchOk(data);

      const result = await client.listGarments();
      expect(result.items[0].thumbnail_url).toBe("http://localhost:8000/thumb.png");
    });
  });

  describe("getGarment", () => {
    it("상세 정보의 중첩 URL을 정규화한다", async () => {
      const data = {
        id: "g1",
        name: "Shirt",
        thumbnail_url: "/thumb.png",
        model_url: null,
        brand: { id: "b1", name: "Brand", logo_url: "/logo.png", website_url: null },
        images: [{ id: "i1", image_url: "/img.png", image_type: "front", sort_order: 0, is_primary: true }],
        sizes: [],
        variants: [{ id: "v1", model_url: "/model.glb", is_default: true }],
      };
      globalThis.fetch = mockFetchOk(data);

      const result = await client.getGarment("g1");
      expect(result.brand?.logo_url).toBe("http://localhost:8000/logo.png");
      expect(result.images[0].image_url).toBe("http://localhost:8000/img.png");
      expect(result.variants[0].model_url).toBe("http://localhost:8000/model.glb");
    });
  });

  describe("createGarment", () => {
    it("POST로 의류를 생성한다", async () => {
      const garment = { id: "g1", name: "New", thumbnail_url: null, model_url: null };
      globalThis.fetch = mockFetchOk(garment);

      const result = await client.createGarment({ name: "New", category: "top" });
      expect(result.id).toBe("g1");
    });
  });

  describe("uploadGarmentImage", () => {
    it("FormData로 이미지를 업로드한다", async () => {
      const images = [{ id: "i1", image_url: "/img.png", image_type: "front", sort_order: 0, is_primary: true }];
      globalThis.fetch = mockFetchOk(images);

      const blob = new Blob(["data"], { type: "image/png" });
      const result = await client.uploadGarmentImage("g1", blob, "front");
      expect(result[0].image_url).toBe("http://localhost:8000/img.png");

      const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(init.method).toBe("POST");
      expect(init.body).toBeInstanceOf(FormData);
    });
  });

  describe("pickGarmentModelUrl", () => {
    it("model_url이 있으면 바로 반환한다", () => {
      const garment: Pick<GarmentDetail, "model_url" | "variants"> = { model_url: "/model.glb", variants: [] };
      expect(client.pickGarmentModelUrl(garment)).toBe("/model.glb");
    });

    it("model_url이 없으면 default variant에서 찾는다", () => {
      const garment: Pick<GarmentDetail, "model_url" | "variants"> = {
        model_url: null,
        variants: [
          alternateVariant,
          defaultVariant,
        ],
      };
      expect(client.pickGarmentModelUrl(garment)).toBe("/default.glb");
    });

    it("default variant에 model_url이 없으면 아무 variant에서 찾는다", () => {
      const garment: Pick<GarmentDetail, "model_url" | "variants"> = {
        model_url: null,
        variants: [
          { ...defaultVariant, model_url: null },
          alternateVariant,
        ],
      };
      expect(client.pickGarmentModelUrl(garment)).toBe("/v1.glb");
    });

    it("모두 없으면 null을 반환한다", () => {
      const garment: Pick<GarmentDetail, "model_url" | "variants"> = { model_url: null, variants: [] };
      expect(client.pickGarmentModelUrl(garment)).toBeNull();
    });
  });

  describe("에러 처리", () => {
    it("detail 필드가 있는 에러 응답 메시지를 포함한다", async () => {
      globalThis.fetch = mockFetchError({ detail: "의류를 찾을 수 없습니다." }, 404);

      await expect(client.listBodyPresets()).rejects.toThrow(
        "의류를 찾을 수 없습니다.",
      );
    });

    it("JSON 파싱 실패 시 status 코드 메시지를 사용한다", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: () => Promise.reject(new Error("not json")),
      });

      await expect(client.listBodyPresets()).rejects.toThrow(
        "Request failed with status 500",
      );
    });
  });

  describe("waitForGarmentModel", () => {
    it("model_url이 있으면 즉시 반환한다", async () => {
      const garment = {
        id: "g1",
        model_url: "/model.glb",
        variants: [],
        brand: null,
        images: [],
        sizes: [],
      };
      globalThis.fetch = mockFetchOk(garment);

      const result = await client.waitForGarmentModel("g1", { timeoutMs: 5000 });
      expect(result.model_url).toBe("http://localhost:8000/model.glb");
    });

    it("rigging_failed 시 에러를 던진다", async () => {
      const garment = {
        id: "g1",
        model_url: null,
        asset_status: "rigging_failed",
        variants: [],
        brand: null,
        images: [],
        sizes: [],
      };
      globalThis.fetch = mockFetchOk(garment);

      await expect(
        client.waitForGarmentModel("g1", { timeoutMs: 5000 }),
      ).rejects.toThrow("failed");
    });
  });
});
