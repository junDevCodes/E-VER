import type { CurrentUser } from '../types/auth'

export const AUTH_STORAGE_KEY = 'admin-dashboard-auth'
export const AUTH_EXPIRED_EVENT = 'admin-dashboard:auth-expired'

interface PersistedAuthState {
  state?: {
    token?: string | null
    refreshToken?: string | null
    user?: CurrentUser | null
  }
}

export function clearStoredAuth(): void {
  window.localStorage.removeItem(AUTH_STORAGE_KEY)
}

function _getPersistedState(): PersistedAuthState['state'] | null {
  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY)
  if (raw === null) return null

  try {
    return (JSON.parse(raw) as PersistedAuthState).state ?? null
  } catch {
    return null
  }
}

export function getStoredToken(): string | null {
  return _getPersistedState()?.token ?? null
}

export function getStoredRefreshToken(): string | null {
  return _getPersistedState()?.refreshToken ?? null
}
