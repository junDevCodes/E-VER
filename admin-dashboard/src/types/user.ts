// 사용자 관리 도메인 타입 정의

import type { UserRole } from './auth'

export interface AdminUser {
  id: string
  email: string
  name: string
  nickname: string
  role: UserRole
  is_active: boolean
  brand_id: string | null
  created_at: string
  last_login_at: string | null
}

export interface UserListResponse {
  items: AdminUser[]
  total: number
  page: number
  per_page: number
}

export interface UserCreatePayload {
  email: string
  password: string
  name: string
  role: UserRole
  brand_id?: string | null
  is_active?: boolean
}

export interface UserUpdatePayload {
  name?: string
  role?: UserRole
  brand_id?: string | null
  is_active?: boolean
}

export const USER_ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: 'user', label: '일반 사용자' },
  { value: 'vendor', label: '업체 관리자' },
  { value: 'manager', label: '매니저' },
  { value: 'admin', label: '시스템 관리자' },
]
