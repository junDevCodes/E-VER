// 사용자 관리 API 클라이언트

import type { UserRole } from '../types/auth'
import type { AdminUser, UserCreatePayload, UserListResponse, UserUpdatePayload } from '../types/user'
import { apiClient } from './client'

/** 사용자 목록을 조회한다. (관리자/매니저 전용) */
export async function list(params?: {
  page?: number
  per_page?: number
  search?: string
  role?: UserRole
}): Promise<UserListResponse> {
  const response = await apiClient.get<UserListResponse>('/api/v1/users', { params })
  return response.data
}

/** 사용자를 생성한다. (관리자 전용) */
export async function create(payload: UserCreatePayload): Promise<AdminUser> {
  const response = await apiClient.post<AdminUser>('/api/v1/users', payload)
  return response.data
}

/** 사용자를 수정한다. (관리자 전용) */
export async function update(userId: string, payload: UserUpdatePayload): Promise<AdminUser> {
  const response = await apiClient.put<AdminUser>(`/api/v1/users/${userId}`, payload)
  return response.data
}
