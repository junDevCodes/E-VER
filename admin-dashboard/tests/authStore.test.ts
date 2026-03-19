import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CurrentUser } from '../src/types/auth'

const { loginMock, meMock, logoutMock } = vi.hoisted(() => ({
  loginMock: vi.fn(),
  meMock: vi.fn(),
  logoutMock: vi.fn(),
}))

vi.mock('../src/api/auth', () => ({
  login: loginMock,
  me: meMock,
  logout: logoutMock,
}))

import { useAuthStore } from '../src/stores/authStore'

describe('authStore', () => {
  const user: CurrentUser = {
    id: '1',
    email: 'admin@autofit.com',
    nickname: '관리자',
    role: 'admin',
    is_active: true,
    created_at: new Date().toISOString(),
    last_login_at: null,
  }

  beforeEach(() => {
    localStorage.clear()
    loginMock.mockReset()
    meMock.mockReset()
    logoutMock.mockReset()
    logoutMock.mockResolvedValue(undefined)
    useAuthStore.setState({
      token: null,
      refreshToken: null,
      user: null,
      isHydrated: true,
      isLoading: false,
      error: null,
    })
  })

  it('로그인 성공 시 토큰과 사용자 정보를 저장해야 한다', async () => {
    loginMock.mockResolvedValue({
      access_token: 'token-123',
      refresh_token: 'refresh-123',
      token_type: 'bearer',
    })
    meMock.mockResolvedValue(user)

    const success = await useAuthStore.getState().login({
      email: 'admin@autofit.com',
      password: 'admin1234',
    })

    expect(success).toBe(true)
    expect(useAuthStore.getState().token).toBe('token-123')
    expect(useAuthStore.getState().refreshToken).toBe('refresh-123')
    expect(useAuthStore.getState().user).toEqual(user)
  })

  it('로그아웃 시 인증 정보를 비워야 한다', () => {
    useAuthStore.setState({
      token: 'token',
      refreshToken: 'refresh-token',
      user,
      isHydrated: true,
      isLoading: false,
      error: null,
    })

    useAuthStore.getState().logout()

    expect(useAuthStore.getState().token).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
  })
})
