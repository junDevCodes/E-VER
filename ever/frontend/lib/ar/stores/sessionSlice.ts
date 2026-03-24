/** 피팅 세션 상태 슬라이스.
 *
 * 세션 ID, 활성 상태, 시작 시각을 관리한다.
 */
import type { StateCreator } from 'zustand';

export interface SessionSlice {
  /** 현재 활성 피팅 세션 ID (서버 발급). */
  activeSessionId: string | null;
  setActiveSessionId: (id: string | null) => void;
  /** 세션이 진행 중인지 여부. */
  sessionActive: boolean;
  setSessionActive: (active: boolean) => void;
  /** 세션 시작 시각 (Date.now() 밀리초). duration 계산에 사용. */
  sessionStartedAt: number | null;
  setSessionStartedAt: (timestamp: number | null) => void;
  /** 게스트 모드 여부. 현재는 항상 true, 향후 인증 시스템 추가 시 false로 전환. */
  isGuest: boolean;
  setIsGuest: (guest: boolean) => void;
  /** 사용자의 신체 데이터 저장 동의 여부. */
  bodyDataConsent: boolean;
  setBodyDataConsent: (consent: boolean) => void;
}

export const createSessionSlice: StateCreator<SessionSlice, [], [], SessionSlice> = (
  set,
) => ({
  activeSessionId: null,
  setActiveSessionId: (id) => set({ activeSessionId: id }),
  sessionActive: false,
  setSessionActive: (active) => set({ sessionActive: active }),
  sessionStartedAt: null,
  setSessionStartedAt: (timestamp) => set({ sessionStartedAt: timestamp }),
  isGuest: true,
  setIsGuest: (guest) => set({ isGuest: guest }),
  bodyDataConsent: false,
  setBodyDataConsent: (consent) => set({ bodyDataConsent: consent }),
});
