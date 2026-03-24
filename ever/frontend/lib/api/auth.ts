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
const USERS_PREFIX = `${API_BASE}/api/v1/users`;

export const AUTH_SESSION_STORAGE_KEY = "ever_auth_session";
export const AUTH_SESSION_CHANGED_EVENT = "ever:auth-session-changed";
export const POST_LOGIN_REDIRECT_STORAGE_KEY = "ever_post_login_redirect";

const REQUEST_TIMEOUT_MS = 15_000;

// ─── Types ───

export type UserRole = "user" | "vendor" | "manager" | "admin";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  nickname: string;
  role: UserRole;
  is_active: boolean;
  email_verified: boolean;
  brand_id: string | null;
  created_at: string;
  last_login_at: string | null;
}

export interface AuthBrand {
  id: string;
  name: string;
  logo_url: string | null;
  website_url: string | null;
  contact_email: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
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

export interface VendorOnboardingResult {
  user: AuthUser;
  brand: AuthBrand;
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

export async function refreshAuthSession(): Promise<AuthSession> {
  return authFetch<AuthSession>(`${AUTH_PREFIX}/refresh`, {
    method: "POST",
  });
}

export async function logoutAuthSession(): Promise<void> {
  return authFetch<void>(`${AUTH_PREFIX}/logout`, {
    method: "POST",
  });
}

export async function readCurrentUser(accessToken: string): Promise<AuthUser> {
  return authFetch<AuthUser>(`${AUTH_PREFIX}/me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
}

export async function onboardVendorAccount(
  payload: {
    brand_name: string;
  },
  accessToken: string,
): Promise<VendorOnboardingResult> {
  return authFetch<VendorOnboardingResult>(`${USERS_PREFIX}/me/vendor-onboarding`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
}

// ─── Session persistence ───

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function emitAuthSessionChanged(): void {
  if (!isBrowser()) {
    return;
  }

  window.dispatchEvent(new Event(AUTH_SESSION_CHANGED_EVENT));
}

function isUserRole(value: unknown): value is UserRole {
  return (
    value === "user" ||
    value === "vendor" ||
    value === "manager" ||
    value === "admin"
  );
}

function isAuthUser(value: unknown): value is AuthUser {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Partial<AuthUser>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.email === "string" &&
    typeof candidate.name === "string" &&
    typeof candidate.nickname === "string" &&
    isUserRole(candidate.role) &&
    typeof candidate.is_active === "boolean" &&
    typeof candidate.email_verified === "boolean" &&
    (typeof candidate.brand_id === "string" || candidate.brand_id === null) &&
    typeof candidate.created_at === "string" &&
    (typeof candidate.last_login_at === "string" ||
      candidate.last_login_at === null)
  );
}

function isAuthSession(value: unknown): value is AuthSession {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Partial<AuthSession>;
  return (
    typeof candidate.access_token === "string" &&
    typeof candidate.token_type === "string" &&
    typeof candidate.expires_in === "number" &&
    isAuthUser(candidate.user)
  );
}

export function resolveSafePostLoginRedirect(
  path: string | null | undefined,
  fallback: string = "/",
): string {
  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    path.startsWith("//")
  ) {
    return fallback;
  }

  return path;
}

export function persistPostLoginRedirect(path: string): void {
  if (!isBrowser()) {
    return;
  }

  sessionStorage.setItem(
    POST_LOGIN_REDIRECT_STORAGE_KEY,
    resolveSafePostLoginRedirect(path),
  );
}

export function consumePostLoginRedirect(fallback: string = "/"): string {
  if (!isBrowser()) {
    return fallback;
  }

  const storedPath = sessionStorage.getItem(POST_LOGIN_REDIRECT_STORAGE_KEY);
  sessionStorage.removeItem(POST_LOGIN_REDIRECT_STORAGE_KEY);
  return resolveSafePostLoginRedirect(storedPath, fallback);
}

export function persistAuthSession(session: AuthSession): void {
  if (!isBrowser()) {
    return;
  }

  sessionStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
  emitAuthSessionChanged();
}

export function loadAuthSession(): AuthSession | null {
  if (!isBrowser()) {
    return null;
  }
  const raw = sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isAuthSession(parsed)) {
      sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    return null;
  }
}

export function clearAuthSession(): void {
  if (!isBrowser()) {
    return;
  }

  sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
  emitAuthSessionChanged();
}
