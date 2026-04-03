import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubEnv('NEXT_PUBLIC_EVER_API_BASE_URL', 'http://localhost:8000/api/v1');

const { AUTH_SESSION_STORAGE_KEY } = await import('@/lib/api/auth');
const { listSdkConfigs } = await import('@/lib/api/sdk');

const refreshedSession = {
  access_token: 'fresh-access-token',
  token_type: 'bearer',
  expires_in: 10,
  user: {
    id: 'user-1',
    email: 'vendor@example.com',
    name: 'Vendor',
    nickname: 'vendor',
    role: 'vendor',
    is_active: true,
    email_verified: true,
    brand_id: 'brand-1',
    created_at: '2026-04-01T00:00:00Z',
    last_login_at: null,
  },
};

describe('sdk api auth retry', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    window.sessionStorage.clear();
  });

  it('401 응답 시 refresh 후 새 access token으로 요청을 한 번 재시도한다', async () => {
    globalThis.fetch = vi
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
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve([
            {
              id: 'cfg-1',
              brand_id: 'brand-1',
              api_key_prefix: 'ever_',
              client_name: 'dashboard',
              permissions: ['garment_manage'],
              rate_limit: 1000,
              allowed_origins: ['http://localhost:3000'],
              is_active: true,
              created_at: '2026-04-01T00:00:00Z',
              updated_at: '2026-04-01T00:00:00Z',
            },
          ]),
      }) as typeof fetch;

    const result = await listSdkConfigs('expired-access-token');

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('cfg-1');

    expect(globalThis.fetch).toHaveBeenNthCalledWith(
      1,
      'http://localhost:8000/api/v1/sdk/configs',
      expect.objectContaining({
        credentials: 'include',
        headers: expect.any(Headers),
      }),
    );
    expect(
      (vi.mocked(globalThis.fetch).mock.calls[0]?.[1]?.headers as Headers).get('Authorization'),
    ).toBe('Bearer expired-access-token');

    expect(globalThis.fetch).toHaveBeenNthCalledWith(
      2,
      'http://localhost:8000/api/v1/auth/refresh',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
      }),
    );

    expect(globalThis.fetch).toHaveBeenNthCalledWith(
      3,
      'http://localhost:8000/api/v1/sdk/configs',
      expect.objectContaining({
        credentials: 'include',
        headers: expect.any(Headers),
      }),
    );
    expect(
      (vi.mocked(globalThis.fetch).mock.calls[2]?.[1]?.headers as Headers).get('Authorization'),
    ).toBe('Bearer fresh-access-token');

    expect(JSON.parse(window.sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY) ?? '{}')).toMatchObject(
      {
        access_token: 'fresh-access-token',
        token_type: 'bearer',
      },
    );
  });
});
