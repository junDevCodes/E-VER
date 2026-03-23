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

const HEADWEAR_KEYWORDS = [
  'hat',
  'cap',
  'beanie',
  'visor',
  'helmet',
  'hood',
  'hooded',
  'headwear',
  '모자',
  '캡',
  '비니',
  '챙',
  '후드',
  '후디',
  '두건',
] as const;

const HOOD_KEYWORDS = ['hood', 'hooded', '후드', '후디'] as const;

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

function containsKeyword(text: string, keywords: readonly string[]): boolean {
  return keywords.some((keyword) => text.includes(keyword));
}

/** 현재 의류에 필요한 전경 복원 전략을 결정한다. */
export function resolveForegroundOcclusionProfile(
  input: ForegroundOcclusionInput,
): ForegroundOcclusionProfile {
  const category = normalizeGarmentCategory(input.category);
  const explicitHint = normalizeOcclusionHint(input.occlusionHint);
  const searchableText = [
    normalizeText(input.name),
    normalizeText(input.description),
    normalizeText(input.assetUrl),
  ]
    .filter(Boolean)
    .join(' ');

  const hasHeadwearHint = containsKeyword(searchableText, HEADWEAR_KEYWORDS);
  const hasHoodHint = containsKeyword(searchableText, HOOD_KEYWORDS);

  if (explicitHint === 'none') {
    return DEFAULT_FOREGROUND_OCCLUSION_PROFILE;
  }

  if (explicitHint === 'upper_body') {
    return {
      restoreForeground: true,
      preferPartSegmentation: false,
      restoreHead: false,
      restoreHands: true,
      reason: 'upper-body',
    };
  }

  if (explicitHint === 'hooded_outer') {
    return {
      restoreForeground: true,
      preferPartSegmentation: true,
      restoreHead: true,
      restoreHands: true,
      reason: 'hooded-outer',
    };
  }

  if (explicitHint === 'headwear') {
    return {
      restoreForeground: true,
      preferPartSegmentation: true,
      restoreHead: true,
      restoreHands: false,
      reason: 'headwear',
    };
  }

  if (explicitHint === 'accessory') {
    return {
      restoreForeground: true,
      preferPartSegmentation: true,
      restoreHead: true,
      restoreHands: false,
      reason: 'accessory',
    };
  }

  if (category === 'bottom') {
    return DEFAULT_FOREGROUND_OCCLUSION_PROFILE;
  }

  if (category === 'accessory') {
    return {
      restoreForeground: true,
      preferPartSegmentation: true,
      restoreHead: true,
      restoreHands: false,
      reason: hasHeadwearHint ? 'headwear' : 'accessory',
    };
  }

  if (category === 'outer') {
    if (hasHoodHint || hasHeadwearHint) {
      return {
        restoreForeground: true,
        preferPartSegmentation: true,
        restoreHead: true,
        restoreHands: true,
        reason: hasHoodHint ? 'hooded-outer' : 'headwear',
      };
    }

    return {
      restoreForeground: true,
      preferPartSegmentation: false,
      restoreHead: false,
      restoreHands: true,
      reason: 'upper-body',
    };
  }

  if (category === 'top' || category === 'dress') {
    return {
      restoreForeground: true,
      preferPartSegmentation: false,
      restoreHead: false,
      restoreHands: true,
      reason: 'upper-body',
    };
  }

  if (hasHoodHint || hasHeadwearHint) {
    return {
      restoreForeground: true,
      preferPartSegmentation: true,
      restoreHead: true,
      restoreHands: hasHoodHint,
      reason: hasHoodHint ? 'hooded-outer' : 'headwear',
    };
  }

  return DEFAULT_FOREGROUND_OCCLUSION_PROFILE;
}
