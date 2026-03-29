import {
  resolveForegroundOcclusionProfile,
  type ForegroundOcclusionProfile,
} from '@/lib/ar/compositing/occlusionProfile';

export interface GarmentAsset {
  slug: string;
  name: string;
  modelUrl: string;
  scaleHint: number | null;
  occlusionProfile: ForegroundOcclusionProfile;
}

// 쇼케이스용 GLB는 아직 백엔드/파이프라인이 아니라 frontend public 자산으로 제공한다.
// 따라서 아래 URL은 Next.js public 루트 기준이며 실제 파일은
// `ever/frontend/public/models/garments/<slug>.glb` 경로에 있어야 한다.
const GARMENT_MODEL_BASE_PATH = '/models/garments';
const DEFAULT_GARMENT_SLUG = 'oversized-logo-hoodie';
const DEFAULT_GARMENT_NAME = 'Extreme sweat shirt';
const DEFAULT_GARMENT_MODEL_URL =
  `${GARMENT_MODEL_BASE_PATH}/${DEFAULT_GARMENT_SLUG}.glb`;

const SUPPORTED_SHOWCASE_GARMENT_SLUGS = new Set([
  'oversized-logo-hoodie',
  'extreme-sweatshirt-brown',
  'extreme-sweatshirt-cream',
  'extreme-sweatshirt-lavender',
  'extreme-sweatshirt-sage',
  'extreme-sweatshirt-blue',
]);

function createGarmentAsset(slug: string, name: string): GarmentAsset {
  const modelUrl = `${GARMENT_MODEL_BASE_PATH}/${slug}.glb`;
  return {
    slug,
    name,
    modelUrl,
    scaleHint: null,
    occlusionProfile: resolveForegroundOcclusionProfile({
      category: 'top',
      occlusionHint: 'upper_body',
      name,
      description: 'showcase 피팅에서 공통으로 사용하는 의류 GLB입니다.',
      assetUrl: modelUrl,
    }),
  };
}

export const DEFAULT_GARMENT_ASSET: GarmentAsset = createGarmentAsset(
  DEFAULT_GARMENT_SLUG,
  DEFAULT_GARMENT_NAME,
);

export const SHOWCASE_GARMENT_ASSETS: GarmentAsset[] = [DEFAULT_GARMENT_ASSET];

export function resolveGarmentAsset(slug?: string | null): GarmentAsset {
  if (!slug) {
    return DEFAULT_GARMENT_ASSET;
  }

  if (SUPPORTED_SHOWCASE_GARMENT_SLUGS.has(slug)) {
    return createGarmentAsset(slug, slug);
  }

  return DEFAULT_GARMENT_ASSET;
}

export function resolveGarmentModelUrl(slug?: string | null): string {
  return resolveGarmentAsset(slug).modelUrl;
}
