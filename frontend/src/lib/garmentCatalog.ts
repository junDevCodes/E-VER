import {
  normalizePipelineStage,
  resolveApiAssetUrl,
  type GarmentApiItem,
  type PipelineStage,
  type PipelineStatus,
} from '@/lib/api';

export type GarmentSource = 'api' | 'local';

export interface GarmentItem {
  id: string;
  name: string;
  thumbnail: string;
  glbUrl: string;
  meshUrl: string;
  fallbackGlbUrl: string;
  scaleHint: number | null;
  pipelineStage: PipelineStage;
  pipelineProgress: number;
  pipelineMessage: string;
  source: GarmentSource;
}

export const FALLBACK_GARMENTS: GarmentItem[] = [
  {
    id: 'sample-001',
    name: '기본 샘플 의류',
    thumbnail: '',
    glbUrl: '/static/rigged/sample_20260311_rigged.glb',
    meshUrl: '/static/rigged/sample_20260311_rigged.glb',
    fallbackGlbUrl: '/static/rigged/sample_20260311_rigged.glb',
    scaleHint: null,
    pipelineStage: 'READY',
    pipelineProgress: 1,
    pipelineMessage: '기본 샘플 의류입니다.',
    source: 'local',
  },
  {
    id: 'sample-custom',
    name: '커스텀 샘플 의류',
    thumbnail: '',
    glbUrl: '/models/sample_custom.glb',
    meshUrl: '/models/sample_custom.glb',
    fallbackGlbUrl: '/models/sample_custom.glb',
    scaleHint: null,
    pipelineStage: 'READY',
    pipelineProgress: 1,
    pipelineMessage: '기본 샘플 의류입니다.',
    source: 'local',
  },
  {
    id: 'garment-628b',
    name: '의류 모델 628b',
    thumbnail: '',
    glbUrl: '/models/628b6c44.glb',
    meshUrl: '/models/628b6c44.glb',
    fallbackGlbUrl: '/models/628b6c44.glb',
    scaleHint: null,
    pipelineStage: 'READY',
    pipelineProgress: 1,
    pipelineMessage: '기본 샘플 의류입니다.',
    source: 'local',
  },
  {
    id: 'garment-8a29',
    name: '의류 모델 8a29',
    thumbnail: '',
    glbUrl: '/models/8a29bfd5.glb',
    meshUrl: '/models/8a29bfd5.glb',
    fallbackGlbUrl: '/models/8a29bfd5.glb',
    scaleHint: null,
    pipelineStage: 'READY',
    pipelineProgress: 1,
    pipelineMessage: '기본 샘플 의류입니다.',
    source: 'local',
  },
];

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
  if (item.stage || item.status) {
    return normalizePipelineStage(item.stage ?? item.status);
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
): void {
  const selectedGarment = findPreferredGarment(garments, currentGarmentUrl, selectedId);

  setSelectedId(selectedGarment?.id ?? '');
  setGarmentScaleHint(selectedGarment?.scaleHint ?? null);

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

export function mapApiGarment(item: GarmentApiItem): GarmentItem {
  const meshUrl = resolveApiAssetUrl(item.mesh_url ?? item.rigged_glb_url);
  const fallbackGlbUrl = resolveApiAssetUrl(item.glb_url);
  const pipelineStage = resolveInitialStage(item, meshUrl, fallbackGlbUrl);

  return {
    id: item.id,
    name: item.name,
    thumbnail: resolveApiAssetUrl(item.thumbnail_url ?? item.original_image_url),
    glbUrl: resolveGarmentUrl(meshUrl, fallbackGlbUrl, pipelineStage),
    meshUrl,
    fallbackGlbUrl,
    scaleHint: normalizeScaleHint(item.scale_hint),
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
