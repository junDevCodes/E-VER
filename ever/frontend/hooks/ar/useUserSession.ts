'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  fetchCurrentUser,
  loginUser,
  logoutUser,
  refreshAccessToken,
  type CurrentUser,
  type LoginPayload,
} from '@/lib/ar/api';
import {
  clearStoredAuthTokens,
  readStoredAuthTokens,
  writeStoredAuthTokens,
} from '@/lib/ar/authStorage';
import { useAppStore } from '@/lib/ar/store';

interface UserSessionState {
  accessToken: string | null;
  refreshToken: string | null;
  user: CurrentUser | null;
  isReady: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  login: (payload: LoginPayload) => Promise<boolean>;
  logout: () => Promise<void>;
  clearError: () => void;
}

async function resolveAuthenticatedSession(
  accessToken: string,
  refreshToken: string,
): Promise<{
  accessToken: string;
  refreshToken: string;
  user: CurrentUser;
}> {
  try {
    const user = await fetchCurrentUser(accessToken);
    return { accessToken, refreshToken, user };
  } catch {
    const refreshed = await refreshAccessToken(refreshToken);
    const user = await fetchCurrentUser(refreshed.accessToken);
    return {
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      user,
    };
  }
}

export function useUserSession(): UserSessionState {
  const setIsGuest = useAppStore((state) => state.setIsGuest);
  const setBodyDataConsent = useAppStore((state) => state.setBodyDataConsent);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    const storedTokens = readStoredAuthTokens();

    if (storedTokens === null) {
      setIsGuest(true);
      setBodyDataConsent(false);
      setIsReady(true);
      return () => {
        disposed = true;
      };
    }

    setIsLoading(true);

    void resolveAuthenticatedSession(
      storedTokens.accessToken,
      storedTokens.refreshToken,
    )
      .then((session) => {
        if (disposed) {
          return;
        }

        setAccessToken(session.accessToken);
        setRefreshToken(session.refreshToken);
        setUser(session.user);
        setIsGuest(false);
        writeStoredAuthTokens({
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
        });
      })
      .catch(() => {
        if (disposed) {
          return;
        }

        clearStoredAuthTokens();
        setAccessToken(null);
        setRefreshToken(null);
        setUser(null);
        setIsGuest(true);
        setBodyDataConsent(false);
      })
      .finally(() => {
        if (disposed) {
          return;
        }

        setIsLoading(false);
        setIsReady(true);
      });

    return () => {
      disposed = true;
    };
  }, [setBodyDataConsent, setIsGuest]);

  const login = useCallback(
    async (payload: LoginPayload): Promise<boolean> => {
      setIsLoading(true);
      setError(null);

      try {
        const tokens = await loginUser(payload);
        const currentUser = await fetchCurrentUser(tokens.accessToken);

        writeStoredAuthTokens({
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
        });

        setAccessToken(tokens.accessToken);
        setRefreshToken(tokens.refreshToken);
        setUser(currentUser);
        setIsGuest(false);
        setBodyDataConsent(false);
        setIsReady(true);
        return true;
      } catch (loginError) {
        clearStoredAuthTokens();
        setAccessToken(null);
        setRefreshToken(null);
        setUser(null);
        setIsGuest(true);
        setBodyDataConsent(false);
        setError(
          loginError instanceof Error
            ? loginError.message
            : '로그인에 실패했습니다.',
        );
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [setBodyDataConsent, setIsGuest],
  );

  const logout = useCallback(async (): Promise<void> => {
    const currentAccessToken = accessToken;

    clearStoredAuthTokens();
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
    setIsGuest(true);
    setBodyDataConsent(false);

    if (currentAccessToken === null) {
      return;
    }

    try {
      await logoutUser(currentAccessToken);
    } catch {
      // 서버 로그아웃 실패는 로컬 상태 정리 후 무시한다.
    }
  }, [accessToken, setBodyDataConsent, setIsGuest]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return useMemo(
    () => ({
      accessToken,
      refreshToken,
      user,
      isReady,
      isAuthenticated: accessToken !== null && user !== null,
      isLoading,
      error,
      login,
      logout,
      clearError,
    }),
    [
      accessToken,
      refreshToken,
      user,
      isReady,
      isLoading,
      error,
      login,
      logout,
      clearError,
    ],
  );
}
