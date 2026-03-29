import { NextRequest, NextResponse } from "next/server";

/**
 * refresh_token HttpOnly 쿠키 존재 여부로 인증을 판별하는 route protection middleware.
 *
 * - 쿠키 이름: "refresh_token" (백엔드 config.py refresh_cookie_name 기본값)
 * - 미인증 시 /team 으로 redirect (원래 경로를 ?redirect= 쿼리 파라미터로 보존)
 * - matcher: /team/garments/*, /team/usage/* 만 적용
 */

const REFRESH_COOKIE_NAME = "refresh_token";

const LOGIN_PATH = "/team";

export function middleware(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME);

  if (!refreshToken) {
    const redirectUrl = new URL(LOGIN_PATH, request.url);
    redirectUrl.searchParams.set("redirect", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(redirectUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/team/garments/:path*", "/team/usage/:path*"],
};
