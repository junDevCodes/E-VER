import { afterEach, describe, expect, it, vi } from 'vitest';

vi.stubEnv('NEXT_PUBLIC_EVER_API_BASE_URL', 'http://localhost:8000/api/v1');

import { act, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const { AuthProvider, useAuth } = await import('@/components/auth/AuthProvider');
const { AUTH_SESSION_STORAGE_KEY } = await import('@/lib/api/auth');
const { USER_AUTH_STORAGE_KEY } = await import('@/lib/ar/authStorage');
const { useUserSession } = await import('@/hooks/ar/useUserSession');
const { useAppStore } = await import('@/lib/ar/store');

interface AuthSnapshot {
  accessToken: string | null;
  isAuthenticated: boolean;
  isReady: boolean;
  userEmail: string | null;
}

interface UserSessionSnapshot {
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isReady: boolean;
  isLoading: boolean;
  userEmail: string | null;
}

const authUser = {
  id: 'user-1',
  email: 'user@example.com',
  name: 'Ever User',
  nickname: 'ever',
  role: 'user' as const,
  is_active: true,
  email_verified: true,
  brand_id: null,
  created_at: '2026-04-01T00:00:00Z',
  last_login_at: null,
};

const refreshedSession = {
  access_token: 'fresh-access-token',
  token_type: 'bearer',
  expires_in: 900,
  user: authUser,
};

function AuthProbe({
  onChange,
}: {
  onChange: (snapshot: AuthSnapshot) => void;
}) {
  const auth = useAuth();

  useEffect(() => {
    onChange({
      accessToken: auth.accessToken,
      isAuthenticated: auth.isAuthenticated,
      isReady: auth.isReady,
      userEmail: auth.user?.email ?? null,
    });
  }, [auth.accessToken, auth.isAuthenticated, auth.isReady, auth.user, onChange]);

  return null;
}

function UserSessionProbe({
  onChange,
}: {
  onChange: (snapshot: UserSessionSnapshot) => void;
}) {
  const session = useUserSession();

  useEffect(() => {
    onChange({
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      isAuthenticated: session.isAuthenticated,
      isReady: session.isReady,
      isLoading: session.isLoading,
      userEmail: session.user?.email ?? null,
    });
  }, [
    onChange,
    session.accessToken,
    session.refreshToken,
    session.isAuthenticated,
    session.isReady,
    session.isLoading,
    session.user,
  ]);

  return null;
}

async function renderNode(node: ReactNode): Promise<{
  container: HTMLDivElement;
  root: Root;
}> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(node);
  });

  return { container, root };
}

async function waitFor(condition: () => boolean, timeoutMs: number = 2000): Promise<void> {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (condition()) {
      return;
    }

    await act(async () => {
      await Promise.resolve();
    });

    await new Promise((resolve) => {
      window.setTimeout(resolve, 0);
    });
  }

  throw new Error('Timed out waiting for async state change.');
}

afterEach(() => {
  document.body.innerHTML = '';
  window.localStorage.clear();
  window.sessionStorage.clear();
  useAppStore.setState({
    activeSessionId: null,
    sessionActive: false,
    sessionStartedAt: null,
    isGuest: true,
    bodyDataConsent: false,
  });
  vi.restoreAllMocks();
});

describe('auth refresh flow', () => {
  it('AuthProvider는 저장된 만료 access token이 있어도 refresh cookie로 세션을 재발급한다', async () => {
    window.sessionStorage.setItem(
      AUTH_SESSION_STORAGE_KEY,
      JSON.stringify({
        access_token: 'expired-access-token',
        token_type: 'bearer',
        expires_in: 1,
        user: authUser,
      }),
    );

    const snapshots: AuthSnapshot[] = [];
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(refreshedSession),
    }) as typeof fetch;

    const { root, container } = await renderNode(
      <AuthProvider>
        <AuthProbe onChange={(snapshot) => snapshots.push(snapshot)} />
      </AuthProvider>,
    );

    await waitFor(() =>
      snapshots.some(
        (snapshot) =>
          snapshot.isReady &&
          snapshot.isAuthenticated &&
          snapshot.accessToken === 'fresh-access-token' &&
          snapshot.userEmail === 'user@example.com',
      ),
    );

    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:8000/api/v1/auth/refresh',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
      }),
    );

    expect(JSON.parse(window.sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY) ?? '{}')).toMatchObject(
      {
        access_token: 'fresh-access-token',
        token_type: 'bearer',
      },
    );
    expect(useAppStore.getState().isGuest).toBe(false);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('useUserSession은 만료된 access token으로 /auth/me가 실패하면 refresh로 access token을 갱신한다', async () => {
    window.localStorage.setItem(
      USER_AUTH_STORAGE_KEY,
      JSON.stringify({
        accessToken: 'expired-access-token',
        refreshToken: 'legacy-refresh-token',
      }),
    );

    const snapshots: UserSessionSnapshot[] = [];
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: () => Promise.resolve({ detail: '토큰이 만료되었습니다.' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve(refreshedSession),
      }) as typeof fetch;

    const { root, container } = await renderNode(
      <UserSessionProbe onChange={(snapshot) => snapshots.push(snapshot)} />,
    );

    await waitFor(() =>
      snapshots.some(
        (snapshot) =>
          snapshot.isReady &&
          snapshot.isAuthenticated &&
          snapshot.accessToken === 'fresh-access-token' &&
          snapshot.refreshToken === null &&
          snapshot.userEmail === 'user@example.com',
      ),
    );

    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      'http://localhost:8000/api/v1/auth/me',
      expect.objectContaining({
        credentials: 'include',
        headers: expect.any(Headers),
      }),
    );
    expect(
      (vi.mocked(global.fetch).mock.calls[0]?.[1]?.headers as Headers).get('Authorization'),
    ).toBe('Bearer expired-access-token');

    expect(global.fetch).toHaveBeenNthCalledWith(
      2,
      'http://localhost:8000/api/v1/auth/refresh',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
      }),
    );

    expect(JSON.parse(window.sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY) ?? '{}')).toMatchObject(
      {
        access_token: 'fresh-access-token',
        token_type: 'bearer',
      },
    );

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
