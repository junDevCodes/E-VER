import { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AUTH_EXPIRED_EVENT, AUTH_STORAGE_KEY } from '../src/lib/authStorage'

const { refreshMock, setTokensMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  setTokensMock: vi.fn(),
}))

vi.mock('../src/api/auth', () => ({
  refresh: refreshMock,
}))

vi.mock('../src/stores/authStore', () => ({
  useAuthStore: {
    getState: () => ({
      setTokens: setTokensMock,
    }),
  },
}))

function createUnauthorizedError(config: InternalAxiosRequestConfig): AxiosError {
  return new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
    data: { detail: 'Unauthorized' },
    status: 401,
    statusText: 'Unauthorized',
    headers: {},
    config,
  })
}

async function waitForCondition(
  condition: () => boolean,
  timeoutMs: number = 300,
): Promise<void> {
  const startedAt = Date.now()

  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('조건 대기 시간이 초과되었습니다.')
    }
    await new Promise((resolve) => window.setTimeout(resolve, 0))
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number = 300): Promise<T> {
  return await Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      window.setTimeout(() => {
        reject(new Error('Promise 대기 시간이 초과되었습니다.'))
      }, timeoutMs)
    }),
  ])
}

describe('apiClient', () => {
  beforeEach(() => {
    vi.resetModules()
    refreshMock.mockReset()
    setTokensMock.mockReset()
    window.localStorage.clear()
  })

  it('refresh 실패 시 대기열 요청도 reject하고 인증 만료 이벤트를 발생시켜야 한다', async () => {
    let rejectRefresh: ((reason?: unknown) => void) | undefined
    refreshMock.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectRefresh = reject
        }),
    )

    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({
        state: {
          token: 'expired-access-token',
          refreshToken: 'expired-refresh-token',
          user: null,
        },
      }),
    )

    const { apiClient } = await import('../src/api/client')
    apiClient.defaults.adapter = async (config) => {
      throw createUnauthorizedError(config)
    }

    const expiredHandler = vi.fn()
    window.addEventListener(AUTH_EXPIRED_EVENT, expiredHandler)

    try {
      const firstRequest = apiClient.get('/api/v1/protected')
      await waitForCondition(() => refreshMock.mock.calls.length === 1)

      const secondRequest = apiClient.get('/api/v1/protected')
      await new Promise((resolve) => window.setTimeout(resolve, 0))

      rejectRefresh?.(new Error('refresh failed'))

      const results = await withTimeout(
        Promise.allSettled([firstRequest, secondRequest]),
      )

      expect(refreshMock).toHaveBeenCalledTimes(1)
      expect(results[0]?.status).toBe('rejected')
      expect(results[1]?.status).toBe('rejected')
      expect(expiredHandler).toHaveBeenCalledTimes(1)
      expect(setTokensMock).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener(AUTH_EXPIRED_EVENT, expiredHandler)
    }
  })
})
