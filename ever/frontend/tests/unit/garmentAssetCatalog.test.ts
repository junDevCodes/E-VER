import { describe, expect, it } from 'vitest';

import {
  DEFAULT_GARMENT_ASSET,
  resolveGarmentAsset,
  resolveGarmentModelUrl,
} from '@/lib/ar/garmentAssetCatalog';

describe('garmentAssetCatalog', () => {
  it('showcase 의류는 public 정적 GLB 경로를 사용해야 한다', () => {
    expect(resolveGarmentModelUrl('extreme-sweatshirt-brown')).toBe(
      '/models/garments/extreme-sweatshirt-brown.glb',
    );
    expect(DEFAULT_GARMENT_ASSET.modelUrl).toBe(
      '/models/garments/oversized-logo-hoodie.glb',
    );
  });

  it('showcase 의류는 기본 보정값을 포함해야 한다', () => {
    expect(resolveGarmentAsset('extreme-sweatshirt-brown').renderAdjustment).toEqual({
      offsetY: 0.018,
      depthOffset: -0.012,
    });
    expect(DEFAULT_GARMENT_ASSET.renderAdjustment).toEqual({
      offsetY: 0.022,
      depthOffset: -0.015,
    });
  });

  it('지원하지 않는 slug는 기본 showcase 의류로 폴백해야 한다', () => {
    expect(resolveGarmentAsset('unknown-slug').slug).toBe('oversized-logo-hoodie');
  });
});
