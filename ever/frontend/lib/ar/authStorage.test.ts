import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAuthSession,
  persistAuthSession,
  type AuthSession,
} from '@/lib/api/auth';
import {
  getStoredAccessToken,
  readStoredAuthTokens,
} from '@/lib/ar/authStorage';

const MOCK_SESSION: AuthSession = {
  access_token: 'access-token-456',
  token_type: 'bearer',
  expires_in: 900,
  user: {
    id: 'user-2',
    email: 'vendor@example.com',
    name: '브랜드 운영자',
    nickname: '운영자',
    role: 'vendor',
    is_active: true,
    email_verified: true,
    brand_id: 'brand-1',
    created_at: '2026-03-24T00:00:00.000Z',
    last_login_at: null,
  },
};

describe('legacy ar auth storage bridge', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('reads the unified auth session storage', () => {
    persistAuthSession(MOCK_SESSION);

    expect(readStoredAuthTokens()).toEqual({
      accessToken: 'access-token-456',
      refreshToken: null,
    });
    expect(getStoredAccessToken()).toBe('access-token-456');
  });

  it('returns null once the unified session is cleared', () => {
    persistAuthSession(MOCK_SESSION);
    clearAuthSession();

    expect(readStoredAuthTokens()).toBeNull();
    expect(getStoredAccessToken()).toBeNull();
  });
});
