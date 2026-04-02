import { create } from 'zustand';
import { describe, expect, it } from 'vitest';

import { resolveGarmentAsset } from '@/lib/ar/garmentAssetCatalog';
import { createCatalogSlice } from '@/lib/ar/stores/catalogSlice';
import type { CatalogSlice } from '@/lib/ar/stores/catalogSlice';

function createCatalogStore() {
  return create<CatalogSlice>()((...args) => createCatalogSlice(...args));
}

describe('showcase foreground occlusion', () => {
  it('showcase 의류는 전경 복원을 기본 비활성화해야 한다', () => {
    const asset = resolveGarmentAsset('extreme-sweatshirt-brown');

    expect(asset.occlusionProfile.restoreForeground).toBe(false);
    expect(asset.occlusionProfile.preferPartSegmentation).toBe(false);
    expect(asset.occlusionProfile.restoreHead).toBe(false);
    expect(asset.occlusionProfile.restoreHands).toBe(false);
    expect(asset.occlusionProfile.reason).toBe('none');
  });

  it('catalog 기본 상태도 전경 복원 비활성화를 따라야 한다', () => {
    const store = createCatalogStore();
    const profile = store.getState().garmentOcclusionProfile;

    expect(profile.restoreForeground).toBe(false);
    expect(profile.preferPartSegmentation).toBe(false);
    expect(profile.restoreHead).toBe(false);
    expect(profile.restoreHands).toBe(false);
    expect(profile.reason).toBe('none');
  });
});
