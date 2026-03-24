'use client';

import { loadAuthSession } from '@/lib/api/auth';

export interface StoredAuthTokens {
  accessToken: string;
  refreshToken: null;
}

export function readStoredAuthTokens(): StoredAuthTokens | null {
  const session = loadAuthSession();
  if (session === null) {
    return null;
  }

  return {
    accessToken: session.access_token,
    refreshToken: null,
  };
}

export function getStoredAccessToken(): string | null {
  return readStoredAuthTokens()?.accessToken ?? null;
}
