/**
 * Auth API — 회원가입·로그인·Google OAuth·이메일 인증 클라이언트
 *
 * 백엔드 /api/v1/auth 엔드포인트와 통신하며,
 * 세션(access_token)은 sessionStorage에 보관한다.
 * refresh_token은 서버가 HttpOnly 쿠키로 관리하므로 JS에서 직접 다루지 않는다.
 */

// ─── Constants ───

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "") ?? "";
const AUTH_PREFIX = `${API_BASE}/api/v1/auth`;

const SESSION_STORAGE_KEY = "ever_auth_session";

const REQUEST_TIMEOUT_MS = 15_000;

// ─── Types ───

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  nickname: string;
  role: string;
  is_active: boolean;
  email_verified: boolean;
  brand_id: string | null;
  created_at: string;
  last_login_at: string | null;
}

export interface AuthSession {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: AuthUser;
}

interface RegistrationUser extends AuthUser {
  email_verification_required: boolean;
}

interface GoogleAuthorizationResult {
  authorization_url: string;
  state: string;
  expires_in: number;
}

interface EmailVerificationResult {
  verified: boolean;
}

// ─── Error ───

export class AuthApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = "AuthApiError";
    this.status = status;
    this.detail = detail;
  }
}

// ─── Internal fetch helper ───

async function authFetch<T>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...init.headers,
      },
      credentials: "include",
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      let detail: unknown = null;
      try {
        detail = await response.json();
      } catch {
        // ignore parse failure
      }

      const message =
        typeof detail === "object" &&
        detail !== null &&
        "detail" in detail &&
        typeof (detail as Record<string, unknown>).detail === "string"
          ? (detail as Record<string, string>).detail
          : `요청에 실패했습니다. (HTTP ${response.status})`;

      throw new AuthApiError(response.status, message, detail);
    }

    if (response.status === 204) {
      return undefined as unknown as T;
    }

    return (await response.json()) as T;
  } catch (error) {
    clearTimeout(timeoutId);

    if (error instanceof AuthApiError) {
      throw error;
    }

    const isAbort =
      error instanceof DOMException && error.name === "AbortError";
    throw new AuthApiError(
      0,
      isAbort
        ? "서버 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요."
        : "네트워크 오류가 발생했습니다. 인터넷 연결을 확인해 주세요.",
    );
  }
}

// ─── Auth API functions ───

export async function registerWithEmail(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<RegistrationUser> {
  return authFetch<RegistrationUser>(`${AUTH_PREFIX}/register`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function loginWithEmail(payload: {
  email: string;
  password: string;
}): Promise<AuthSession> {
  return authFetch<AuthSession>(`${AUTH_PREFIX}/login`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function verifyEmailToken(
  token: string,
): Promise<EmailVerificationResult> {
  const params = new URLSearchParams({ token });
  return authFetch<EmailVerificationResult>(
    `${AUTH_PREFIX}/verify-email?${params.toString()}`,
  );
}

export async function resendVerificationEmail(payload: {
  email: string;
}): Promise<void> {
  return authFetch<void>(`${AUTH_PREFIX}/verify-email/resend`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getGoogleAuthorizationUrl(
  redirectUri: string,
): Promise<GoogleAuthorizationResult> {
  const params = new URLSearchParams({ redirect_uri: redirectUri });
  return authFetch<GoogleAuthorizationResult>(
    `${AUTH_PREFIX}/google/authorize?${params.toString()}`,
  );
}

export async function exchangeGoogleCode(payload: {
  code: string;
  state: string;
  redirect_uri: string;
}): Promise<AuthSession> {
  return authFetch<AuthSession>(`${AUTH_PREFIX}/google/callback`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ─── Session persistence ───

export function persistAuthSession(session: AuthSession): void {
  if (typeof window === "undefined") {
    return;
  }
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function loadAuthSession(): AuthSession | null {
  if (typeof window === "undefined") {
    return null;
  }
  const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") {
    return;
  }
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}
