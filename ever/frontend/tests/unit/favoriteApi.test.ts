import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubEnv('NEXT_PUBLIC_EVER_API_BASE_URL', 'http://localhost:8000/api/v1');

const mockFetch = vi.fn();
global.fetch = mockFetch;

const { createFavorite, deleteFavorite, fetchFavorites } = await import('@/lib/ar/api');

describe('favorites api', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('즐겨찾기 목록 조회 시 Authorization 헤더를 포함한다', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        items: [{ garment_id: 'garment-a', created_at: '2026-03-18T12:00:00Z' }],
        total: 1,
        page: 1,
        per_page: 20,
      }),
    });

    const result = await fetchFavorites('token-123');

    expect(result.items).toEqual([
      { garmentId: 'garment-a', createdAt: '2026-03-18T12:00:00Z' },
    ]);

    const [url, request] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:8000/api/v1/favorites');
    expect(new Headers(request.headers).get('Authorization')).toBe('Bearer token-123');
  });

  it('즐겨찾기 추가 시 garment_id를 요청 본문에 담는다', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        garment_id: 'garment-a',
        created_at: '2026-03-18T12:00:00Z',
      }),
    });

    const result = await createFavorite('token-123', 'garment-a');

    expect(result).toEqual({
      garmentId: 'garment-a',
      createdAt: '2026-03-18T12:00:00Z',
    });

    const [url, request] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:8000/api/v1/favorites');
    expect(request.body).toBe(JSON.stringify({ garment_id: 'garment-a' }));
  });

  it('즐겨찾기 삭제 시 garment_id를 인코딩한다', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 204,
    });

    await deleteFavorite('token-123', 'garment/special');

    const [url, request] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:8000/api/v1/favorites/garment%2Fspecial');
    expect(request.method).toBe('DELETE');
  });
});
