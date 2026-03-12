import type { CurrentUser, LoginPayload, LoginResponse } from '../types/auth'

import { apiClient } from './client'

export async function login(payload: LoginPayload): Promise<string> {
  const body = new URLSearchParams()
  body.set('username', payload.email)
  body.set('password', payload.password)

  const response = await apiClient.post<LoginResponse>('/api/v1/auth/login', body, {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  })

  return response.data.access_token
}

export async function me(): Promise<CurrentUser> {
  const response = await apiClient.get<CurrentUser>('/api/v1/auth/me')
  return response.data
}
