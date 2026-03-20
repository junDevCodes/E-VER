/**
 * 런타임 환경변수 주입 유틸리티
 *
 * Next.js의 NEXT_PUBLIC_* 변수는 빌드 타임에 인라인되므로,
 * Docker 환경에서는 런타임에 Server Component → <script> 태그로 주입합니다.
 *
 * 흐름: docker compose environment → process.env (서버)
 *       → Base64(<script>) → window.__PUBLIC_ENV (클라이언트)
 */

/** 클라이언트에 노출할 환경변수 allowlist */
const PUBLIC_ENV_KEYS = ["NEXT_PUBLIC_TEST_API_HOST"] as const;

/**
 * 서버에서 호출 — allowlist에 해당하는 환경변수를 객체로 반환
 */
export function getPublicEnvMap(): Record<string, string> {
  return Object.fromEntries(
    PUBLIC_ENV_KEYS.map((key) => [key, process.env[key] ?? ""]),
  );
}

/**
 * 서버/클라이언트 모두에서 호출 가능한 환경변수 getter
 *
 * - 서버: process.env에서 직접 읽음
 * - 클라이언트: window.__PUBLIC_ENV에서 읽음
 */
export function getClientEnv(key: string): string {
  if (typeof window !== "undefined") {
    return (
      (window as unknown as { __PUBLIC_ENV?: Record<string, string> })
        .__PUBLIC_ENV?.[key] ?? ""
    );
  }
  return process.env[key] ?? "";
}
