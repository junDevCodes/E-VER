/**
 * Garment API — 의류 CRUD, 이미지 업로드, 3D 생성 클라이언트
 *
 * 백엔드 /api/v1/garment 엔드포인트와 통신한다.
 * JWT Bearer 인증 사용.
 */

const API_BASE =
  process.env.NEXT_PUBLIC_EVER_API_BASE_URL?.replace(/\/+$/, "") ?? "";
const GARMENT_PREFIX = `${API_BASE}/garment`;

const REQUEST_TIMEOUT_MS = 15_000;

/* ── 타입 ─────────────────────────────────────────────────── */

export interface GarmentImage {
  id: string;
  image_url: string;
  image_type: string;
  sort_order: number;
  is_primary: boolean;
}

export interface GarmentSize {
  id: string;
  size_label: string;
  fit_type: string;
  shoulder_width_cm: number | null;
  chest_cm: number | null;
  total_length_cm: number | null;
  waist_cm: number | null;
  hip_cm: number | null;
  sleeve_length_cm: number | null;
}

export interface GarmentResponse {
  id: string;
  brand_id: string;
  name: string;
  category: string;
  description: string | null;
  asset_status: string;
  model_url: string | null;
  occlusion_hint: string;
  created_at: string;
  updated_at: string;
}

export interface GarmentDetailResponse extends GarmentResponse {
  images: GarmentImage[];
  sizes: GarmentSize[];
}

export interface GarmentListResponse {
  items: GarmentResponse[];
  total: number;
  page: number;
  size: number;
  pages: number;
}

export interface GarmentCreatePayload {
  name: string;
  category: string;
  description?: string;
  occlusion_hint?: string;
}

export interface Generate3DStatus {
  garment_id: string;
  asset_status: string;
  model_url: string | null;
  error_message: string | null;
}

/* ── 에러 ─────────────────────────────────────────────────── */

export class GarmentApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = "GarmentApiError";
    this.status = status;
    this.detail = detail;
  }
}

/* ── fetch 헬퍼 ───────────────────────────────────────────── */

async function garmentFetch<T>(
  url: string,
  token: string,
  init: RequestInit = {},
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...init.headers,
      },
      credentials: "include",
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      let detail: unknown = null;
      try {
        detail = await response.json();
      } catch {
        /* ignore */
      }

      const message =
        typeof detail === "object" &&
        detail !== null &&
        "detail" in detail &&
        typeof (detail as Record<string, unknown>).detail === "string"
          ? (detail as Record<string, string>).detail
          : `요청에 실패했습니다. (HTTP ${response.status})`;

      throw new GarmentApiError(response.status, message, detail);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  } catch (error) {
    clearTimeout(timeoutId);

    if (error instanceof GarmentApiError) {
      throw error;
    }

    const isAbort =
      error instanceof DOMException && error.name === "AbortError";
    throw new GarmentApiError(
      0,
      isAbort
        ? "서버 응답 시간이 초과되었습니다."
        : "네트워크 오류가 발생했습니다.",
    );
  }
}

/* ── API 함수 ─────────────────────────────────────────────── */

export async function listGarments(
  token: string,
  params?: { page?: number; size?: number; category?: string; search?: string },
): Promise<GarmentListResponse> {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.size) query.set("size", String(params.size));
  if (params?.category) query.set("category", params.category);
  if (params?.search) query.set("search", params.search);

  const qs = query.toString();
  const url = `${GARMENT_PREFIX}/${qs ? `?${qs}` : ""}`;
  return garmentFetch<GarmentListResponse>(url, token);
}

export async function getGarment(
  token: string,
  garmentId: string,
): Promise<GarmentDetailResponse> {
  return garmentFetch<GarmentDetailResponse>(
    `${GARMENT_PREFIX}/${garmentId}`,
    token,
  );
}

export async function createGarment(
  token: string,
  payload: GarmentCreatePayload,
): Promise<GarmentResponse> {
  return garmentFetch<GarmentResponse>(`${GARMENT_PREFIX}/`, token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteGarment(
  token: string,
  garmentId: string,
): Promise<void> {
  return garmentFetch<void>(`${GARMENT_PREFIX}/${garmentId}`, token, {
    method: "DELETE",
  });
}

export async function uploadGarmentImages(
  token: string,
  garmentId: string,
  files: File[],
  imageType: string = "front",
): Promise<GarmentImage[]> {
  const formData = new FormData();
  formData.append("image_type", imageType);
  for (const file of files) {
    formData.append("files", file);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60_000);

  try {
    const response = await fetch(
      `${GARMENT_PREFIX}/${garmentId}/images`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
        signal: controller.signal,
        credentials: "include",
      },
    );

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new GarmentApiError(response.status, "이미지 업로드에 실패했습니다.");
    }

    return (await response.json()) as GarmentImage[];
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof GarmentApiError) throw error;
    throw new GarmentApiError(0, "이미지 업로드 중 오류가 발생했습니다.");
  }
}

export async function requestGenerate3D(
  token: string,
  garmentId: string,
): Promise<Generate3DStatus> {
  return garmentFetch<Generate3DStatus>(
    `${GARMENT_PREFIX}/${garmentId}/generate-3d`,
    token,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export async function getGenerate3DStatus(
  token: string,
  garmentId: string,
): Promise<Generate3DStatus> {
  return garmentFetch<Generate3DStatus>(
    `${GARMENT_PREFIX}/${garmentId}/generate-3d/status`,
    token,
  );
}

/* ── 상수 ─────────────────────────────────────────────────── */

export const GARMENT_CATEGORIES = [
  { value: "top", label: "상의" },
  { value: "bottom", label: "하의" },
  { value: "dress", label: "원피스" },
  { value: "outer", label: "아우터" },
  { value: "accessory", label: "액세서리" },
] as const;

export const ASSET_STATUS_LABELS: Record<string, string> = {
  uploaded: "업로드됨",
  trellis_pending: "3D 생성 대기",
  trellis_complete: "3D 생성 완료",
  rigging_pending: "리깅 대기",
  rigging_in_progress: "리깅 중",
  rigging_complete: "리깅 완료",
  rigging_failed: "리깅 실패",
  rigging_fallback: "리깅 대체",
  ready: "준비 완료",
};
