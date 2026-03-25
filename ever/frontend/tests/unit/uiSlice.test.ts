import { create } from 'zustand';
import { describe, expect, it } from 'vitest';

import { createUiSlice } from '@/lib/ar/stores/uiSlice';
import type { UiSlice } from '@/lib/ar/stores/uiSlice';
import { DEFAULT_CLOTH_PARAMS } from '@/types/physics';

function createUiStore() {
  return create<UiSlice>()((...args) => createUiSlice(...args));
}

describe('uiSlice', () => {
  it('초기 상태가 올바르다', () => {
    const store = createUiStore();
    const state = store.getState();

    expect(state.debugMode).toBe(false);
    expect(state.sidebarOpen).toBe(false);
    expect(state.measurementPanelOpen).toBe(false);
    expect(state.physicsEnabled).toBe(true);
    expect(state.physicsResetVersion).toBe(0);
    expect(state.clothParams).toEqual(DEFAULT_CLOTH_PARAMS);
  });

  it('toggleDebug가 debugMode를 반전시킨다', () => {
    const store = createUiStore();
    expect(store.getState().debugMode).toBe(false);

    store.getState().toggleDebug();
    expect(store.getState().debugMode).toBe(true);

    store.getState().toggleDebug();
    expect(store.getState().debugMode).toBe(false);
  });

  it('setSidebarOpen이 사이드바 상태를 변경한다', () => {
    const store = createUiStore();
    store.getState().setSidebarOpen(true);
    expect(store.getState().sidebarOpen).toBe(true);
  });

  it('setMeasurementPanelOpen이 패널 상태를 변경한다', () => {
    const store = createUiStore();
    store.getState().setMeasurementPanelOpen(true);
    expect(store.getState().measurementPanelOpen).toBe(true);
  });

  it('setPhysicsEnabled가 물리 시뮬레이션을 토글한다', () => {
    const store = createUiStore();
    store.getState().setPhysicsEnabled(false);
    expect(store.getState().physicsEnabled).toBe(false);
  });

  it('setClothParams가 기존 파라미터에 부분 병합한다', () => {
    const store = createUiStore();
    store.getState().setClothParams({ gravity: -5.0, damping: 0.5 });

    const params = store.getState().clothParams;
    expect(params.gravity).toBe(-5.0);
    expect(params.damping).toBe(0.5);
    // 나머지 파라미터는 유지
    expect(params.stiffness).toBe(DEFAULT_CLOTH_PARAMS.stiffness);
    expect(params.iterations).toBe(DEFAULT_CLOTH_PARAMS.iterations);
  });

  it('incrementPhysicsReset이 버전을 1씩 증가시킨다', () => {
    const store = createUiStore();
    expect(store.getState().physicsResetVersion).toBe(0);

    store.getState().incrementPhysicsReset();
    expect(store.getState().physicsResetVersion).toBe(1);

    store.getState().incrementPhysicsReset();
    expect(store.getState().physicsResetVersion).toBe(2);
  });
});
