import { NextResponse } from "next/server";

/**
 * 프론트엔드 헬스체크 엔드포인트
 *
 * 필수 환경변수가 런타임에 주입되었는지 검증합니다.
 * Docker Compose healthcheck와 Jenkins 파이프라인에서 호출됩니다.
 *
 * - 200: 모든 필수 변수 존재
 * - 503: 누락된 변수 있음
 */
const REQUIRED_ENVS = ["NEXT_PUBLIC_TEST_API_HOST"];

export async function GET() {
  const missing = REQUIRED_ENVS.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    return NextResponse.json(
      { status: "unhealthy", missing },
      { status: 503 },
    );
  }

  return NextResponse.json({
    status: "ok",
    timestamp: new Date().toISOString(),
  });
}
