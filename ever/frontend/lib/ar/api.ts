import {
  EverClient,
  DEFAULT_EVER_API_BASE_URL,
  type BodyPreset as SdkBodyPreset,
  type GarmentSummary as SdkGarmentSummary,
} from '@ssafy-mhk/e-ver';
import { getStoredAccessToken } from '@/lib/ar/authStorage';

const CONFIGURED_API_BASE = process.env.NEXT_PUBLIC_EVER_API_BASE_URL?.replace(/\/$/, '');
const API_BASE = CONFIGURED_API_BASE || DEFAULT_EVER_API_BASE_URL;
const everClient = new EverClient();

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

export type BodyPresetGender = 'male' | 'female';

interface BodyPresetApiItem {
  id: string;
  preset_id: string;
  base_gender: string;
  size_band: string;
  upper_body_silhouette: string;
  torso_or_pelvis_profile: string;
  model_url?: string | null;
  height_cm?: number | null;
  chest_cm?: number | null;
  waist_cm?: number | null;
  hip_cm?: number | null;
  shoulder_width_cm?: number | null;
  arm_length_cm?: number | null;
  inseam_cm?: number | null;
  torso_length_cm?: number | null;
  neck_to_hip_cm?: number | null;
}

export interface BodyPresetSummary {
  id: string;
  presetId: string;
  baseGender: BodyPresetGender;
  sizeBand: string;
  upperBodySilhouette: string;
  torsoOrPelvisProfile: string;
  modelUrl: string;
  heightCm: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipCm: number | null;
  shoulderWidthCm: number | null;
  armLengthCm: number | null;
  inseamCm: number | null;
  torsoLengthCm: number | null;
  neckToHipCm: number | null;
}

export interface BodyPresetMatchRequest {
  gender: BodyPresetGender;
  height_cm?: number;
  chest_cm?: number;
  waist_cm?: number;
  shoulder_width_cm?: number;
}

export interface GarmentRenderAdjustmentApi {
  scale_x?: number | null;
  scale_y?: number | null;
  scale_z?: number | null;
  offset_x?: number | null;
  offset_y?: number | null;
  depth_offset?: number | null;
}

export interface GarmentApiItem {
  id: string;
  name: string;
  category?: string | null;
  occlusion_hint?: string | null;
  description?: string | null;
  scale_hint?: number | null;
  render_adjustment?: GarmentRenderAdjustmentApi | null;
  render_scale_x?: number | null;
  render_scale_y?: number | null;
  render_scale_z?: number | null;
  render_offset_x?: number | null;
  render_offset_y?: number | null;
  render_depth_offset?: number | null;
  stage?: string | null;
  status?: string | null;
  asset_status?: string | null;
  original_image_url?: string | null;
  thumbnail_url?: string | null;
  mesh_url?: string | null;
  rigged_glb_url?: string | null;
  glb_url?: string | null;
  model_url?: string | null;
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
  asset_status?: string | null;
  progress?: number | null;
  message?: string | null;
}

interface PollPipelineOptions {
  onUpdate?: (status: PipelineStatus) => void;
  signal?: AbortSignal;
}

export type UserRole = 'user' | 'vendor' | 'manager' | 'admin';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
}

interface AuthTokensApiResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  nickname: string;
  role: UserRole;
  is_active: boolean;
  brand_id: string | null;
  created_at: string;
  last_login_at: string | null;
}

interface FavoriteApiItem {
  garment_id: string;
  created_at: string;
}

interface FavoriteListApiResponse {
  items: FavoriteApiItem[];
  total: number;
  page: number;
  per_page: number;
}

export interface FavoriteItem {
  garmentId: string;
  createdAt: string;
}

export interface FavoriteListResponse {
  items: FavoriteItem[];
  total: number;
  page: number;
  perPage: number;
}

function buildApiUrl(path: string): string {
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

function createHeaders(
  baseHeaders?: HeadersInit,
  accessToken?: string | null,
): Headers {
  const headers = new Headers(baseHeaders);

  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  return headers;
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
    stage: normalizePipelineStage(data.stage ?? data.status ?? data.asset_status),
    progress: clampProgress(data.progress),
    message: data.message ?? '',
  };
}

function normalizeBodyPresetGender(gender?: string | null): BodyPresetGender {
  return gender === 'female' ? 'female' : 'male';
}

function normalizeOptionalNumber(value?: number | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeBodyPreset(data: BodyPresetApiItem): BodyPresetSummary {
  return {
    id: data.id,
    presetId: data.preset_id,
    baseGender: normalizeBodyPresetGender(data.base_gender),
    sizeBand: data.size_band,
    upperBodySilhouette: data.upper_body_silhouette,
    torsoOrPelvisProfile: data.torso_or_pelvis_profile,
    modelUrl: resolveApiAssetUrl(data.model_url),
    heightCm: normalizeOptionalNumber(data.height_cm),
    chestCm: normalizeOptionalNumber(data.chest_cm),
    waistCm: normalizeOptionalNumber(data.waist_cm),
    hipCm: normalizeOptionalNumber(data.hip_cm),
    shoulderWidthCm: normalizeOptionalNumber(data.shoulder_width_cm),
    armLengthCm: normalizeOptionalNumber(data.arm_length_cm),
    inseamCm: normalizeOptionalNumber(data.inseam_cm),
    torsoLengthCm: normalizeOptionalNumber(data.torso_length_cm),
    neckToHipCm: normalizeOptionalNumber(data.neck_to_hip_cm),
  };
}

function normalizeSdkBodyPreset(data: SdkBodyPreset): BodyPresetSummary {
  return {
    id: data.id,
    presetId: data.preset_id,
    baseGender: normalizeBodyPresetGender(data.base_gender),
    sizeBand: data.size_band,
    upperBodySilhouette: data.upper_body_silhouette,
    torsoOrPelvisProfile: data.torso_or_pelvis_profile,
    modelUrl: resolveApiAssetUrl(data.model_url),
    heightCm: normalizeOptionalNumber(data.height_cm),
    chestCm: normalizeOptionalNumber(data.chest_cm),
    waistCm: normalizeOptionalNumber(data.waist_cm),
    hipCm: normalizeOptionalNumber(data.hip_cm),
    shoulderWidthCm: normalizeOptionalNumber(data.shoulder_width_cm),
    armLengthCm: normalizeOptionalNumber(data.arm_length_cm),
    inseamCm: normalizeOptionalNumber(data.inseam_cm),
    torsoLengthCm: normalizeOptionalNumber(data.torso_length_cm),
    neckToHipCm: normalizeOptionalNumber(data.neck_to_hip_cm),
  };
}

function normalizeSdkGarment(item: SdkGarmentSummary): GarmentApiItem {
  const extendedItem = item as SdkGarmentSummary & GarmentApiItem;

  return {
    id: item.id,
    name: item.name,
    category: item.category,
    occlusion_hint: item.occlusion_hint,
    description: item.description,
    scale_hint: extendedItem.scale_hint ?? null,
    render_adjustment: extendedItem.render_adjustment ?? null,
    render_scale_x: extendedItem.render_scale_x ?? null,
    render_scale_y: extendedItem.render_scale_y ?? null,
    render_scale_z: extendedItem.render_scale_z ?? null,
    render_offset_x: extendedItem.render_offset_x ?? null,
    render_offset_y: extendedItem.render_offset_y ?? null,
    render_depth_offset: extendedItem.render_depth_offset ?? null,
    stage: item.asset_status,
    status: item.asset_status,
    asset_status: item.asset_status,
    original_image_url: null,
    thumbnail_url: item.thumbnail_url,
    mesh_url: item.model_url,
    rigged_glb_url: item.model_url,
    glb_url: item.model_url,
    model_url: item.model_url,
  };
}

function normalizeAuthTokens(data: AuthTokensApiResponse): AuthTokens {
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    tokenType: data.token_type,
  };
}

function normalizeFavorite(data: FavoriteApiItem): FavoriteItem {
  return {
    garmentId: data.garment_id,
    createdAt: data.created_at,
  };
}

async function readErrorMessage(
  response: Response,
  fallbackMessage: string,
): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: string };
    if (typeof data.detail === 'string' && data.detail.trim() !== '') {
      return data.detail;
    }
  } catch {
    // JSON 파싱 실패 시 기본 메시지를 사용한다.
  }

  return fallbackMessage;
}

/** 의류 목록 조회 */
export async function fetchGarments(): Promise<GarmentApiItem[]> {
  try {
    const data = await everClient.listGarments();
    return data.items.map(normalizeSdkGarment);
  } catch {
    throw new Error('의류 목록을 불러오지 못했습니다.');
  }
}

/** 의류 파이프라인 상태 조회 */
export async function fetchPipelineStatus(
  garmentId: string,
  signal?: AbortSignal,
): Promise<PipelineStatus> {
  const response = await fetchApiResponseWithFallback(
    `/pipeline/${encodeURIComponent(garmentId)}`,
    `/garment/${encodeURIComponent(garmentId)}/status`,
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

  // /assets/ 또는 /static/ 경로는 nginx(프로덕션) 또는 Next.js public(개발)에서 직접 서빙.
  // API_BASE를 붙이지 않고 상대 경로 그대로 반환한다.
  if (normalizedPath.startsWith('/assets/') || normalizedPath.startsWith('/static/')) {
    return normalizedPath;
  }

  // API_BASE가 없으면 상대 경로 그대로 반환 (nginx 라우팅에 의존)
  if (!API_BASE) {
    return normalizedPath;
  }

  return everClient.resolveAssetUrl(normalizedPath) ?? normalizedPath;
}

/** 바디 프리셋 목록을 조회한다. */
export async function fetchBodyPresets(
  gender?: BodyPresetGender,
  signal?: AbortSignal,
): Promise<BodyPresetSummary[]> {
  if (signal?.aborted) {
    throw new DOMException('바디 프리셋 조회가 중단되었습니다.', 'AbortError');
  }

  try {
    const data = await everClient.listBodyPresets(gender);
    if (signal?.aborted) {
      throw new DOMException('바디 프리셋 조회가 중단되었습니다.', 'AbortError');
    }
    return data.map(normalizeSdkBodyPreset);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new Error('바디 프리셋 목록을 불러오지 못했습니다.');
  }
}

/** 측정값에 가장 가까운 바디 프리셋을 조회한다. */
export async function matchBodyPreset(
  payload: BodyPresetMatchRequest,
  signal?: AbortSignal,
): Promise<BodyPresetSummary> {
  if (signal?.aborted) {
    throw new DOMException('바디 프리셋 매칭이 중단되었습니다.', 'AbortError');
  }

  try {
    const data = await everClient.matchBodyPreset(payload);
    if (signal?.aborted) {
      throw new DOMException('바디 프리셋 매칭이 중단되었습니다.', 'AbortError');
    }
    return normalizeSdkBodyPreset(data);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new Error('바디 프리셋 매칭에 실패했습니다.');
  }
}

/** 의류 업로드 (이름 + 이미지) */
export async function uploadGarment(name: string, image?: File): Promise<GarmentApiItem> {
  const formData = new FormData();
  formData.append('name', name);
  if (image) {
    formData.append('image', image);
  }

  const response = await fetchApiResponse('/garment/upload', {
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
  const response = await fetchApiResponse(`/garment/${encodeURIComponent(garmentId)}/rig`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ use_blender: true }),
  });

  if (!response.ok) {
    throw new Error('의류 리깅에 실패했습니다.');
  }

  return (await response.json()) as { status: string; message?: string; rigged_glb_url?: string };
}

/** 사용자 로그인 토큰을 발급한다. */
export async function loginUser(payload: LoginPayload): Promise<AuthTokens> {
  const body = new URLSearchParams();
  body.set('username', payload.email);
  body.set('password', payload.password);

  const response = await fetchApiResponse('/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, '로그인에 실패했습니다.'));
  }

  return normalizeAuthTokens((await response.json()) as AuthTokensApiResponse);
}

/** refresh token으로 새 토큰 쌍을 발급받는다. */
export async function refreshAccessToken(
  refreshToken: string,
): Promise<AuthTokens> {
  const response = await fetchApiResponse('/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, '로그인 상태를 갱신하지 못했습니다.'));
  }

  return normalizeAuthTokens((await response.json()) as AuthTokensApiResponse);
}

/** 현재 로그인 사용자를 조회한다. */
export async function fetchCurrentUser(accessToken: string): Promise<CurrentUser> {
  const response = await fetchApiResponse('/auth/me', {
    headers: createHeaders(undefined, accessToken),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, '사용자 정보를 불러오지 못했습니다.'));
  }

  return (await response.json()) as CurrentUser;
}

/** 현재 사용자의 로그인 상태를 종료한다. */
export async function logoutUser(accessToken: string): Promise<void> {
  const response = await fetchApiResponse('/auth/logout', {
    method: 'POST',
    headers: createHeaders(undefined, accessToken),
  });

  if (!response.ok && response.status !== 204) {
    throw new Error(await readErrorMessage(response, '로그아웃에 실패했습니다.'));
  }
}

/** 현재 사용자의 즐겨찾기 목록을 조회한다. */
export async function fetchFavorites(
  accessToken: string,
): Promise<FavoriteListResponse> {
  const response = await fetchApiResponse('/favorites', {
    cache: 'no-store',
    headers: createHeaders(undefined, accessToken),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, '즐겨찾기 목록을 불러오지 못했습니다.'));
  }

  const data = (await response.json()) as FavoriteListApiResponse;
  return {
    items: data.items.map(normalizeFavorite),
    total: data.total,
    page: data.page,
    perPage: data.per_page,
  };
}

/** 현재 사용자의 즐겨찾기에 상품을 추가한다. */
export async function createFavorite(
  accessToken: string,
  garmentId: string,
): Promise<FavoriteItem> {
  const response = await fetchApiResponse('/favorites', {
    method: 'POST',
    headers: createHeaders({ 'Content-Type': 'application/json' }, accessToken),
    body: JSON.stringify({ garment_id: garmentId }),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, '즐겨찾기 추가에 실패했습니다.'));
  }

  return normalizeFavorite((await response.json()) as FavoriteApiItem);
}

/** 현재 사용자의 즐겨찾기에서 상품을 제거한다. */
export async function deleteFavorite(
  accessToken: string,
  garmentId: string,
): Promise<void> {
  const response = await fetchApiResponse(
    `/favorites/${encodeURIComponent(garmentId)}`,
    {
      method: 'DELETE',
      headers: createHeaders(undefined, accessToken),
    },
  );

  if (!response.ok && response.status !== 204) {
    throw new Error(await readErrorMessage(response, '즐겨찾기 삭제에 실패했습니다.'));
  }
}

// ---------------------------------------------------------------------------
// 피팅 세션 API
// ---------------------------------------------------------------------------

/** 피팅 세션 생성 요청 페이로드. */
export interface CreateFittingSessionPayload {
  garment_id: string;
  variant_id?: string | null;
  body_preset_id?: string | null;
  body_data_consent?: boolean;
}

/** 피팅 세션 응답. */
export interface FittingSessionResponse {
  id: string;
  user_id: string | null;
  garment_id: string | null;
  variant_id: string | null;
  body_preset_id: string | null;
  body_profile_id: string | null;
  measurement_id: string | null;
  depth_distance_m: number | null;
  duration_seconds: number | null;
  body_data_consent: boolean;
  body_data_consented_at: string | null;
  created_at: string;
  updated_at: string;
}

/** 피팅 세션 업데이트 요청 페이로드. */
export interface UpdateFittingSessionPayload {
  duration_seconds?: number;
  body_data_consent?: boolean;
  variant_id?: string | null;
  body_preset_id?: string | null;
  depth_distance_m?: number | null;
}

/** 피팅 세션을 생성한다. */
export async function createFittingSession(
  payload: CreateFittingSessionPayload,
): Promise<FittingSessionResponse> {
  const accessToken = getStoredAccessToken();
  const response = await fetchApiResponse('/fitting-sessions', {
    method: 'POST',
    headers: createHeaders({ 'Content-Type': 'application/json' }, accessToken),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, '피팅 세션 생성에 실패했습니다.'));
  }

  return (await response.json()) as FittingSessionResponse;
}

/** 피팅 세션을 업데이트한다. */
export async function updateFittingSession(
  sessionId: string,
  payload: UpdateFittingSessionPayload,
): Promise<FittingSessionResponse> {
  const accessToken = getStoredAccessToken();
  const response = await fetchApiResponse(
    `/fitting-sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'PUT',
      headers: createHeaders({ 'Content-Type': 'application/json' }, accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, '피팅 세션 업데이트에 실패했습니다.'));
  }

  return (await response.json()) as FittingSessionResponse;
}

/** 서버 측 신체 측정 처리 */
export async function processMeasurement(
  heightCm: number,
  weightKg?: number,
): Promise<{ size_recommendation: string; measurements: Record<string, number> }> {
  const response = await fetchApiResponse('/measurement/process', {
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
