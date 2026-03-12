import type { CurrentUser } from '../types/auth'

export const AUTH_STORAGE_KEY = 'admin-dashboard-auth'
export const AUTH_EXPIRED_EVENT = 'admin-dashboard:auth-expired'

interface PersistedAuthState {
  state?: {
    token?: string | null
    user?: CurrentUser | null
  }
}

export function clearStoredAuth(): void {
  window.localStorage.removeItem(AUTH_STORAGE_KEY)
}

export function getStoredToken(): string | null {
  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY)

  if (raw === null) {
    return null
  }

  try {
    const parsed = JSON.parse(raw) as PersistedAuthState
    return parsed.state?.token ?? null
  } catch {
    return null
  }
}
