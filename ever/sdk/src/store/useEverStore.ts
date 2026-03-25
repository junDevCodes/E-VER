import { create } from "zustand";

interface PoseLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface EverState {
  isWebcamActive: boolean;
  activeAvatarUrl: string | null;
  activeGarmentUrl: string | null;
  landmarks: PoseLandmark[] | null; // MediaPipe Pose landmarks
  worldLandmarks: PoseLandmark[] | null; // MediaPipe Pose world landmarks
  fitResult: {
    type: "slim" | "regular" | "oversize" | null;
    suitability: number; // 0 ~ 100
  } | null;

  setWebcamActive: (active: boolean) => void;
  setActiveAvatarUrl: (url: string | null) => void;
  setActiveGarmentUrl: (url: string | null) => void;
  setLandmarks: (landmarks: PoseLandmark[] | null, worldLandmarks: PoseLandmark[] | null) => void;
  setFitResult: (result: EverState["fitResult"]) => void;
}

export const useEverStore = create<EverState>((set) => ({
  isWebcamActive: false,
  activeAvatarUrl: null,
  activeGarmentUrl: null,
  landmarks: null,
  worldLandmarks: null,
  fitResult: null,

  setWebcamActive: (active) => set({ isWebcamActive: active }),
  setActiveAvatarUrl: (url) => set({ activeAvatarUrl: url }),
  setActiveGarmentUrl: (url) => set({ activeGarmentUrl: url }),
  setLandmarks: (landmarks, worldLandmarks) => set({ landmarks, worldLandmarks }),
  setFitResult: (result) => set({ fitResult: result }),
}));
