/** 피팅 세션 생명주기를 관리하는 훅.
 *
 * - 의류 선택 시 세션을 생성한다.
 * - 다른 의류 선택 또는 언마운트 시 기존 세션을 종료(duration 기록)한다.
 * - API 실패 시에도 시착 경험에 영향을 주지 않는다 (fire-and-forget).
 */
import { useCallback, useEffect, useRef } from 'react';

import {
  createFittingSession,
  updateFittingSession,
} from '@/lib/ar/api';
import { useAppStore } from '@/lib/ar/store';

/** API 기본 URL을 구성한다 (sendBeacon 용). */
function resolveApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  return configured ?? (process.env.NODE_ENV === 'development' ? 'http://localhost:8000' : '');
}

export function useFittingSession(
  garmentId: string | null,
  bodyPresetId: string | null,
): void {
  // 스토어에서 세션 상태와 setter를 가져온다
  const activeSessionId = useAppStore((s) => s.activeSessionId);
  const setActiveSessionId = useAppStore((s) => s.setActiveSessionId);
  const sessionStartedAt = useAppStore((s) => s.sessionStartedAt);
  const setSessionStartedAt = useAppStore((s) => s.setSessionStartedAt);
  const setSessionActive = useAppStore((s) => s.setSessionActive);
  const bodyDataConsent = useAppStore((s) => s.bodyDataConsent);

  // 현재 활성 세션 정보를 ref로 관리한다 (cleanup / beforeunload에서 사용)
  const activeSessionRef = useRef<{
    sessionId: string;
    startedAt: number;
  } | null>(null);
  const latestBodyPresetIdRef = useRef<string | null>(bodyPresetId);
  const latestBodyDataConsentRef = useRef<boolean>(bodyDataConsent);

  // activeSessionId / sessionStartedAt이 변경될 때 ref를 동기화한다
  useEffect(() => {
    if (activeSessionId && sessionStartedAt) {
      activeSessionRef.current = {
        sessionId: activeSessionId,
        startedAt: sessionStartedAt,
      };
    } else {
      activeSessionRef.current = null;
    }
  }, [activeSessionId, sessionStartedAt]);

  useEffect(() => {
    latestBodyPresetIdRef.current = bodyPresetId;
  }, [bodyPresetId]);

  useEffect(() => {
    latestBodyDataConsentRef.current = bodyDataConsent;
  }, [bodyDataConsent]);

  /** 현재 세션을 종료한다 (duration_seconds 기록). */
  const endCurrentSession = useCallback(async () => {
    const session = activeSessionRef.current;
    if (!session) return;

    const durationSeconds = Math.round(
      (Date.now() - session.startedAt) / 1000,
    );

    // 상태를 먼저 초기화하여 중복 종료를 방지한다
    setActiveSessionId(null);
    setSessionStartedAt(null);
    setSessionActive(false);
    activeSessionRef.current = null;

    // 서버에 duration 업데이트 (fire-and-forget)
    try {
      await updateFittingSession(session.sessionId, {
        duration_seconds: durationSeconds,
      });
    } catch {
      // 업데이트 실패해도 사용자 경험에 영향 없음
      console.warn('피팅 세션 종료 업데이트 실패');
    }
  }, [setActiveSessionId, setSessionStartedAt, setSessionActive]);

  /** 새 세션을 시작한다. */
  const startNewSession = useCallback(
    async (id: string) => {
      try {
        const session = await createFittingSession({
          garment_id: id,
          body_preset_id: latestBodyPresetIdRef.current,
          body_data_consent: latestBodyDataConsentRef.current,
        });

        setActiveSessionId(session.id);
        setSessionStartedAt(Date.now());
        setSessionActive(true);
      } catch {
        // 세션 생성 실패해도 시착은 계속 진행한다
        console.warn('피팅 세션 생성 실패');
      }
    },
    [setActiveSessionId, setSessionStartedAt, setSessionActive],
  );

  // garmentId가 변경될 때 세션을 교체한다
  useEffect(() => {
    if (!garmentId) return;

    let cancelled = false;

    const switchSession = async (): Promise<void> => {
      // 기존 세션 종료
      await endCurrentSession();

      if (cancelled) return;

      // 새 세션 시작
      await startNewSession(garmentId);
    };

    void switchSession();

    return () => {
      cancelled = true;
    };
  }, [garmentId, endCurrentSession, startNewSession]);

  // body preset이 확정되면 현재 세션에 메타데이터를 동기화한다.
  useEffect(() => {
    if (!activeSessionId) {
      return;
    }

    void updateFittingSession(activeSessionId, {
      body_preset_id: bodyPresetId,
    }).catch(() => {
      console.warn('피팅 세션 body preset 동기화 실패');
    });
  }, [activeSessionId, bodyPresetId]);

  useEffect(() => {
    if (!activeSessionId) {
      return;
    }

    void updateFittingSession(activeSessionId, {
      body_data_consent: bodyDataConsent,
    }).catch(() => {
      console.warn('피팅 세션 동의 상태 동기화 실패');
    });
  }, [activeSessionId, bodyDataConsent]);

  // 페이지 이탈 시 세션 종료 (beforeunload)
  useEffect(() => {
    const handleBeforeUnload = (): void => {
      const session = activeSessionRef.current;
      if (!session) return;

      const durationSeconds = Math.round(
        (Date.now() - session.startedAt) / 1000,
      );

      // sendBeacon으로 비동기 종료 요청을 보낸다
      const apiBase = resolveApiBase();
      const url = `${apiBase}/api/v1/fitting-sessions/${session.sessionId}`;

      navigator.sendBeacon(
        url,
        new Blob(
          [JSON.stringify({ duration_seconds: durationSeconds })],
          { type: 'application/json' },
        ),
      );
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  // 컴포넌트 언마운트 시 세션을 종료한다
  useEffect(() => {
    return () => {
      void endCurrentSession();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
