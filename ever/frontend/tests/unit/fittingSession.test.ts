/**
 * 피팅 세션 API 호출 함수의 기본 동작을 검증한다.
 *
 * api.ts의 API_BASE는 모듈 로드 시점에 결정되므로,
 * 테스트에서는 fetchApiResponse가 사용하는 global.fetch를 모킹하고
 * 환경 변수를 모듈 로드 전에 설정한다.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

// 모듈 로드 전에 환경 변수를 설정하여 API_BASE가 올바르게 해석되도록 한다
vi.stubEnv('NEXT_PUBLIC_EVER_API_BASE_URL', 'http://localhost:8000/api/v1');

// global.fetch를 모킹한다
const mockFetch = vi.fn();
global.fetch = mockFetch;

// 환경 변수 설정 이후에 모듈을 임포트한다
const { createFittingSession, updateFittingSession } = await import('@/lib/ar/api');

describe('createFittingSession', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('세션 생성 요청을 서버에 보내고 응답을 반환해야 한다', async () => {
    const mockResponse = {
      id: 'session-123',
      user_id: null,
      garment_id: 'garment-456',
      variant_id: null,
      body_preset_id: null,
      body_profile_id: null,
      measurement_id: null,
      depth_distance_m: null,
      duration_seconds: null,
      body_data_consent: false,
      body_data_consented_at: null,
      created_at: '2026-03-17T10:00:00Z',
      updated_at: '2026-03-17T10:00:00Z',
    };

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const result = await createFittingSession({ garment_id: 'garment-456' });

    expect(result.id).toBe('session-123');
    expect(result.garment_id).toBe('garment-456');
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:8000/api/v1/fitting-sessions',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ garment_id: 'garment-456' }),
      }),
    );
  });

  it('선택적 필드를 포함하여 요청을 보낼 수 있어야 한다', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ id: 'session-789' }),
    });

    await createFittingSession({
      garment_id: 'garment-456',
      variant_id: 'variant-1',
      body_preset_id: 'preset-m',
      body_data_consent: true,
    });

    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:8000/api/v1/fitting-sessions',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          garment_id: 'garment-456',
          variant_id: 'variant-1',
          body_preset_id: 'preset-m',
          body_data_consent: true,
        }),
      }),
    );
  });

  it('서버 에러 시 예외를 발생시켜야 한다', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
    });

    await expect(
      createFittingSession({ garment_id: 'garment-456' }),
    ).rejects.toThrow('피팅 세션 생성에 실패했습니다.');
  });
});

describe('updateFittingSession', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('세션 업데이트 요청을 서버에 보내고 응답을 반환해야 한다', async () => {
    const mockResponse = {
      id: 'session-123',
      user_id: null,
      garment_id: 'garment-456',
      variant_id: null,
      body_preset_id: null,
      body_profile_id: null,
      measurement_id: null,
      depth_distance_m: null,
      duration_seconds: 120,
      body_data_consent: false,
      body_data_consented_at: null,
      created_at: '2026-03-17T10:00:00Z',
      updated_at: '2026-03-17T10:02:00Z',
    };

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const result = await updateFittingSession('session-123', {
      duration_seconds: 120,
    });

    expect(result.duration_seconds).toBe(120);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:8000/api/v1/fitting-sessions/session-123',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ duration_seconds: 120 }),
      }),
    );
  });

  it('서버 에러 시 예외를 발생시켜야 한다', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
    });

    await expect(
      updateFittingSession('session-123', { duration_seconds: 60 }),
    ).rejects.toThrow('피팅 세션 업데이트에 실패했습니다.');
  });

  it('세션 ID에 특수 문자가 있으면 URL을 인코딩해야 한다', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ id: 'session/special' }),
    });

    await updateFittingSession('session/special', {
      duration_seconds: 30,
    });

    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:8000/api/v1/fitting-sessions/session%2Fspecial',
      expect.objectContaining({ method: 'PUT' }),
    );
  });
});
