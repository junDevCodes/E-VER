import { create } from "zustand";
import type { GarmentAssetMeta, RenderMode } from "../types";

interface ARState {
  renderMode: RenderMode;
  setRenderMode: (mode: RenderMode) => void;

  garment: GarmentAssetMeta;
  setGarmentImageUrl: (url: string | null) => void;
  setGarmentGlbUrl: (url: string | null) => void;
  setConversionStatus: (
    status: GarmentAssetMeta["conversionStatus"],
    error?: string,
  ) => void;

  /** VRM avatar model URL (public directory) */
  vrmUrl: string | null;
  setVrmUrl: (url: string | null) => void;

  /** Debug flags */
  showPoseLandmarks: boolean;
  togglePoseLandmarks: () => void;
  showSkeleton: boolean;
  toggleSkeleton: () => void;
  mockVideo: boolean;
  toggleMockVideo: () => void;

  /** Performance metrics for 3D mode */
  poseMs: number;
  setPoseMs: (ms: number) => void;
  boneMs: number;
  setBoneMs: (ms: number) => void;
  gpuTier: number;
  setGpuTier: (tier: number) => void;
}

const defaultGarment: GarmentAssetMeta = {
  imageUrl: null,
  glbUrl: "/garment.glb",
  is3D: true,
  conversionStatus: "idle",
};

export const useARStore = create<ARState>((set) => ({
  renderMode: "ar3d",
  setRenderMode: (mode) => set({ renderMode: mode }),

  garment: { ...defaultGarment },
  setGarmentImageUrl: (url) =>
    set((s) => ({
      garment: { ...s.garment, imageUrl: url, is3D: false, glbUrl: null },
    })),
  setGarmentGlbUrl: (url) =>
    set((s) => ({
      garment: { ...s.garment, glbUrl: url, is3D: true },
    })),
  setConversionStatus: (status, error) =>
    set((s) => ({
      garment: { ...s.garment, conversionStatus: status, error },
    })),

  vrmUrl: "/models/avatar.vrm",
  setVrmUrl: (url) => set({ vrmUrl: url }),

  showPoseLandmarks: false,
  togglePoseLandmarks: () =>
    set((s) => ({ showPoseLandmarks: !s.showPoseLandmarks })),
  showSkeleton: false,
  toggleSkeleton: () => set((s) => ({ showSkeleton: !s.showSkeleton })),
  mockVideo: false,
  toggleMockVideo: () => set((s) => ({ mockVideo: !s.mockVideo })),

  poseMs: 0,
  setPoseMs: (ms) => set({ poseMs: ms }),
  boneMs: 0,
  setBoneMs: (ms) => set({ boneMs: ms }),
  gpuTier: 2,
  setGpuTier: (tier) => set({ gpuTier: tier }),
}));
