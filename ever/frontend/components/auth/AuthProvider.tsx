"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAppStore } from "@/lib/ar/store";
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

interface AuthContextValue {
  accessToken: string | null;
  isAuthenticated: boolean;
  isReady: boolean;
  logout: () => Promise<void>;
  refresh: () => Promise<AuthSession | null>;
  session: AuthSession | null;
  user: AuthUser | null;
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

  useEffect(() => {
    setIsGuest(session === null);
  }, [session, setIsGuest]);

  useEffect(() => {
    let disposed = false;

    const storedSession = loadAuthSession();
    setSession(storedSession);

    const handleSessionChanged = () => {
      if (!disposed) {
        setSession(loadAuthSession());
      }
    };

    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, handleSessionChanged);

    void (async () => {
      try {
        const refreshedSession = await refreshAuthSession();
        if (!disposed) {
          persistAuthSession(refreshedSession);
          setSession(refreshedSession);
        }
      } catch (error) {
        if (disposed) {
          return;
        }

        if (shouldInvalidateSession(error)) {
          clearAuthSession();
          setSession(null);
        } else {
          setSession(storedSession);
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
        handleSessionChanged,
      );
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      accessToken: session?.access_token ?? null,
      isAuthenticated: session !== null,
      isReady,
      logout: async () => {
        try {
          await logoutAuthSession();
        } catch (error) {
          if (!shouldInvalidateSession(error)) {
            throw error;
          }
        } finally {
          clearAuthSession();
          setSession(null);
        }
      },
      refresh: async () => {
        try {
          const refreshedSession = await refreshAuthSession();
          persistAuthSession(refreshedSession);
          setSession(refreshedSession);
          return refreshedSession;
        } catch (error) {
          if (shouldInvalidateSession(error)) {
            clearAuthSession();
            setSession(null);
            return null;
          }

          throw error;
        }
      },
      session,
      user: session?.user ?? null,
    }),
    [isReady, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (context === null) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }

  return context;
}
