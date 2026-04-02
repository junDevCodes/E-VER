import type { GarmentRenderAdjustment } from '@ssafy-mhk/e-ver';
import {
  normalizePipelineStage,
  resolveApiAssetUrl,
  type GarmentApiItem,
  type PipelineStage,
  type PipelineStatus,
} from '@/lib/ar/api';
import {
  normalizeGarmentCategory,
  normalizeOcclusionHint,
  resolveForegroundOcclusionProfile,
  type ForegroundOcclusionHint,
  type ForegroundOcclusionProfile,
  type GarmentCategory,
} from '@/lib/ar/compositing/occlusionProfile';
import { SHOWCASE_GARMENT_ASSETS } from '@/lib/ar/garmentAssetCatalog';

export type GarmentSource = 'api' | 'local';

export interface GarmentItem {
  id: string;
  name: string;
  category: GarmentCategory | null;
  occlusionHint: ForegroundOcclusionHint | null;
  description: string | null;
  thumbnail: string;
  glbUrl: string;
  meshUrl: string;
  fallbackGlbUrl: string;
  scaleHint: number | null;
  renderAdjustment: GarmentRenderAdjustment | null;
  occlusionProfile: ForegroundOcclusionProfile;
  pipelineStage: PipelineStage;
  pipelineProgress: number;
  pipelineMessage: string;
  source: GarmentSource;
}

export const FALLBACK_GARMENTS: GarmentItem[] = SHOWCASE_GARMENT_ASSETS.map(
  (asset) => ({
    id: asset.slug,
    name: asset.name,
    category: 'top',
    occlusionHint: 'upper_body',
    description: 'showcase garments 폴더에서 직접 읽는 기본 피팅 의류입니다.',
    thumbnail: '',
    glbUrl: asset.modelUrl,
    meshUrl: asset.modelUrl,
    fallbackGlbUrl: asset.modelUrl,
    scaleHint: asset.scaleHint,
    renderAdjustment: asset.renderAdjustment,
    occlusionProfile: asset.occlusionProfile,
    pipelineStage: 'READY',
    pipelineProgress: 1,
    pipelineMessage: 'showcase 기본 의류입니다.',
    source: 'local',
  }),
);

const DEFAULT_STAGE_PROGRESS: Record<PipelineStage, number> = {
  UPLOADED: 0.1,
  TRELLIS_PENDING: 0.2,
  TRELLIS_COMPLETE: 0.25,
  RIGGING_PENDING: 0.3,
  RIGGING_IN_PROGRESS: 0.5,
  RIGGING_COMPLETE: 0.8,
  RIGGING_FAILED: 1,
  RIGGING_FALLBACK: 1,
  READY: 1,
};

function resolveGarmentUrl(
  meshUrl: string,
  fallbackGlbUrl: string,
  pipelineStage: PipelineStage,
): string {
  if (pipelineStage === 'READY') {
    return meshUrl || fallbackGlbUrl;
  }

  if (pipelineStage === 'RIGGING_FALLBACK') {
    return fallbackGlbUrl || meshUrl;
  }

  return '';
}

function resolvePipelineMessage(stage: PipelineStage): string {
  switch (stage) {
    case 'READY':
      return '최적화된 의류가 준비되었습니다.';
    case 'RIGGING_FALLBACK':
      return '최적화에 실패해 미최적화 GLB를 사용합니다.';
    case 'RIGGING_FAILED':
      return '리깅 처리에 실패했습니다.';
    case 'RIGGING_IN_PROGRESS':
      return '리깅을 진행하고 있습니다.';
    case 'RIGGING_COMPLETE':
      return '리깅이 완료되어 최적화 결과를 반영하는 중입니다.';
    case 'TRELLIS_COMPLETE':
      return '3D 생성이 완료되어 리깅을 대기하고 있습니다.';
    case 'TRELLIS_PENDING':
      return '3D 생성 파이프라인이 실행 중입니다.';
    case 'UPLOADED':
    default:
      return '파이프라인 작업을 준비 중입니다.';
  }
}

function resolveInitialStage(item: GarmentApiItem, meshUrl: string, fallbackGlbUrl: string): PipelineStage {
  if (item.stage || item.status || item.asset_status) {
    return normalizePipelineStage(item.stage ?? item.status ?? item.asset_status);
  }

  if (meshUrl) {
    return 'READY';
  }

  if (fallbackGlbUrl) {
    return 'RIGGING_PENDING';
  }

  return 'RIGGING_PENDING';
}

function resolvePipelineProgress(stage: PipelineStage, progress?: number): number {
  if (typeof progress !== 'number' || Number.isNaN(progress) || progress <= 0) {
    return DEFAULT_STAGE_PROGRESS[stage];
  }

  return Math.min(1, Math.max(0, progress));
}

export function isGarmentSelectable(item: GarmentItem): boolean {
  return Boolean(item.glbUrl) && (item.pipelineStage === 'READY' || item.pipelineStage === 'RIGGING_FALLBACK');
}

export function isGarmentPending(item: GarmentItem): boolean {
  return !isGarmentSelectable(item) && item.pipelineStage !== 'RIGGING_FAILED';
}

export function syncInitialGarment(
  garments: GarmentItem[],
  currentGarmentUrl: string,
  selectedId: string,
  setSelectedId: (id: string) => void,
  setGarmentUrl: (url: string) => void,
  setGarmentScaleHint: (scaleHint: number | null) => void,
  setGarmentRenderAdjustment: (adjustment: GarmentRenderAdjustment | null) => void,
  setGarmentOcclusionProfile: (profile: ForegroundOcclusionProfile) => void,
): void {
  const selectedGarment = findPreferredGarment(garments, currentGarmentUrl, selectedId);

  setSelectedId(selectedGarment?.id ?? '');
  setGarmentScaleHint(selectedGarment?.scaleHint ?? null);
  setGarmentRenderAdjustment(selectedGarment?.renderAdjustment ?? null);
  setGarmentOcclusionProfile(selectedGarment?.occlusionProfile ?? resolveForegroundOcclusionProfile({}));

  if (selectedGarment?.glbUrl && selectedGarment.glbUrl !== currentGarmentUrl) {
    setGarmentUrl(selectedGarment.glbUrl);
  }
}

function normalizeScaleHint(scaleHint?: number | null): number | null {
  if (typeof scaleHint !== 'number' || !Number.isFinite(scaleHint) || scaleHint <= 0) {
    return null;
  }

  return scaleHint;
}

function normalizeAdjustmentScale(value?: number | null): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return null;
  }

  return value;
}

function normalizeAdjustmentOffset(value?: number | null): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }

  return value;
}

function normalizeRenderAdjustment(item: GarmentApiItem): GarmentRenderAdjustment | null {
  const nestedAdjustment = item.render_adjustment;
  const scaleX = normalizeAdjustmentScale(nestedAdjustment?.scale_x ?? item.render_scale_x);
  const scaleY = normalizeAdjustmentScale(nestedAdjustment?.scale_y ?? item.render_scale_y);
  const scaleZ = normalizeAdjustmentScale(nestedAdjustment?.scale_z ?? item.render_scale_z);
  const offsetX = normalizeAdjustmentOffset(nestedAdjustment?.offset_x ?? item.render_offset_x);
  const offsetY = normalizeAdjustmentOffset(nestedAdjustment?.offset_y ?? item.render_offset_y);
  const depthOffset = normalizeAdjustmentOffset(
    nestedAdjustment?.depth_offset ?? item.render_depth_offset,
  );

  const hasEffectiveScale =
    scaleX !== null || scaleY !== null || scaleZ !== null;
  const hasEffectiveOffset =
    offsetX !== null || offsetY !== null || depthOffset !== null;

  if (!hasEffectiveScale && !hasEffectiveOffset) {
    return null;
  }

  return {
    ...(scaleX !== null ? { scaleX } : {}),
    ...(scaleY !== null ? { scaleY } : {}),
    ...(scaleZ !== null ? { scaleZ } : {}),
    ...(offsetX !== null ? { offsetX } : {}),
    ...(offsetY !== null ? { offsetY } : {}),
    ...(depthOffset !== null ? { depthOffset } : {}),
  };
}

function hasPreferredRiggedAsset(item: GarmentItem): boolean {
  return item.pipelineStage === 'READY' && Boolean(item.meshUrl);
}

export function findPreferredGarment(
  garments: GarmentItem[],
  currentGarmentUrl: string,
  selectedId: string,
): GarmentItem | null {
  return (
    garments.find(
      (item) =>
        item.glbUrl === currentGarmentUrl ||
        item.meshUrl === currentGarmentUrl ||
        item.fallbackGlbUrl === currentGarmentUrl,
    ) ??
    garments.find((item) => item.id === selectedId && isGarmentSelectable(item)) ??
    garments.find((item) => isGarmentSelectable(item) && hasPreferredRiggedAsset(item)) ??
    garments.find(isGarmentSelectable) ??
    garments[0] ??
    null
  );
}

/** 지정한 ID의 selectable garment를 찾는다. */
export function findSelectableGarmentById(
  garments: GarmentItem[],
  garmentId: string | null,
): GarmentItem | null {
  if (garmentId === null || garmentId.trim() === '') {
    return null;
  }

  return garments.find((item) => item.id === garmentId && isGarmentSelectable(item)) ?? null;
}

export function mapApiGarment(item: GarmentApiItem): GarmentItem {
  const category = normalizeGarmentCategory(item.category);
  const occlusionHint = normalizeOcclusionHint(item.occlusion_hint);
  const description = item.description ?? null;
  const meshUrl = resolveApiAssetUrl(item.mesh_url ?? item.rigged_glb_url ?? item.model_url);
  const fallbackGlbUrl = resolveApiAssetUrl(item.glb_url ?? item.model_url);
  const pipelineStage = resolveInitialStage(item, meshUrl, fallbackGlbUrl);
  const activeAssetUrl = meshUrl || fallbackGlbUrl;

  return {
    id: item.id,
    name: item.name,
    category,
    occlusionHint,
    description,
    thumbnail: resolveApiAssetUrl(item.thumbnail_url ?? item.original_image_url),
    glbUrl: resolveGarmentUrl(meshUrl, fallbackGlbUrl, pipelineStage),
    meshUrl,
    fallbackGlbUrl,
    scaleHint: normalizeScaleHint(item.scale_hint),
    renderAdjustment: normalizeRenderAdjustment(item),
    occlusionProfile: resolveForegroundOcclusionProfile({
      category,
      occlusionHint,
      name: item.name,
      description,
      assetUrl: activeAssetUrl,
    }),
    pipelineStage,
    pipelineProgress: DEFAULT_STAGE_PROGRESS[pipelineStage],
    pipelineMessage: resolvePipelineMessage(pipelineStage),
    source: 'api',
  };
}

export function applyPipelineStatus(
  garment: GarmentItem,
  pipelineStatus: PipelineStatus,
): GarmentItem {
  const pipelineStage = pipelineStatus.stage;
  const pipelineProgress = resolvePipelineProgress(pipelineStage, pipelineStatus.progress);

  return {
    ...garment,
    pipelineStage,
    pipelineProgress,
    pipelineMessage: pipelineStatus.message || resolvePipelineMessage(pipelineStage),
    glbUrl: resolveGarmentUrl(garment.meshUrl, garment.fallbackGlbUrl, pipelineStage),
  };
}

export function updateGarmentPipelineStatus(
  garments: GarmentItem[],
  garmentId: string,
  pipelineStatus: PipelineStatus,
): GarmentItem[] {
  return garments.map((garment) =>
    garment.id === garmentId ? applyPipelineStatus(garment, pipelineStatus) : garment,
  );
}

export function updateGarmentMessage(
  garments: GarmentItem[],
  garmentId: string,
  pipelineStage: PipelineStage,
  pipelineMessage: string,
): GarmentItem[] {
  return garments.map((garment) =>
    garment.id === garmentId
      ? {
          ...garment,
          pipelineStage,
          pipelineProgress: resolvePipelineProgress(pipelineStage),
          pipelineMessage,
          glbUrl: resolveGarmentUrl(garment.meshUrl, garment.fallbackGlbUrl, pipelineStage),
        }
      : garment,
  );
}

export function mergeGarments(items: GarmentItem[]): GarmentItem[] {
  const garmentMap = new Map<string, GarmentItem>();

  items.forEach((item) => {
    garmentMap.set(item.id, item);
  });

  return Array.from(garmentMap.values());
}

export function shouldPollPipeline(item: GarmentItem): boolean {
  return item.source === 'api' && isGarmentPending(item);
}
