import { describe, expect, it, vi, beforeEach } from 'vitest';

// fetch를 모킹한 후 모듈을 동적 import해야 API_BASE가 올바르게 설정된다.
function mockFetch(body: unknown, options?: { ok?: boolean; status?: number }) {
  const ok = options?.ok ?? true;
  const status = options?.status ?? 200;
  return vi.fn().mockResolvedValue({
    ok,
    status,
    json: () => Promise.resolve(body),
  });
}

// authStorage 모킹 - createFittingSession에서 사용
vi.mock('@/lib/ar/authStorage', () => ({
  getStoredAccessToken: () => 'mock-token',
}));

// resolveApiAssetUrl과 normalizePipelineStage는 순수 함수이므로 직접 테스트한다.
const mockAuthUser = {
  id: 'user-1',
  email: 'a@b.com',
  name: 'Alice',
  nickname: 'Alice',
  role: 'user' as const,
  is_active: true,
  email_verified: true,
  brand_id: null,
  created_at: '2026-01-01T00:00:00Z',
  last_login_at: null,
};

describe('normalizePipelineStage', () => {
  it('소문자 스테이지를 대문자로 정규화한다', async () => {
    const { normalizePipelineStage } = await import('@/lib/ar/api');
    expect(normalizePipelineStage('uploaded')).toBe('UPLOADED');
    expect(normalizePipelineStage('ready')).toBe('READY');
    expect(normalizePipelineStage('rigging_failed')).toBe('RIGGING_FAILED');
  });

  it('대문자 입력도 정상 처리한다', async () => {
    const { normalizePipelineStage } = await import('@/lib/ar/api');
    expect(normalizePipelineStage('READY')).toBe('READY');
    expect(normalizePipelineStage('UPLOADED')).toBe('UPLOADED');
  });

  it('null/undefined/빈 문자열은 RIGGING_PENDING을 반환한다', async () => {
    const { normalizePipelineStage } = await import('@/lib/ar/api');
    expect(normalizePipelineStage(null)).toBe('RIGGING_PENDING');
    expect(normalizePipelineStage(undefined)).toBe('RIGGING_PENDING');
    expect(normalizePipelineStage('')).toBe('RIGGING_PENDING');
  });

  it('알 수 없는 문자열은 RIGGING_PENDING을 반환한다', async () => {
    const { normalizePipelineStage } = await import('@/lib/ar/api');
    expect(normalizePipelineStage('unknown_stage')).toBe('RIGGING_PENDING');
  });
});

describe('resolveApiAssetUrl', () => {
  it('falsy 값은 빈 문자열을 반환한다', async () => {
    const { resolveApiAssetUrl } = await import('@/lib/ar/api');
    expect(resolveApiAssetUrl(null)).toBe('');
    expect(resolveApiAssetUrl(undefined)).toBe('');
    expect(resolveApiAssetUrl('')).toBe('');
  });

  it('절대 URL은 그대로 반환한다', async () => {
    const { resolveApiAssetUrl } = await import('@/lib/ar/api');
    expect(resolveApiAssetUrl('https://cdn.example.com/model.glb')).toBe(
      'https://cdn.example.com/model.glb',
    );
    expect(resolveApiAssetUrl('http://localhost:8000/file.png')).toBe(
      'http://localhost:8000/file.png',
    );
  });

  it('/assets/ 경로는 상대 경로로 반환한다', async () => {
    const { resolveApiAssetUrl } = await import('@/lib/ar/api');
    expect(resolveApiAssetUrl('/assets/body-presets/model.glb')).toBe(
      '/assets/body-presets/model.glb',
    );
  });

  it('/static/ 경로는 상대 경로로 반환한다', async () => {
    const { resolveApiAssetUrl } = await import('@/lib/ar/api');
    expect(resolveApiAssetUrl('/static/rigged/sample.glb')).toBe(
      '/static/rigged/sample.glb',
    );
  });

  it('일반 API 에셋 경로는 SDK 기본 서버 주소를 붙인다', async () => {
    const { resolveApiAssetUrl } = await import('@/lib/ar/api');
    expect(resolveApiAssetUrl('/uploads/garment/model.glb')).toBe(
      'http://localhost:8000/uploads/garment/model.glb',
    );
  });
});

describe('fetchGarments', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('SDK 클라이언트 응답을 기존 GarmentApiItem 형태로 정규화한다', async () => {
    globalThis.fetch = mockFetch({
      items: [
        {
          id: '1',
          brand_id: 'b1',
          name: 'T-Shirt',
          category: 'top',
          occlusion_hint: 'upper_body',
          description: 'basic tee',
          material: null,
          price: null,
          external_url: null,
          thumbnail_url: '/thumb.png',
          model_url: '/model.glb',
          asset_status: 'ready',
          is_active: true,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      size: 20,
    });

    const { fetchGarments } = await import('@/lib/ar/api');
    const result = await fetchGarments();
    expect(result).toEqual([
      {
        id: '1',
        name: 'T-Shirt',
        category: 'top',
        occlusion_hint: 'upper_body',
        description: 'basic tee',
        scale_hint: null,
        stage: 'ready',
        status: 'ready',
        asset_status: 'ready',
        original_image_url: null,
        thumbnail_url: 'http://localhost:8000/thumb.png',
        mesh_url: 'http://localhost:8000/model.glb',
        rigged_glb_url: 'http://localhost:8000/model.glb',
        glb_url: 'http://localhost:8000/model.glb',
        model_url: 'http://localhost:8000/model.glb',
      },
    ]);
  });

  it('응답이 실패하면 에러를 던진다', async () => {
    globalThis.fetch = mockFetch({}, { ok: false, status: 500 });

    const { fetchGarments } = await import('@/lib/ar/api');
    await expect(fetchGarments()).rejects.toThrow('의류 목록을 불러오지 못했습니다.');
  });
});

describe('fetchPipelineStatus', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('파이프라인 상태를 정규화하여 반환한다', async () => {
    globalThis.fetch = mockFetch({
      garment_id: 'g1',
      stage: 'ready',
      progress: 100,
      message: '완료',
    });

    const { fetchPipelineStatus } = await import('@/lib/ar/api');
    const result = await fetchPipelineStatus('g1');
    expect(result.stage).toBe('READY');
    expect(result.progress).toBe(1); // 100 → 1.0으로 정규화
    expect(result.garmentId).toBe('g1');
  });

  it('primary 404 시 fallback 엔드포인트를 호출한다', async () => {
    let callCount = 0;
    globalThis.fetch = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve({
          ok: false,
          status: 404,
          json: () => Promise.resolve({}),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            garment_id: 'g1',
            stage: 'uploaded',
            progress: 0,
          }),
      });
    });

    const { fetchPipelineStatus } = await import('@/lib/ar/api');
    const result = await fetchPipelineStatus('g1');
    expect(callCount).toBe(2);
    expect(result.stage).toBe('UPLOADED');
  });
});

describe('loginUser', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('현재 인증 세션 응답을 camelCase로 정규화한다', async () => {
    globalThis.fetch = mockFetch({
      access_token: 'at_123',
      token_type: 'bearer',
      expires_in: 900,
      user: mockAuthUser,
    });

    const { loginUser } = await import('@/lib/ar/api');
    const result = await loginUser({ email: 'a@b.com', password: 'pw' });
    expect(result.accessToken).toBe('at_123');
    expect(result.tokenType).toBe('bearer');
    expect(result.expiresIn).toBe(900);
    expect(result.user.email_verified).toBe(true);
  });

  it('로그인 요청에 JSON body와 credentials: include를 사용한다', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          access_token: 'at_123',
          token_type: 'bearer',
          expires_in: 900,
          user: mockAuthUser,
        }),
    });

    const { loginUser } = await import('@/lib/ar/api');
    await loginUser({ email: 'a@b.com', password: 'pw' });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      'http://localhost:8000/api/v1/auth/login',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'a@b.com', password: 'pw' }),
      }),
    );
  });

  it('실패 시 서버 에러 메시지를 포함한 에러를 던진다', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ detail: '이메일 또는 비밀번호가 틀립니다.' }),
    });

    const { loginUser } = await import('@/lib/ar/api');
    await expect(loginUser({ email: 'a@b.com', password: 'wrong' })).rejects.toThrow(
      '이메일 또는 비밀번호가 틀립니다.',
    );
  });
});

describe('refreshAccessToken', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('refresh cookie 기반 세션 응답을 정규화한다', async () => {
    globalThis.fetch = mockFetch({
      access_token: 'at_456',
      token_type: 'bearer',
      expires_in: 900,
      user: mockAuthUser,
    });

    const { refreshAccessToken } = await import('@/lib/ar/api');
    const result = await refreshAccessToken();
    expect(result.accessToken).toBe('at_456');
    expect(result.user.email).toBe('a@b.com');
  });

  it('refresh 요청 본문 없이 credentials: include로 호출한다', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          access_token: 'at_456',
          token_type: 'bearer',
          expires_in: 900,
          user: mockAuthUser,
        }),
    });

    const { refreshAccessToken } = await import('@/lib/ar/api');
    await refreshAccessToken();

    expect(globalThis.fetch).toHaveBeenCalledWith(
      'http://localhost:8000/api/v1/auth/refresh',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
      }),
    );

    const [, init] = vi.mocked(globalThis.fetch).mock.calls[0];
    expect(init?.body).toBeUndefined();
  });
});

describe('fetchFavorites', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('즐겨찾기 목록을 camelCase로 정규화한다', async () => {
    globalThis.fetch = mockFetch({
      items: [{ garment_id: 'g1', created_at: '2026-01-01' }],
      total: 1,
      page: 1,
      per_page: 20,
    });

    const { fetchFavorites } = await import('@/lib/ar/api');
    const result = await fetchFavorites('token123');
    expect(result.items[0].garmentId).toBe('g1');
    expect(result.perPage).toBe(20);
  });
});

describe('createFavorite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Authorization 헤더와 garment_id를 전송한다', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: () => Promise.resolve({ garment_id: 'g1', created_at: '2026-01-01' }),
    });

    const { createFavorite } = await import('@/lib/ar/api');
    const result = await createFavorite('my-token', 'g1');
    expect(result.garmentId).toBe('g1');

    // fetch 호출 시 Authorization 헤더 확인
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer my-token');
  });
});

describe('matchBodyPreset', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('POST로 측정값을 보내고 정규화된 프리셋을 반환한다', async () => {
    globalThis.fetch = mockFetch({
      id: 'p1',
      preset_id: 'male_M_balanced_balanced',
      base_gender: 'male',
      size_band: 'M',
      upper_body_silhouette: 'balanced',
      torso_or_pelvis_profile: 'balanced',
      model_url: '/assets/body-presets/male_M.glb',
      height_cm: 175,
      chest_cm: 95,
      waist_cm: 80,
      hip_cm: 95,
      shoulder_width_cm: 42,
    });

    const { matchBodyPreset } = await import('@/lib/ar/api');
    const result = await matchBodyPreset({ gender: 'male', height_cm: 175 });
    expect(result.presetId).toBe('male_M_balanced_balanced');
    expect(result.baseGender).toBe('male');
    expect(result.modelUrl).toBe('http://localhost:8000/assets/body-presets/male_M.glb');
  });
});

describe('createFittingSession', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('피팅 세션을 생성하고 응답을 반환한다', async () => {
    const sessionData = {
      id: 's1',
      user_id: null,
      garment_id: 'g1',
      variant_id: null,
      body_preset_id: null,
      body_profile_id: null,
      measurement_id: null,
      depth_distance_m: null,
      duration_seconds: null,
      body_data_consent: false,
      body_data_consented_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    globalThis.fetch = mockFetch(sessionData);

    const { createFittingSession } = await import('@/lib/ar/api');
    const result = await createFittingSession({ garment_id: 'g1' });
    expect(result.id).toBe('s1');
    expect(result.garment_id).toBe('g1');
  });
});
