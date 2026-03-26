import { create } from "zustand";

export type TransitionStep =
  | "idle"
  | "capture_and_detach"
  | "flight_and_dock"
  | "rewind_at_dock"
  | "dim_and_navigate"
  | "extend_to_sidebar"
  | "return_to_origin"
  | "brighten";

export interface DOMRectLike {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface FilmTransitionState {
  isActive: boolean;
  step: TransitionStep;
  targetHref: string | null;
  originRect: DOMRectLike | null;
  triggerTransition: (href: string, rect?: DOMRectLike) => void;
  setStep: (step: TransitionStep) => void;
  completeTransition: () => void;
}

export const useFilmTransition = create<FilmTransitionState>((set) => ({
  isActive: false,
  step: "idle",
  targetHref: null,
  originRect: null,

  triggerTransition: (href, rect) => {
    set((state) => {
      if (state.isActive) return state;
      // 기본적으로 화면 중앙 좌측을 fallback으로 설정
      const safeRect = rect || { top: window.innerHeight / 2 - 30, left: 0, width: 60, height: 50 };
      return { 
        isActive: true, 
        step: "capture_and_detach", 
        targetHref: href,
        originRect: safeRect
      };
    });
  },

  setStep: (step) => set({ step }),

  completeTransition: () =>
    set({ isActive: false, step: "idle", targetHref: null, originRect: null }),
}));
