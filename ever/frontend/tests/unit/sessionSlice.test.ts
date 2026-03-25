import { create } from 'zustand';
import { describe, expect, it } from 'vitest';

import { createSessionSlice } from '@/lib/ar/stores/sessionSlice';
import type { SessionSlice } from '@/lib/ar/stores/sessionSlice';

function createSessionStore() {
  return create<SessionSlice>()((...args) => createSessionSlice(...args));
}

describe('sessionSlice', () => {
  it('초기 상태가 올바르다', () => {
    const store = createSessionStore();
    const state = store.getState();

    expect(state.activeSessionId).toBeNull();
    expect(state.sessionActive).toBe(false);
    expect(state.sessionStartedAt).toBeNull();
    expect(state.isGuest).toBe(true);
    expect(state.bodyDataConsent).toBe(false);
  });

  it('setActiveSessionId가 세션 ID를 설정한다', () => {
    const store = createSessionStore();
    store.getState().setActiveSessionId('session-123');
    expect(store.getState().activeSessionId).toBe('session-123');
  });

  it('setSessionActive가 활성 상태를 변경한다', () => {
    const store = createSessionStore();
    store.getState().setSessionActive(true);
    expect(store.getState().sessionActive).toBe(true);
  });

  it('setSessionStartedAt이 타임스탬프를 설정한다', () => {
    const store = createSessionStore();
    const now = Date.now();
    store.getState().setSessionStartedAt(now);
    expect(store.getState().sessionStartedAt).toBe(now);
  });

  it('setIsGuest가 게스트 모드를 변경한다', () => {
    const store = createSessionStore();
    store.getState().setIsGuest(false);
    expect(store.getState().isGuest).toBe(false);
  });

  it('setBodyDataConsent가 동의 상태를 변경한다', () => {
    const store = createSessionStore();
    store.getState().setBodyDataConsent(true);
    expect(store.getState().bodyDataConsent).toBe(true);
  });

  it('세션 라이프사이클: 시작 → ID 설정 → 종료', () => {
    const store = createSessionStore();

    store.getState().setSessionActive(true);
    store.getState().setSessionStartedAt(1000);
    store.getState().setActiveSessionId('s-abc');

    expect(store.getState().sessionActive).toBe(true);
    expect(store.getState().activeSessionId).toBe('s-abc');

    // 세션 종료
    store.getState().setSessionActive(false);
    store.getState().setActiveSessionId(null);
    store.getState().setSessionStartedAt(null);

    expect(store.getState().sessionActive).toBe(false);
    expect(store.getState().activeSessionId).toBeNull();
  });
});
