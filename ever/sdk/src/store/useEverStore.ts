import { create } from "zustand";

export interface EverState {
  isWebcamActive: boolean;
  activeAvatarUrl: string | null;
  activeGarmentUrl: string | null;
  fitResult: {
    type: "slim" | "regular" | "oversize" | null;
    suitability: number; // 0 ~ 100
  } | null;

  setWebcamActive: (active: boolean) => void;
  setActiveAvatarUrl: (url: string | null) => void;
  setActiveGarmentUrl: (url: string | null) => void;
  setFitResult: (result: EverState["fitResult"]) => void;
}

export const useEverStore = create<EverState>((set) => ({
  isWebcamActive: false,
  activeAvatarUrl: null,
  activeGarmentUrl: null,
  fitResult: null,

  setWebcamActive: (active) => set({ isWebcamActive: active }),

  setActiveAvatarUrl: (url) => set({ activeAvatarUrl: url }),
  setActiveGarmentUrl: (url) => set({ activeGarmentUrl: url }),
  setFitResult: (result) => set({ fitResult: result }),
}));
