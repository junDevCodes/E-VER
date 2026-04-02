export type GarmentCategory = 'top' | 'bottom' | 'dress' | 'outer' | 'accessory';
export type ForegroundOcclusionHint =
  | 'none'
  | 'upper_body'
  | 'hooded_outer'
  | 'headwear'
  | 'accessory';

export interface ForegroundOcclusionProfile {
  restoreForeground: boolean;
  preferPartSegmentation: boolean;
  restoreHead: boolean;
  restoreHands: boolean;
  reason: 'none' | 'upper-body' | 'hooded-outer' | 'headwear' | 'accessory';
}

export interface ForegroundOcclusionInput {
  category?: string | null;
  occlusionHint?: string | null;
  name?: string | null;
  description?: string | null;
  assetUrl?: string | null;
}

export const DEFAULT_FOREGROUND_OCCLUSION_PROFILE: ForegroundOcclusionProfile = {
  restoreForeground: false,
  preferPartSegmentation: false,
  restoreHead: false,
  restoreHands: false,
  reason: 'none',
};

const CATEGORY_SET = new Set<GarmentCategory>([
  'top',
  'bottom',
  'dress',
  'outer',
  'accessory',
]);
const OCCLUSION_HINT_SET = new Set<ForegroundOcclusionHint>([
  'none',
  'upper_body',
  'hooded_outer',
  'headwear',
  'accessory',
]);

function normalizeText(value?: string | null): string {
  return (value ?? '').trim().toLowerCase();
}

export function normalizeGarmentCategory(category?: string | null): GarmentCategory | null {
  const normalizedCategory = normalizeText(category);
  return CATEGORY_SET.has(normalizedCategory as GarmentCategory)
    ? (normalizedCategory as GarmentCategory)
    : null;
}

export function normalizeOcclusionHint(
  occlusionHint?: string | null,
): ForegroundOcclusionHint | null {
  const normalizedHint = normalizeText(occlusionHint);
  return OCCLUSION_HINT_SET.has(normalizedHint as ForegroundOcclusionHint)
    ? (normalizedHint as ForegroundOcclusionHint)
    : null;
}

/** 현재 의류에 필요한 전경 복원 전략을 결정한다. */
export function resolveForegroundOcclusionProfile(
  _input: ForegroundOcclusionInput,
): ForegroundOcclusionProfile {
  // 전경 마스킹 복원은 성능 저하와 합성 품질 문제로 시착 서비스에서 전면 비활성화한다.
  return DEFAULT_FOREGROUND_OCCLUSION_PROFILE;
}
