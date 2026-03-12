import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { create } from 'zustand';

import type {
  BodyMeasurements,
  GarmentScaleParams,
  SilhouetteWidths,
  SizeRecommendation,
} from '@/types/measurement';
import type { ClothParams } from '@/types/physics';
import { DEFAULT_CLOTH_PARAMS } from '@/types/physics';
import type { PoseRig } from '@/types/pose';

type PoseTrackingState = {
  landmarks: NormalizedLandmark[] | null;
  poseRig: PoseRig | null;
  poseConfidence: number;
  poseFps: number;
  isTracking: boolean;
  silhouetteWidths: SilhouetteWidths | null;
  poseFrameWidth: number;
  poseFrameHeight: number;
};

export interface AppState {
  // === 웹캠 ===
  webcamReady: boolean;
  setWebcamReady: (ready: boolean) => void;
  webcamError: string | null;
  setWebcamError: (error: string | null) => void;

  // === GLB 모델 ===
  garmentLoaded: boolean;
  setGarmentLoaded: (loaded: boolean) => void;
  garmentError: string | null;
  setGarmentError: (error: string | null) => void;
  garmentUrl: string;
  setGarmentUrl: (url: string) => void;
  garmentScaleHint: number | null;
  setGarmentScaleHint: (scaleHint: number | null) => void;

  // === 포즈 ===
  landmarks: NormalizedLandmark[] | null;
  setLandmarks: (landmarks: NormalizedLandmark[] | null) => void;
  poseRig: PoseRig | null;
  setPoseRig: (rig: PoseRig | null) => void;
  poseConfidence: number;
  setPoseConfidence: (confidence: number) => void;
  poseFps: number;
  setPoseFps: (fps: number) => void;
  isTracking: boolean;
  setIsTracking: (tracking: boolean) => void;
  silhouetteWidths: SilhouetteWidths | null;
  setSilhouetteWidths: (silhouetteWidths: SilhouetteWidths | null) => void;
  poseFrameWidth: number;
  poseFrameHeight: number;
  setPoseFrameSize: (width: number, height: number) => void;
  setPoseTrackingState: (state: Partial<PoseTrackingState>) => void;

  // === 측정 ===
  measurements: BodyMeasurements | null;
  setMeasurements: (m: BodyMeasurements | null) => void;
  sizeRecommendation: SizeRecommendation | null;
  setSizeRecommendation: (s: SizeRecommendation | null) => void;
  garmentScale: GarmentScaleParams | null;
  setGarmentScale: (s: GarmentScaleParams | null) => void;
  isMeasuring: boolean;
  setIsMeasuring: (measuring: boolean) => void;

  // === 물리 ===
  physicsEnabled: boolean;
  setPhysicsEnabled: (enabled: boolean) => void;
  clothParams: ClothParams;
  setClothParams: (params: Partial<ClothParams>) => void;

  // === UI ===
  debugMode: boolean;
  toggleDebug: () => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  measurementPanelOpen: boolean;
  setMeasurementPanelOpen: (open: boolean) => void;
  physicsResetVersion: number;
  incrementPhysicsReset: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  // === 웹캠 ===
  webcamReady: false,
  setWebcamReady: (ready) => set({ webcamReady: ready }),
  webcamError: null,
  setWebcamError: (error) => set({ webcamError: error }),

  // === GLB 모델 ===
  garmentLoaded: false,
  setGarmentLoaded: (loaded) => set({ garmentLoaded: loaded }),
  garmentError: null,
  setGarmentError: (error) => set({ garmentError: error }),
  garmentUrl: '/static/rigged/sample_20260311_rigged.glb',
  setGarmentUrl: (url) => set({ garmentUrl: url }),
  garmentScaleHint: null,
  setGarmentScaleHint: (scaleHint) => set({ garmentScaleHint: scaleHint }),

  // === 포즈 ===
  landmarks: null,
  setLandmarks: (landmarks) => set({ landmarks }),
  poseRig: null,
  setPoseRig: (rig) => set({ poseRig: rig }),
  poseConfidence: 0,
  setPoseConfidence: (confidence) => set({ poseConfidence: confidence }),
  poseFps: 0,
  setPoseFps: (fps) => set({ poseFps: fps }),
  isTracking: false,
  setIsTracking: (tracking) => set({ isTracking: tracking }),
  silhouetteWidths: null,
  setSilhouetteWidths: (silhouetteWidths) => set({ silhouetteWidths }),
  poseFrameWidth: 0,
  poseFrameHeight: 0,
  setPoseFrameSize: (width, height) =>
    set({ poseFrameWidth: width, poseFrameHeight: height }),
  setPoseTrackingState: (state) => set(state),

  // === 측정 ===
  measurements: null,
  setMeasurements: (m) => set({ measurements: m }),
  sizeRecommendation: null,
  setSizeRecommendation: (s) => set({ sizeRecommendation: s }),
  garmentScale: null,
  setGarmentScale: (s) => set({ garmentScale: s }),
  isMeasuring: false,
  setIsMeasuring: (measuring) => set({ isMeasuring: measuring }),

  // === 물리 ===
  physicsEnabled: true,
  setPhysicsEnabled: (enabled) => set({ physicsEnabled: enabled }),
  clothParams: { ...DEFAULT_CLOTH_PARAMS },
  setClothParams: (params) =>
    set((state) => ({ clothParams: { ...state.clothParams, ...params } })),

  // === UI ===
  debugMode: false,
  toggleDebug: () => set((state) => ({ debugMode: !state.debugMode })),
  sidebarOpen: false,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  measurementPanelOpen: false,
  setMeasurementPanelOpen: (open) => set({ measurementPanelOpen: open }),
  physicsResetVersion: 0,
  incrementPhysicsReset: () =>
    set((state) => ({ physicsResetVersion: state.physicsResetVersion + 1 })),
}));
