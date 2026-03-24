import type { GarmentSizePayload } from "@/lib/garment/registration";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "") ?? "";
const GARMENT_PREFIX = `${API_BASE}/api/v1/garment`;
const REQUEST_TIMEOUT_MS = 20_000;

export interface GarmentRecord {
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
  asset_status: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface GarmentImageRecord {
  id: string;
  image_url: string;
  image_type: string;
  sort_order: number;
  is_primary: boolean;
}

export interface GarmentSizeRecord {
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

export interface CreateGarmentRequest {
  name: string;
  category: string;
  occlusion_hint: string | null;
  description: string | null;
  material: string | null;
  price: number | null;
  external_url: string | null;
}

export interface UpdateGarmentRequest {
  name?: string;
  category?: string;
  occlusion_hint?: string | null;
  description?: string | null;
  material?: string | null;
  price?: number | null;
  external_url?: string | null;
  thumbnail_url?: string | null;
  is_active?: boolean;
}

export class GarmentManagementApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = "GarmentManagementApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function garmentRequest<T>(
  path: string,
  init: RequestInit,
  options: {
    accessToken: string;
    isFormData?: boolean;
  },
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const headers = new Headers(init.headers);

  headers.set("Authorization", `Bearer ${options.accessToken}`);
  if (!options.isFormData && init.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  try {
    const response = await fetch(`${GARMENT_PREFIX}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
      credentials: "include",
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      let detail: unknown = null;
      try {
        detail = await response.json();
      } catch {
        detail = null;
      }

      const message =
        typeof detail === "object" &&
        detail !== null &&
        "detail" in detail &&
        typeof (detail as Record<string, unknown>).detail === "string"
          ? (detail as Record<string, string>).detail
          : `요청에 실패했습니다. (HTTP ${response.status})`;

      throw new GarmentManagementApiError(response.status, message, detail);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  } catch (error) {
    clearTimeout(timeoutId);

    if (error instanceof GarmentManagementApiError) {
      throw error;
    }

    const isAbort =
      error instanceof DOMException && error.name === "AbortError";
    throw new GarmentManagementApiError(
      0,
      isAbort
        ? "서버 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요."
        : "네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
    );
  }
}

export async function createGarment(
  payload: CreateGarmentRequest,
  accessToken: string,
): Promise<GarmentRecord> {
  return garmentRequest<GarmentRecord>(
    "/",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    { accessToken },
  );
}

export async function updateGarment(
  garmentId: string,
  payload: UpdateGarmentRequest,
  accessToken: string,
): Promise<GarmentRecord> {
  return garmentRequest<GarmentRecord>(
    `/${encodeURIComponent(garmentId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
    { accessToken },
  );
}

export async function uploadGarmentImages(
  garmentId: string,
  payload: {
    imageType: string;
    files: File[];
  },
  accessToken: string,
): Promise<GarmentImageRecord[]> {
  const formData = new FormData();
  formData.append("image_type", payload.imageType);
  for (const file of payload.files) {
    formData.append("files", file);
  }

  return garmentRequest<GarmentImageRecord[]>(
    `/${encodeURIComponent(garmentId)}/images`,
    {
      method: "POST",
      body: formData,
    },
    { accessToken, isFormData: true },
  );
}

export async function upsertGarmentSizes(
  garmentId: string,
  sizes: GarmentSizePayload[],
  accessToken: string,
): Promise<GarmentSizeRecord[]> {
  return garmentRequest<GarmentSizeRecord[]>(
    `/${encodeURIComponent(garmentId)}/sizes`,
    {
      method: "POST",
      body: JSON.stringify({ sizes }),
    },
    { accessToken },
  );
}
