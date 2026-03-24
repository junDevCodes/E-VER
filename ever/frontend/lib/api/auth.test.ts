import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_SESSION_CHANGED_EVENT,
  AUTH_SESSION_STORAGE_KEY,
  clearAuthSession,
  loadAuthSession,
  onboardVendorAccount,
  persistAuthSession,
  resolveSafePostLoginRedirect,
  type AuthSession,
} from '@/lib/api/auth';

const MOCK_SESSION: AuthSession = {
  access_token: 'access-token-123',
  token_type: 'bearer',
  expires_in: 900,
  user: {
    id: 'user-1',
    email: 'user@example.com',
    name: '테스트 사용자',
    nickname: '테스터',
    role: 'manager',
    is_active: true,
    email_verified: true,
    brand_id: null,
    created_at: '2026-03-24T00:00:00.000Z',
    last_login_at: '2026-03-24T00:10:00.000Z',
  },
};

describe('auth session storage', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('stores and reloads a valid auth session', () => {
    persistAuthSession(MOCK_SESSION);

    expect(loadAuthSession()).toEqual(MOCK_SESSION);
  });

  it('removes invalid session payloads', () => {
    window.sessionStorage.setItem(
      AUTH_SESSION_STORAGE_KEY,
      JSON.stringify({ access_token: 'broken' }),
    );

    expect(loadAuthSession()).toBeNull();
    expect(window.sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
  });

  it('emits session changed events when the session is updated', () => {
    const listener = vi.fn();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, listener);

    persistAuthSession(MOCK_SESSION);
    clearAuthSession();

    window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, listener);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('resolveSafePostLoginRedirect', () => {
  it('keeps internal absolute paths', () => {
    expect(resolveSafePostLoginRedirect('/panel?tab=users')).toBe(
      '/panel?tab=users',
    );
  });

  it('falls back for unsafe paths', () => {
    expect(resolveSafePostLoginRedirect('https://evil.example')).toBe('/');
    expect(resolveSafePostLoginRedirect('//evil.example')).toBe('/');
    expect(resolveSafePostLoginRedirect('panel')).toBe('/');
    expect(resolveSafePostLoginRedirect(null, '/login')).toBe('/login');
  });
});

describe('onboardVendorAccount', () => {
  it('sends the current bearer token and brand name to the onboarding endpoint', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          user: MOCK_SESSION.user,
          brand: {
            id: 'brand-1',
            name: '에버 시그니처',
            logo_url: null,
            website_url: null,
            contact_email: 'user@example.com',
            is_active: true,
            created_at: '2026-03-24T00:00:00.000Z',
            updated_at: '2026-03-24T00:00:00.000Z',
          },
        }),
      } as Response);

    const result = await onboardVendorAccount(
      { brand_name: '에버 시그니처' },
      'access-token-123',
    );

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/users/me/vendor-onboarding'),
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        headers: expect.objectContaining({
          Authorization: 'Bearer access-token-123',
          'Content-Type': 'application/json',
        }),
      }),
    );
    expect(result.brand.name).toBe('에버 시그니처');

    fetchMock.mockRestore();
  });
});
