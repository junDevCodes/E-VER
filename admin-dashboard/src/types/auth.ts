export type UserRole = 'user' | 'vendor' | 'manager' | 'admin'

export interface CurrentUser {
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

export interface LoginPayload {
  email: string
  password: string
}

export interface LoginResponse {
  access_token: string
  refresh_token: string
  token_type: string
}
