import type { CurrentUser, LoginPayload, LoginResponse } from '../types/auth'

import { apiClient } from './client'

/** 로그인하고 access_token + refresh_token을 반환한다. */
export async function login(payload: LoginPayload): Promise<LoginResponse> {
  const body = new URLSearchParams()
  body.set('username', payload.email)
  body.set('password', payload.password)

  const response = await apiClient.post<LoginResponse>('/api/v1/auth/login', body, {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  })

  return response.data
}

/** 현재 사용자 정보를 조회한다. */
export async function me(): Promise<CurrentUser> {
  const response = await apiClient.get<CurrentUser>('/api/v1/auth/me')
  return response.data
}

/** refresh token으로 새 토큰 쌍을 발급받는다. */
export async function refresh(refreshToken: string): Promise<LoginResponse> {
  const response = await apiClient.post<LoginResponse>('/api/v1/auth/refresh', {
    refresh_token: refreshToken,
  })
  return response.data
}

/** 서버에 로그아웃을 요청하여 refresh token을 폐기한다. */
export async function logout(accessToken: string): Promise<void> {
  await apiClient.post('/api/v1/auth/logout', null, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}
