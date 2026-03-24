'use client';

import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import {
  type CurrentUser,
  type LoginPayload,
} from '@/lib/ar/api';
import {
  AuthApiError,
  loginWithEmail,
  persistAuthSession,
} from '@/lib/api/auth';
import { useAppStore } from '@/lib/ar/store';

interface UserSessionState {
  accessToken: string | null;
  refreshToken: null;
  user: CurrentUser | null;
  isReady: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  login: (payload: LoginPayload) => Promise<boolean>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export function useUserSession(): UserSessionState {
  const {
    accessToken,
    isAuthenticated,
    isReady,
    logout: logoutAuthSession,
    user,
  } = useAuth();
  const setBodyDataConsent = useAppStore((state) => state.setBodyDataConsent);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const login = useCallback(
    async (payload: LoginPayload): Promise<boolean> => {
      setIsPending(true);
      setError(null);

      try {
        const session = await loginWithEmail(payload);
        persistAuthSession(session);
        setBodyDataConsent(false);
        return true;
      } catch (loginError) {
        setBodyDataConsent(false);
        setError(
          loginError instanceof AuthApiError
            ? loginError.message
            : '로그인에 실패했습니다.',
        );
        return false;
      } finally {
        setIsPending(false);
      }
    },
    [setBodyDataConsent],
  );

  const logout = useCallback(async (): Promise<void> => {
    setBodyDataConsent(false);
    await logoutAuthSession();
  }, [logoutAuthSession, setBodyDataConsent]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return useMemo(
    () => ({
      accessToken,
      refreshToken: null,
      user,
      isReady,
      isAuthenticated,
      isLoading: !isReady || isPending,
      error,
      login,
      logout,
      clearError,
    }),
    [
      accessToken,
      user,
      isReady,
      isAuthenticated,
      isPending,
      error,
      login,
      logout,
      clearError,
    ],
  );
}
