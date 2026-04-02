/** UI 상태 슬라이스. */
import type { StateCreator } from 'zustand';

import type { ClothParams } from '@/types/physics';
import { DEFAULT_CLOTH_PARAMS } from '@/types/physics';

export interface UiSlice {
  debugMode: boolean;
  toggleDebug: () => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  measurementPanelOpen: boolean;
  setMeasurementPanelOpen: (open: boolean) => void;

  // 디버그 모드 세부 토글
  debugShowPose: boolean;
  setDebugShowPose: (show: boolean) => void;
  debugShowGarment: boolean;
  setDebugShowGarment: (show: boolean) => void;
  debugShowSegmentation: boolean;
  setDebugShowSegmentation: (show: boolean) => void;

  // 물리 시뮬레이션 제어
  physicsEnabled: boolean;
  setPhysicsEnabled: (enabled: boolean) => void;
  clothParams: ClothParams;
  setClothParams: (params: Partial<ClothParams>) => void;
  physicsResetVersion: number;
  incrementPhysicsReset: () => void;
}

export const createUiSlice: StateCreator<UiSlice, [], [], UiSlice> = (set) => ({
  debugMode: false,
  toggleDebug: () => set((state) => ({ debugMode: !state.debugMode })),
  sidebarOpen: false,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  measurementPanelOpen: false,
  setMeasurementPanelOpen: (open) => set({ measurementPanelOpen: open }),

  // 디버그 모드 세부 토글
  debugShowPose: true,
  setDebugShowPose: (show) => set({ debugShowPose: show }),
  debugShowGarment: true,
  setDebugShowGarment: (show) => set({ debugShowGarment: show }),
  debugShowSegmentation: false,
  setDebugShowSegmentation: (show) => set({ debugShowSegmentation: show }),

  physicsEnabled: true,
  setPhysicsEnabled: (enabled) => set({ physicsEnabled: enabled }),
  clothParams: { ...DEFAULT_CLOTH_PARAMS },
  setClothParams: (params) =>
    set((state) => ({ clothParams: { ...state.clothParams, ...params } })),
  physicsResetVersion: 0,
  incrementPhysicsReset: () =>
    set((state) => ({ physicsResetVersion: state.physicsResetVersion + 1 })),
});
