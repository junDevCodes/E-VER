import { create } from 'zustand';
import { describe, expect, it } from 'vitest';

import { createCatalogSlice } from '@/lib/ar/stores/catalogSlice';
import type { CatalogSlice } from '@/lib/ar/stores/catalogSlice';

function createCatalogStore() {
  return create<CatalogSlice>()((...args) => createCatalogSlice(...args));
}

describe('catalogSlice', () => {
  it('초기 상태가 올바르다', () => {
    const store = createCatalogStore();
    const state = store.getState();

    expect(state.garmentLoaded).toBe(false);
    expect(state.garmentError).toBeNull();
    expect(typeof state.garmentUrl).toBe('string');
    expect(state.garmentScaleHint).toBeNull();
    expect(state.garmentRenderAdjustment).not.toBeNull();
    expect(state.garmentOcclusionProfile).toBeDefined();
  });

  it('setGarmentLoaded가 상태를 변경한다', () => {
    const store = createCatalogStore();
    store.getState().setGarmentLoaded(true);
    expect(store.getState().garmentLoaded).toBe(true);
  });

  it('setGarmentError가 에러 메시지를 설정한다', () => {
    const store = createCatalogStore();
    store.getState().setGarmentError('로딩 실패');
    expect(store.getState().garmentError).toBe('로딩 실패');
  });

  it('setGarmentError(null)로 에러를 클리어한다', () => {
    const store = createCatalogStore();
    store.getState().setGarmentError('에러');
    store.getState().setGarmentError(null);
    expect(store.getState().garmentError).toBeNull();
  });

  it('setGarmentUrl이 URL을 변경한다', () => {
    const store = createCatalogStore();
    store.getState().setGarmentUrl('/new/path.glb');
    expect(store.getState().garmentUrl).toBe('/new/path.glb');
  });

  it('setGarmentScaleHint가 스케일을 설정한다', () => {
    const store = createCatalogStore();
    store.getState().setGarmentScaleHint(1.5);
    expect(store.getState().garmentScaleHint).toBe(1.5);
  });

  it('setGarmentRenderAdjustment가 의류 보정값을 설정한다', () => {
    const store = createCatalogStore();
    store.getState().setGarmentRenderAdjustment({
      offsetY: 0.02,
      depthOffset: -0.01,
    });

    expect(store.getState().garmentRenderAdjustment).toEqual({
      offsetY: 0.02,
      depthOffset: -0.01,
    });
  });
});
