export interface CurrentUser {
  id: string
  email: string
  nickname: string
  role: string
  is_active: boolean
  created_at: string
  last_login_at: string | null
}

export interface LoginPayload {
  email: string
  password: string
}

export interface LoginResponse {
  access_token: string
  token_type: string
}
