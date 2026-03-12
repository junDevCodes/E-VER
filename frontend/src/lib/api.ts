const CONFIGURED_API_BASE = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
const API_BASE =
  CONFIGURED_API_BASE ??
  (process.env.NODE_ENV === 'development' ? 'http://localhost:8000' : '');

export type PipelineStage =
  | 'UPLOADED'
  | 'TRELLIS_PENDING'
  | 'TRELLIS_COMPLETE'
  | 'RIGGING_PENDING'
  | 'RIGGING_IN_PROGRESS'
  | 'RIGGING_COMPLETE'
  | 'RIGGING_FAILED'
  | 'RIGGING_FALLBACK'
  | 'READY';

const PIPELINE_STAGE_MAP: Record<string, PipelineStage> = {
  uploaded: 'UPLOADED',
  trellis_pending: 'TRELLIS_PENDING',
  trellis_complete: 'TRELLIS_COMPLETE',
  rigging_pending: 'RIGGING_PENDING',
  rigging_in_progress: 'RIGGING_IN_PROGRESS',
  rigging_complete: 'RIGGING_COMPLETE',
  rigging_failed: 'RIGGING_FAILED',
  rigging_fallback: 'RIGGING_FALLBACK',
  ready: 'READY',
  UPLOADED: 'UPLOADED',
  TRELLIS_PENDING: 'TRELLIS_PENDING',
  TRELLIS_COMPLETE: 'TRELLIS_COMPLETE',
  RIGGING_PENDING: 'RIGGING_PENDING',
  RIGGING_IN_PROGRESS: 'RIGGING_IN_PROGRESS',
  RIGGING_COMPLETE: 'RIGGING_COMPLETE',
  RIGGING_FAILED: 'RIGGING_FAILED',
  RIGGING_FALLBACK: 'RIGGING_FALLBACK',
  READY: 'READY',
};

export interface GarmentApiItem {
  id: string;
  name: string;
  description?: string | null;
  scale_hint?: number | null;
  stage?: string | null;
  status?: string | null;
  original_image_url?: string | null;
  thumbnail_url?: string | null;
  mesh_url?: string | null;
  rigged_glb_url?: string | null;
  glb_url?: string | null;
}

interface GarmentListResponse {
  items?: GarmentApiItem[];
}

export interface PipelineStatus {
  garmentId: string;
  stage: PipelineStage;
  progress: number;
  message: string;
}

interface PipelineStatusResponse {
  garment_id?: string;
  garmentId?: string;
  stage?: string | null;
  status?: string | null;
  progress?: number | null;
  message?: string | null;
}

interface PollPipelineOptions {
  onUpdate?: (status: PipelineStatus) => void;
  signal?: AbortSignal;
}

function buildApiUrl(path: string): string {
  if (!API_BASE) {
    throw new Error('NEXT_PUBLIC_API_URL이 설정되지 않았습니다.');
  }

  return `${API_BASE}${path}`;
}

function clampProgress(progress?: number | null): number {
  if (typeof progress !== 'number' || Number.isNaN(progress)) {
    return 0;
  }

  const normalizedProgress = progress > 1 ? progress / 100 : progress;

  return Math.min(1, Math.max(0, normalizedProgress));
}

export function normalizePipelineStage(stage?: string | null): PipelineStage {
  return PIPELINE_STAGE_MAP[stage ?? ''] ?? 'RIGGING_PENDING';
}

async function fetchApiResponse(path: string, init?: RequestInit): Promise<Response> {
  return fetch(buildApiUrl(path), init);
}

async function fetchApiResponseWithFallback(
  primaryPath: string,
  fallbackPath: string,
  init?: RequestInit,
): Promise<Response> {
  const primaryResponse = await fetchApiResponse(primaryPath, init);

  if (primaryResponse.status !== 404) {
    return primaryResponse;
  }

  return fetchApiResponse(fallbackPath, init);
}

function normalizePipelineStatus(data: PipelineStatusResponse, garmentId: string): PipelineStatus {
  return {
    garmentId: data.garment_id ?? data.garmentId ?? garmentId,
    stage: normalizePipelineStage(data.stage ?? data.status),
    progress: clampProgress(data.progress),
    message: data.message ?? '',
  };
}

/** 의류 목록 조회 */
export async function fetchGarments(): Promise<GarmentApiItem[]> {
  const response = await fetchApiResponse('/api/v1/garment/', {
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error('의류 목록을 불러오지 못했습니다.');
  }

  const data = (await response.json()) as GarmentListResponse | GarmentApiItem[];
  if (Array.isArray(data)) {
    return data;
  }

  return Array.isArray(data.items) ? data.items : [];
}

/** 의류 파이프라인 상태 조회 */
export async function fetchPipelineStatus(
  garmentId: string,
  signal?: AbortSignal,
): Promise<PipelineStatus> {
  const response = await fetchApiResponseWithFallback(
    `/api/v1/pipeline/${encodeURIComponent(garmentId)}`,
    `/api/v1/garment/${encodeURIComponent(garmentId)}/status`,
    { cache: 'no-store', signal },
  );

  if (!response.ok) {
    throw new Error('의류 처리 상태를 불러오지 못했습니다.');
  }

  const data = (await response.json()) as PipelineStatusResponse;
  return normalizePipelineStatus(data, garmentId);
}

/** 의류 파이프라인이 준비될 때까지 폴링한다. */
export async function pollPipelineUntilReady(
  garmentId: string,
  interval: number = 2000,
  options: PollPipelineOptions = {},
): Promise<PipelineStatus> {
  while (!options.signal?.aborted) {
    const status = await fetchPipelineStatus(garmentId, options.signal);
    options.onUpdate?.(status);

    if (
      status.stage === 'READY' ||
      status.stage === 'RIGGING_FAILED' ||
      status.stage === 'RIGGING_FALLBACK'
    ) {
      return status;
    }

    await new Promise<void>((resolve, reject) => {
      if (options.signal?.aborted) {
        reject(new DOMException('의류 파이프라인 폴링이 중단되었습니다.', 'AbortError'));
        return;
      }

      const handleAbort = (): void => {
        globalThis.clearTimeout(timeoutId);
        reject(new DOMException('의류 파이프라인 폴링이 중단되었습니다.', 'AbortError'));
      };

      const timeoutId = globalThis.setTimeout(() => {
        options.signal?.removeEventListener('abort', handleAbort);
        resolve();
      }, interval);

      options.signal?.addEventListener('abort', handleAbort, { once: true });
    });
  }

  throw new DOMException('의류 파이프라인 폴링이 중단되었습니다.', 'AbortError');
}

/** API 에셋 URL 변환 (상대 경로 → 절대 경로) */
export function resolveApiAssetUrl(assetPath?: string | null): string {
  if (!assetPath) {
    return '';
  }

  if (/^https?:\/\//.test(assetPath)) {
    return assetPath;
  }

  const normalizedPath = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  return buildApiUrl(normalizedPath);
}

/** 의류 업로드 (이름 + 이미지) */
export async function uploadGarment(name: string, image?: File): Promise<GarmentApiItem> {
  const formData = new FormData();
  formData.append('name', name);
  if (image) {
    formData.append('image', image);
  }

  const response = await fetchApiResponse('/api/v1/garment/upload', {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error('의류 업로드에 실패했습니다.');
  }

  return (await response.json()) as GarmentApiItem;
}

/** 의류 리깅 요청 (Blender 자동 리깅) */
export async function requestRigging(
  garmentId: string,
): Promise<{ status: string; message?: string; rigged_glb_url?: string }> {
  const response = await fetchApiResponse(`/api/v1/garment/${encodeURIComponent(garmentId)}/rig`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ use_blender: true }),
  });

  if (!response.ok) {
    throw new Error('의류 리깅에 실패했습니다.');
  }

  return (await response.json()) as { status: string; message?: string; rigged_glb_url?: string };
}

/** 서버 측 신체 측정 처리 */
export async function processMeasurement(
  heightCm: number,
  weightKg?: number,
): Promise<{ size_recommendation: string; measurements: Record<string, number> }> {
  const response = await fetchApiResponse('/api/v1/measurement/process', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ height_cm: heightCm, weight_kg: weightKg }),
  });

  if (!response.ok) {
    throw new Error('신체 측정 처리에 실패했습니다.');
  }

  return (await response.json()) as {
    size_recommendation: string;
    measurements: Record<string, number>;
  };
}
