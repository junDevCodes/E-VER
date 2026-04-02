'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  clearAuthSession,
  persistAuthSession,
  type AuthSession as StoredAuthSession,
} from '@/lib/api/auth';
import {
  fetchCurrentUser,
  loginUser,
  logoutUser,
  refreshAccessToken,
  type AuthSession,
  type CurrentUser,
  type LoginPayload,
} from '@/lib/ar/api';
import {
  clearStoredAuthTokens,
  readStoredAuthTokens,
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
): Promise<{
  accessToken: string;
  refreshToken: null;
  user: CurrentUser;
}> {
  try {
    const user = await fetchCurrentUser(accessToken);
    return { accessToken, refreshToken: null, user };
  } catch {
    const refreshed = await refreshAccessToken();
    persistAuthSession(toStoredAuthSession(refreshed));
    return {
      accessToken: refreshed.accessToken,
      refreshToken: null,
      user: refreshed.user,
    };
  }
}

function toStoredAuthSession(session: AuthSession): StoredAuthSession {
  return {
    access_token: session.accessToken,
    token_type: session.tokenType,
    expires_in: session.expiresIn,
    user: session.user,
  };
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
    )
      .then((session) => {
        if (disposed) {
          return;
        }

        setAccessToken(session.accessToken);
        setRefreshToken(session.refreshToken);
        setUser(session.user);
        setIsGuest(false);
      })
      .catch(() => {
        if (disposed) {
          return;
        }

        clearStoredAuthTokens();
        clearAuthSession();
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
        const session = await loginUser(payload);
        persistAuthSession(toStoredAuthSession(session));
        clearStoredAuthTokens();

        setAccessToken(session.accessToken);
        setRefreshToken(null);
        setUser(session.user);
        setIsGuest(false);
        setBodyDataConsent(false);
        setIsReady(true);
        return true;
      } catch (loginError) {
        clearStoredAuthTokens();
        clearAuthSession();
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
    clearAuthSession();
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
