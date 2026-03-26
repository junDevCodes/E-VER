import { create } from "zustand";

export interface PoseLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
  presence?: number;
}

export interface EverState {
  isWebcamActive: boolean;
  activeGarmentUrl: string | null;
  landmarks: PoseLandmark[] | null;
  worldLandmarks: PoseLandmark[] | null;
  fitResult: {
    type: "slim" | "regular" | "oversize" | null;
    suitability: number; // 0 ~ 100
  } | null;

  setWebcamActive: (active: boolean) => void;
  setActiveGarmentUrl: (url: string | null) => void;
  setLandmarks: (landmarks: PoseLandmark[] | null, worldLandmarks: PoseLandmark[] | null) => void;
  setFitResult: (result: EverState["fitResult"]) => void;
}

export const useEverStore = create<EverState>((set) => ({
  isWebcamActive: false,
  activeGarmentUrl: null,
  landmarks: null,
  worldLandmarks: null,
  fitResult: null,

  setWebcamActive: (active) => set({ isWebcamActive: active }),
  setActiveGarmentUrl: (url) => set({ activeGarmentUrl: url }),
  setLandmarks: (landmarks, worldLandmarks) => set({ landmarks, worldLandmarks }),
  setFitResult: (result) => set({ fitResult: result }),
}));
