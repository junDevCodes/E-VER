export type GarmentCategory =
  | "top"
  | "bottom"
  | "dress"
  | "outer"
  | "accessory";

export type GarmentAssetStatus =
  | "uploaded"
  | "trellis_pending"
  | "trellis_complete"
  | "rigging_pending"
  | "rigging_in_progress"
  | "rigging_complete"
  | "rigging_failed"
  | "rigging_fallback"
  | "ready";

export interface BodyPreset {
  id: string;
  preset_id: string;
  base_gender: string;
  size_band: string;
  upper_body_silhouette: string;
  torso_or_pelvis_profile: string;
  model_url: string | null;
  height_cm: number | null;
  chest_cm: number | null;
  waist_cm: number | null;
  hip_cm: number | null;
  shoulder_width_cm: number | null;
  arm_length_cm: number | null;
  inseam_cm: number | null;
  torso_length_cm: number | null;
  neck_to_hip_cm: number | null;
}

export interface BodyPresetMatchRequest {
  gender: string;
  height_cm?: number;
  chest_cm?: number;
  waist_cm?: number;
  hip_cm?: number;
  shoulder_width_cm?: number;
}

export interface GarmentData {
  name: string;
  category: GarmentCategory;
  brand_id?: string;
  description?: string;
  material?: string;
  price?: number | string;
  thumbnail_url?: string;
  model_url?: string;
}

export interface GarmentImage {
  id: string;
  image_url: string;
  image_type: string;
  sort_order: number;
  is_primary: boolean;
}

export interface GarmentSize {
  id: string;
  garment_id: string;
  size: string;
  fit_type: string;
  shoulder_width_cm: number | null;
  chest_cm: number | null;
  total_length_cm: number | null;
  waist_cm: number | null;
  hip_cm: number | null;
  sleeve_length_cm: number | null;
  inseam_cm: number | null;
  rise_cm: number | null;
  thigh_cm: number | null;
  hem_cm: number | null;
  created_at: string;
  updated_at: string;
}

export interface GarmentVariant {
  id: string;
  color: string | null;
  pattern: string | null;
  is_default: boolean;
  model_url: string | null;
  size: string | null;
  fit_type: string | null;
  shoulder_width_cm: number | null;
  chest_cm: number | null;
  total_length_cm: number | null;
  waist_cm: number | null;
  hip_cm: number | null;
  sleeve_length_cm: number | null;
  inseam_cm: number | null;
  rise_cm: number | null;
  thigh_cm: number | null;
  hem_cm: number | null;
}

export interface GarmentSummary {
  id: string;
  brand_id: string;
  name: string;
  category: string;
  occlusion_hint: string | null;
  description: string | null;
  material: string | null;
  price: number | string | null;
  external_url: string | null;
  thumbnail_url: string | null;
  model_url: string | null;
  asset_status: GarmentAssetStatus;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface GarmentDetail extends GarmentSummary {
  brand: {
    id: string;
    name: string;
    logo_url: string | null;
    website_url: string | null;
  } | null;
  images: GarmentImage[];
  sizes: GarmentSize[];
  variants: GarmentVariant[];
}

export interface GarmentListResponse {
  items: GarmentSummary[];
  total: number;
  page: number;
  size: number;
}

export interface GarmentPipelineStatus {
  garment_id: string;
  asset_status: GarmentAssetStatus;
  progress: number;
  message: string;
}

export interface Generate3DResponse {
  garment_id: string;
  asset_status: GarmentAssetStatus;
  status_url: string;
  message: string;
  include_measurements: boolean;
  target_fit_types: string[];
}

export interface ListGarmentsParams {
  category?: string;
  search?: string;
  page?: number;
  size?: number;
}

export interface WaitForGarmentModelOptions {
  intervalMs?: number;
  timeoutMs?: number;
}

export interface EverClientOptions {
  baseUrl?: string;
  apiKey?: string;
}

export const DEFAULT_EVER_API_BASE_URL = "http://localhost:8000/api/v1";

type RequestPayload = Record<string, unknown> | FormData;
type RequestParams = Record<string, string | number | boolean | undefined>;

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

function getApiOrigin(baseUrl: string): string {
  try {
    return new URL(baseUrl).origin;
  } catch {
    return "";
  }
}

/**
 * EverClient provides methods to interact with the e-ver backend API.
 *
 * Supports two authentication modes:
 * - **Cookie (default)**: browser session credentials (no apiKey).
 * - **API Key**: pass `apiKey` in the constructor to use `X-API-Key` header
 *   and route requests through `/sdk/public/*` endpoints.
 */
export class EverClient {
  private readonly baseUrl: string;
  private readonly apiOrigin: string;
  private readonly apiKey: string | undefined;

  constructor(config?: string | EverClientOptions) {
    const resolved: EverClientOptions =
      typeof config === "string" ? { baseUrl: config } : config ?? {};

    const normalizedBaseUrl = stripTrailingSlash(
      resolved.baseUrl ?? DEFAULT_EVER_API_BASE_URL,
    );
    this.baseUrl = normalizedBaseUrl;
    this.apiOrigin = getApiOrigin(normalizedBaseUrl);
    this.apiKey = resolved.apiKey;
  }

  resolveAssetUrl(assetUrl: string | null): string | null {
    if (!assetUrl) {
      return null;
    }

    if (assetUrl.startsWith("http://") || assetUrl.startsWith("https://")) {
      return assetUrl;
    }

    if (assetUrl.startsWith("/")) {
      return this.apiOrigin ? `${this.apiOrigin}${assetUrl}` : assetUrl;
    }

    return this.apiOrigin ? `${this.apiOrigin}/${assetUrl}` : `/${assetUrl}`;
  }

  async listBodyPresets(gender?: string): Promise<BodyPreset[]> {
    const response = await this.request<BodyPreset[]>("body-presets/", {
      params: gender ? { gender } : undefined,
    });
    return response.map((preset) => this.normalizeBodyPreset(preset));
  }

  async matchBodyPreset(body: BodyPresetMatchRequest): Promise<BodyPreset> {
    const response = await this.request<BodyPreset>("body-presets/match", {
      method: "POST",
      body: body as unknown as Record<string, unknown>,
    });
    return this.normalizeBodyPreset(response);
  }

  async listGarments(params?: ListGarmentsParams): Promise<GarmentListResponse> {
    const response = await this.request<GarmentListResponse>("garment/", {
      params: params as RequestParams | undefined,
    });

    return {
      ...response,
      items: response.items.map((item) => this.normalizeGarmentSummary(item)),
    };
  }

  async getGarment(garmentId: string): Promise<GarmentDetail> {
    const response = await this.request<GarmentDetail>(`garment/${garmentId}`);
    return this.normalizeGarmentDetail(response);
  }

  async getPipelineStatus(garmentId: string): Promise<GarmentPipelineStatus> {
    return this.request<GarmentPipelineStatus>(`pipeline/${garmentId}`);
  }

  async createGarment(data: GarmentData): Promise<GarmentSummary> {
    const response = await this.request<GarmentSummary>("garment/", {
      method: "POST",
      body: data as unknown as Record<string, unknown>,
    });
    return this.normalizeGarmentSummary(response);
  }

  async uploadGarmentImage(
    garmentId: string,
    photo: Blob,
    type: "front" | "back",
  ): Promise<GarmentImage[]> {
    const formData = new FormData();
    formData.append("files", photo, `${type}_image.png`);
    formData.append("image_type", type);

    const response = await this.request<GarmentImage[]>(
      `garment/${garmentId}/images`,
      {
        method: "POST",
        body: formData,
      },
    );

    return response.map((image) => ({
      ...image,
      image_url: this.resolveAssetUrl(image.image_url) ?? image.image_url,
    }));
  }

  async generateGarment3D(
    garmentId: string,
    options?: { include_measurements?: boolean; target_fit_types?: string[] },
  ): Promise<Generate3DResponse> {
    return this.request<Generate3DResponse>(`garment/${garmentId}/generate-3d`, {
      method: "POST",
      body: {
        include_measurements: options?.include_measurements ?? false,
        target_fit_types: options?.target_fit_types ?? ["regular"],
      },
    });
  }

  async waitForGarmentModel(
    garmentId: string,
    options?: WaitForGarmentModelOptions,
  ): Promise<GarmentDetail> {
    const intervalMs = options?.intervalMs ?? 2000;
    const timeoutMs = options?.timeoutMs ?? 120_000;
    const startedAt = Date.now();

    while (Date.now() - startedAt <= timeoutMs) {
      const garment = await this.getGarment(garmentId);

      if (this.pickGarmentModelUrl(garment)) {
        return garment;
      }

      if (garment.asset_status === "rigging_failed") {
        throw new Error("Garment 3D generation failed on backend.");
      }

      await new Promise((resolve) => globalThis.setTimeout(resolve, intervalMs));
    }

    throw new Error("Timed out while waiting for garment 3D model.");
  }

  pickGarmentModelUrl(garment: Pick<GarmentDetail, "model_url" | "variants">): string | null {
    if (garment.model_url) {
      return garment.model_url;
    }

    const defaultVariant = garment.variants.find((variant) => variant.is_default && variant.model_url);
    if (defaultVariant?.model_url) {
      return defaultVariant.model_url;
    }

    return garment.variants.find((variant) => variant.model_url)?.model_url ?? null;
  }

  private normalizeBodyPreset(preset: BodyPreset): BodyPreset {
    return {
      ...preset,
      model_url: this.resolveAssetUrl(preset.model_url),
    };
  }

  private normalizeGarmentSummary(garment: GarmentSummary): GarmentSummary {
    return {
      ...garment,
      thumbnail_url: this.resolveAssetUrl(garment.thumbnail_url),
      model_url: this.resolveAssetUrl(garment.model_url),
    };
  }

  private normalizeGarmentDetail(garment: GarmentDetail): GarmentDetail {
    return {
      ...this.normalizeGarmentSummary(garment),
      brand: garment.brand
        ? {
            ...garment.brand,
            logo_url: this.resolveAssetUrl(garment.brand.logo_url),
          }
        : null,
      images: garment.images.map((image) => ({
        ...image,
        image_url: this.resolveAssetUrl(image.image_url) ?? image.image_url,
      })),
      sizes: garment.sizes,
      variants: garment.variants.map((variant) => ({
        ...variant,
        model_url: this.resolveAssetUrl(variant.model_url),
      })),
    };
  }

  private async request<T>(
    path: string,
    options?: {
      method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
      body?: RequestPayload;
      params?: RequestParams;
    },
  ): Promise<T> {
    const resolvedPath = this.apiKey ? `sdk/public/${path}` : path;
    const url = this.buildUrl(resolvedPath, options?.params);
    const headers = new Headers();
    let body: BodyInit | undefined;

    if (this.apiKey) {
      headers.set("X-API-Key", this.apiKey);
    }

    if (options?.body instanceof FormData) {
      body = options.body;
    } else if (options?.body !== undefined) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(options.body);
    }

    const response = await fetch(url.toString(), {
      method: options?.method ?? "GET",
      body,
      headers,
      credentials: this.apiKey ? "omit" : "include",
    });

    if (!response.ok) {
      throw new Error(await this.getResponseErrorMessage(response));
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  private buildUrl(
    path: string,
    params?: RequestParams,
  ): URL {
    const base =
      this.baseUrl.startsWith("http://") || this.baseUrl.startsWith("https://")
        ? `${this.baseUrl}/`
        : typeof window !== "undefined"
          ? new URL(`${this.baseUrl}/`, window.location.origin).toString()
          : `http://localhost${this.baseUrl}/`;

    const url = new URL(path.replace(/^\/+/, ""), base);

    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined) {
          url.searchParams.set(key, String(value));
        }
      });
    }

    return url;
  }

  private async getResponseErrorMessage(response: Response): Promise<string> {
    try {
      const data = (await response.json()) as {
        detail?: string;
        message?: string;
        error?: string;
      };

      return (
        data.detail ||
        data.message ||
        data.error ||
        `Request failed with status ${response.status}`
      );
    } catch {
      return `Request failed with status ${response.status}`;
    }
  }
}
