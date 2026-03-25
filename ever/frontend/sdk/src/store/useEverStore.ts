"use client";

import { create } from "zustand";

export interface EverState {
  isWebcamActive: boolean;
  activeAvatarUrl: string | null;
  activeGarmentUrl: string | null;

  setWebcamActive: (active: boolean) => void;
  setActiveAvatarUrl: (url: string | null) => void;
  setActiveGarmentUrl: (url: string | null) => void;
}

export const useEverStore = create<EverState>((set) => ({
  isWebcamActive: false,
  activeAvatarUrl: null,
  activeGarmentUrl: null,

  setWebcamActive: (active) => set({ isWebcamActive: active }),
  setActiveAvatarUrl: (url) => set({ activeAvatarUrl: url }),
  setActiveGarmentUrl: (url) => set({ activeGarmentUrl: url }),
}));
