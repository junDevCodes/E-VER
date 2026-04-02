'use client';

import { AUTH_SESSION_STORAGE_KEY } from '@/lib/api/auth';

export const USER_AUTH_STORAGE_KEY = 'ever-user-auth';

export interface StoredAuthTokens {
  accessToken: string;
  refreshToken: string | null;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function parseStoredAuthTokens(rawValue: string): StoredAuthTokens | null {
  try {
    const parsed = JSON.parse(rawValue) as Partial<StoredAuthTokens>;
    if (typeof parsed.accessToken !== 'string') {
      return null;
    }

    return {
      accessToken: parsed.accessToken,
      refreshToken:
        typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
    };
  } catch {
    return null;
  }
}

function readSharedAuthSession(): StoredAuthTokens | null {
  if (!isBrowser()) {
    return null;
  }

  const rawValue = window.sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY);
  if (rawValue === null) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawValue) as { access_token?: unknown };
    if (typeof parsed.access_token !== 'string') {
      window.sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      return null;
    }

    return {
      accessToken: parsed.access_token,
      refreshToken: null,
    };
  } catch {
    window.sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    return null;
  }
}

export function readStoredAuthTokens(): StoredAuthTokens | null {
  const sharedSession = readSharedAuthSession();
  if (sharedSession !== null) {
    return sharedSession;
  }

  if (!isBrowser()) {
    return null;
  }

  const rawValue = window.localStorage.getItem(USER_AUTH_STORAGE_KEY);
  if (rawValue === null) {
    return null;
  }

  const parsed = parseStoredAuthTokens(rawValue);
  if (parsed === null) {
    window.localStorage.removeItem(USER_AUTH_STORAGE_KEY);
  }
  return parsed;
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
