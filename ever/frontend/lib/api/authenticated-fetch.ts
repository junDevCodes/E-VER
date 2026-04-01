import {
  AuthApiError,
  clearAuthSession,
  persistAuthSession,
  refreshAuthSession,
  type AuthSession,
} from '@/lib/api/auth';

let inFlightRefresh: Promise<AuthSession | null> | null = null;

function shouldInvalidateSession(error: unknown): boolean {
  return (
    error instanceof AuthApiError &&
    (error.status === 401 || error.status === 403)
  );
}

function createAuthorizedHeaders(
  headers: HeadersInit | undefined,
  accessToken: string,
): Headers {
  const authorizedHeaders = new Headers(headers);
  authorizedHeaders.set('Authorization', `Bearer ${accessToken}`);
  return authorizedHeaders;
}

async function refreshSessionForRetry(): Promise<AuthSession | null> {
  if (inFlightRefresh !== null) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const refreshedSession = await refreshAuthSession();
      persistAuthSession(refreshedSession);
      return refreshedSession;
    } catch (error) {
      if (shouldInvalidateSession(error)) {
        clearAuthSession();
        return null;
      }

      throw error;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function fetchWithAuthRetry(
  input: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<Response> {
  const execute = async (token: string): Promise<Response> =>
    fetch(input, {
      ...init,
      headers: createAuthorizedHeaders(init.headers, token),
      credentials: init.credentials ?? 'include',
    });

  const response = await execute(accessToken);
  if (response.status !== 401) {
    return response;
  }

  const refreshedSession = await refreshSessionForRetry();
  if (refreshedSession === null) {
    return response;
  }

  return execute(refreshedSession.access_token);
}
