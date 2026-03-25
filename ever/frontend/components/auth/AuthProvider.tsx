"use client";

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  AUTH_SESSION_CHANGED_EVENT,
  AuthApiError,
  clearAuthSession,
  loadAuthSession,
  logoutAuthSession,
  persistAuthSession,
  refreshAuthSession,
  type AuthSession,
  type AuthUser,
} from "@/lib/api/auth";
import { useAppStore } from "@/lib/ar/store";

interface AuthContextValue {
  accessToken: string | null;
  isAuthenticated: boolean;
  isReady: boolean;
  refresh: () => Promise<AuthSession | null>;
  session: AuthSession | null;
  user: AuthUser | null;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function shouldInvalidateSession(error: unknown): boolean {
  return (
    error instanceof AuthApiError &&
    (error.status === 401 || error.status === 403)
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const setIsGuest = useAppStore((state) => state.setIsGuest);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isReady, setIsReady] = useState(false);

  const applySession = useCallback(
    (nextSession: AuthSession | null) => {
      startTransition(() => {
        setSession(nextSession);
        setIsGuest(nextSession === null);
      });
    },
    [setIsGuest],
  );

  const refresh = useCallback(async (): Promise<AuthSession | null> => {
    try {
      const refreshedSession = await refreshAuthSession();
      persistAuthSession(refreshedSession);
      applySession(refreshedSession);
      return refreshedSession;
    } catch (error) {
      if (shouldInvalidateSession(error)) {
        clearAuthSession();
        applySession(null);
        return null;
      }

      throw error;
    }
  }, [applySession]);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await logoutAuthSession();
    } finally {
      clearAuthSession();
      applySession(null);
    }
  }, [applySession]);

  useEffect(() => {
    let disposed = false;

    const handleSessionChanged = () => {
      if (disposed) {
        return;
      }

      applySession(loadAuthSession());
    };

    window.addEventListener(
      AUTH_SESSION_CHANGED_EVENT,
      handleSessionChanged as EventListener,
    );

    const storedSession = loadAuthSession();

    void (async () => {
      try {
        const refreshedSession = await refreshAuthSession();
        if (disposed) {
          return;
        }

        persistAuthSession(refreshedSession);
        applySession(refreshedSession);
      } catch (error) {
        if (disposed) {
          return;
        }

        if (shouldInvalidateSession(error)) {
          clearAuthSession();
          applySession(null);
        } else {
          applySession(storedSession);
        }
      } finally {
        if (!disposed) {
          setIsReady(true);
        }
      }
    })();

    return () => {
      disposed = true;
      window.removeEventListener(
        AUTH_SESSION_CHANGED_EVENT,
        handleSessionChanged as EventListener,
      );
    };
  }, [applySession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      accessToken: session?.access_token ?? null,
      isAuthenticated: session !== null,
      isReady,
      logout,
      refresh,
      session,
      user: session?.user ?? null,
    }),
    [isReady, logout, refresh, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error("useAuth must be used within AuthProvider.");
  }

  return context;
}
