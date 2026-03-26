/**
 * Image Fit API — 2D 이미지 피팅 엔드포인트 클라이언트
 *
 * multipart/form-data 전송 시 Content-Type 헤더를 생략하여
 * 브라우저가 boundary를 자동 설정하도록 한다.
 */

import type {
  GarmentImageItem,
  GarmentListItem,
  GarmentSizeItem,
  GenerateTaskResponse,
  GpuHealthResponse,
  ImageFitAnalysis,
  ImageFitSessionResponse,
  RecognizeResponse,
} from "@/types/image-fit";

const API_BASE =
  process.env.NEXT_PUBLIC_EVER_API_BASE_URL?.replace(/\/+$/, "") ?? "";
const GARMENT_PREFIX = `${API_BASE}/garment`;
const IMAGE_FIT_PREFIX = `${API_BASE}/image-fitting`;

export class ImageFitApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = "ImageFitApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function fitFetch<T>(
  url: string,
  init: RequestInit & { timeout?: number } = {},
): Promise<T> {
  const { timeout = 15_000, ...fetchInit } = init;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  // 외부 signal이 있으면 내부 타임아웃 signal과 합성한다.
  const signal = fetchInit.signal
    ? AbortSignal.any([controller.signal, fetchInit.signal])
    : controller.signal;

  try {
    const response = await fetch(url, {
      ...fetchInit,
      signal,
      credentials: "include",
    });

    if (!response.ok) {
      let detail: unknown = null;
      try {
        detail = await response.json();
      } catch {
        // ignore parse failure
      }

      const message =
        typeof detail === "object" &&
        detail !== null &&
        "detail" in detail &&
        typeof (detail as Record<string, unknown>).detail === "string"
          ? (detail as Record<string, string>).detail
          : `요청에 실패했습니다. (HTTP ${response.status})`;

      throw new ImageFitApiError(response.status, message, detail);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ImageFitApiError) {
      throw error;
    }

    const isAbort =
      error instanceof DOMException && error.name === "AbortError";
    throw new ImageFitApiError(
      0,
      isAbort
        ? "서버 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요."
        : "네트워크 오류가 발생했습니다. 인터넷 연결을 확인해 주세요.",
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

/* ── 이미지 피팅 API ── */

/** GPU 서버 상태를 확인한다. */
export async function checkGpuHealth(): Promise<GpuHealthResponse> {
  return fitFetch<GpuHealthResponse>(`${IMAGE_FIT_PREFIX}/gpu-health`, {
    timeout: 5_000,
  });
}

/** 피팅 세션을 생성하고 핏 분석을 실행한다. */
export async function createFitSession(
  form: FormData,
  signal?: AbortSignal,
): Promise<ImageFitSessionResponse> {
  return fitFetch<ImageFitSessionResponse>(`${IMAGE_FIT_PREFIX}/sessions`, {
    method: "POST",
    body: form,
    timeout: 300_000,
    signal,
  });
}

/** 세션의 사이즈별 분석 결과를 조회한다. */
export async function getSessionAnalyses(
  sessionId: string,
): Promise<ImageFitAnalysis[]> {
  return fitFetch<ImageFitAnalysis[]>(
    `${IMAGE_FIT_PREFIX}/sessions/${sessionId}/analyses`,
  );
}

/** 착장 이미지 생성을 요청한다. */
export async function requestGenerate(
  sessionId: string,
  form: FormData,
): Promise<GenerateTaskResponse> {
  return fitFetch<GenerateTaskResponse>(
    `${IMAGE_FIT_PREFIX}/sessions/${sessionId}/generate`,
    { method: "POST", body: form, timeout: 30_000 },
  );
}

/** 이미지 생성 태스크 상태를 폴링한다. */
export async function pollTaskStatus(
  sessionId: string,
): Promise<GenerateTaskResponse> {
  return fitFetch<GenerateTaskResponse>(
    `${IMAGE_FIT_PREFIX}/sessions/${sessionId}/task`,
    { timeout: 10_000 },
  );
}

/** 생성된 착장 이미지 URL을 반환한다. */
export function getGeneratedImageUrl(sessionId: string): string {
  return `${IMAGE_FIT_PREFIX}/sessions/${sessionId}/image`;
}

/** 의류 이미지를 VLM으로 분석하여 카테고리/속성을 자동 인식한다. */
export async function recognizeGarment(
  file: File,
  signal?: AbortSignal,
): Promise<RecognizeResponse> {
  const form = new FormData();
  form.append("garment_image", file);
  return fitFetch<RecognizeResponse>(`${IMAGE_FIT_PREFIX}/recognize`, {
    method: "POST",
    body: form,
    timeout: 300_000,
    signal,
  });
}

/* ── 의류 API ── */

/** 의류 목록을 조회한다. */
export async function listGarments(
  page = 1,
  size = 50,
): Promise<{ items: GarmentListItem[]; total: number }> {
  return fitFetch<{ items: GarmentListItem[]; total: number }>(
    `${GARMENT_PREFIX}/list?page=${page}&size=${size}`,
  );
}

/** 의류를 생성한다 (관리자). */
export async function createGarment(payload: {
  name: string;
  category: string;
  brand_id: string;
  description?: string;
  material?: string;
  thumbnail_url?: string;
}): Promise<GarmentListItem> {
  return fitFetch<GarmentListItem>(`${GARMENT_PREFIX}/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

/** 의류의 등록된 사이즈 목록을 조회한다. */
export async function fetchGarmentSizes(
  garmentId: string,
): Promise<GarmentSizeItem[]> {
  return fitFetch<GarmentSizeItem[]>(
    `${GARMENT_PREFIX}/${garmentId}/sizes`,
  );
}

/** 의류 이미지 목록을 조회한다. */
export async function listGarmentImages(
  garmentId: string,
): Promise<GarmentImageItem[]> {
  return fitFetch<GarmentImageItem[]>(
    `${GARMENT_PREFIX}/${garmentId}/images`,
  );
}

/** 의류 이미지를 업로드한다. */
export async function uploadGarmentImages(
  garmentId: string,
  files: File[],
  imageType: string = "front",
): Promise<GarmentImageItem[]> {
  const form = new FormData();
  form.append("image_type", imageType);
  for (const file of files) {
    form.append("files", file);
  }
  return fitFetch<GarmentImageItem[]>(
    `${GARMENT_PREFIX}/${garmentId}/images`,
    { method: "POST", body: form, timeout: 30_000 },
  );
}

/** 의류 사이즈를 일괄 등록한다. */
export async function upsertGarmentSizes(
  garmentId: string,
  sizes: {
    size: string;
    shoulder_width_cm?: number;
    chest_cm?: number;
    total_length_cm?: number;
    waist_cm?: number;
    hip_cm?: number;
    sleeve_length_cm?: number;
    inseam_cm?: number;
    rise_cm?: number;
    thigh_cm?: number;
    hem_cm?: number;
  }[],
): Promise<GarmentSizeItem[]> {
  return fitFetch<GarmentSizeItem[]>(`${GARMENT_PREFIX}/${garmentId}/sizes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sizes }),
  });
}
