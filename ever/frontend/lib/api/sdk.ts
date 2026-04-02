/**
 * SDK Config API — API 키 생성·목록·재생성·비활성화 클라이언트
 *
 * 백엔드 /api/v1/sdk/configs 엔드포인트와 통신한다.
 * Bearer 토큰 인증이 필요하며, vendor 이상 권한만 접근 가능하다.
 */
import { fetchWithAuthRetry } from "@/lib/api/authenticated-fetch";

const API_BASE =
  process.env.NEXT_PUBLIC_EVER_API_BASE_URL?.replace(/\/+$/, "") ?? "";
const SDK_PREFIX = `${API_BASE}/sdk/configs`;

const REQUEST_TIMEOUT_MS = 15_000;

/* ── 타입 ──────────────────────────────────────────────────────── */

export interface SdkConfig {
  id: string;
  brand_id: string;
  api_key_prefix: string;
  client_name: string;
  permissions: string[];
  rate_limit: number;
  allowed_origins: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SdkConfigCreated extends SdkConfig {
  api_key: string; // 평문 — 생성 시 1회만 반환
}

export interface SdkKeyRegenerated {
  api_key: string;
  api_key_prefix: string;
}

export interface SdkConfigCreatePayload {
  client_name: string;
  permissions?: string[];
  rate_limit?: number;
  allowed_origins?: string[];
}

export const SDK_PERMISSIONS = [
  { value: "fit_evaluation", label: "피팅 평가" },
  { value: "body_measurement", label: "신체 측정" },
  { value: "garment_catalog", label: "의류 카탈로그" },
  { value: "garment_manage", label: "의류 관리" },
] as const;

/* ── 에러 ──────────────────────────────────────────────────────── */

export class SdkApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = "SdkApiError";
    this.status = status;
    this.detail = detail;
  }
}

/* ── 내부 fetch ─────────────────────────────────────────────────── */

async function sdkFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetchWithAuthRetry(url, accessToken, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...init.headers,
      },
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      let detail: unknown = null;
      try {
        detail = await response.json();
      } catch {
        /* 파싱 실패 무시 */
      }

      const message =
        typeof detail === "object" &&
        detail !== null &&
        "detail" in detail &&
        typeof (detail as Record<string, unknown>).detail === "string"
          ? (detail as Record<string, string>).detail
          : `요청에 실패했습니다. (HTTP ${response.status})`;

      throw new SdkApiError(response.status, message, detail);
    }

    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } catch (error) {
    clearTimeout(timeoutId);

    if (error instanceof SdkApiError) throw error;

    const isAbort =
      error instanceof DOMException && error.name === "AbortError";
    throw new SdkApiError(
      0,
      isAbort
        ? "서버 응답 시간이 초과되었습니다."
        : "네트워크 오류가 발생했습니다.",
    );
  }
}

/* ── API 함수 ───────────────────────────────────────────────────── */

export async function listSdkConfigs(
  accessToken: string,
): Promise<SdkConfig[]> {
  return sdkFetch<SdkConfig[]>(SDK_PREFIX, accessToken);
}

export async function createSdkConfig(
  payload: SdkConfigCreatePayload,
  accessToken: string,
): Promise<SdkConfigCreated> {
  return sdkFetch<SdkConfigCreated>(SDK_PREFIX, accessToken, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteSdkConfig(
  configId: string,
  accessToken: string,
): Promise<void> {
  return sdkFetch<void>(`${SDK_PREFIX}/${configId}`, accessToken, {
    method: "DELETE",
  });
}

export async function regenerateSdkKey(
  configId: string,
  accessToken: string,
): Promise<SdkKeyRegenerated> {
  return sdkFetch<SdkKeyRegenerated>(
    `${SDK_PREFIX}/${configId}/regenerate-key`,
    accessToken,
    { method: "POST" },
  );
}

/* ── 사용량 통계 ─────────────────────────────────────────────── */

export interface DailyUsageStat {
  date: string;
  count: number;
}

export interface EndpointUsageStat {
  endpoint: string;
  method: string;
  count: number;
}

export interface SdkUsageResponse {
  range: string;
  total_requests: number;
  daily: DailyUsageStat[];
  by_endpoint: EndpointUsageStat[];
}

export async function getUsageStats(
  accessToken: string,
  range: "7d" | "30d" = "7d",
): Promise<SdkUsageResponse> {
  return sdkFetch<SdkUsageResponse>(
    `${API_BASE}/sdk/usage?range=${range}`,
    accessToken,
  );
}
