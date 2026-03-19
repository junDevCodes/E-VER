'use client';

export const USER_AUTH_STORAGE_KEY = 'autofit-user-auth';

export interface StoredAuthTokens {
  accessToken: string;
  refreshToken: string;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function readStoredAuthTokens(): StoredAuthTokens | null {
  if (!isBrowser()) {
    return null;
  }

  const rawValue = window.localStorage.getItem(USER_AUTH_STORAGE_KEY);
  if (rawValue === null) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawValue) as Partial<StoredAuthTokens>;
    if (
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.refreshToken !== 'string'
    ) {
      window.localStorage.removeItem(USER_AUTH_STORAGE_KEY);
      return null;
    }

    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
    };
  } catch {
    window.localStorage.removeItem(USER_AUTH_STORAGE_KEY);
    return null;
  }
}

export function writeStoredAuthTokens(tokens: StoredAuthTokens): void {
  if (!isBrowser()) {
    return;
  }

  window.localStorage.setItem(USER_AUTH_STORAGE_KEY, JSON.stringify(tokens));
}

export function clearStoredAuthTokens(): void {
  if (!isBrowser()) {
    return;
  }

  window.localStorage.removeItem(USER_AUTH_STORAGE_KEY);
}

export function getStoredAccessToken(): string | null {
  return readStoredAuthTokens()?.accessToken ?? null;
}

export function getStoredRefreshToken(): string | null {
  return readStoredAuthTokens()?.refreshToken ?? null;
}
