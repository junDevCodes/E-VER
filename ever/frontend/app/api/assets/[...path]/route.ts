import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * 로컬 개발용 정적 에셋 서빙.
 * /assets/* 요청을 ever/data/assets/* 파일로 매핑한다.
 * 프로덕션에서는 nginx가 직접 서빙하므로 이 라우트는 사용되지 않는다.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await params;
  const relativePath = segments.join("/");

  // 디렉토리 트래버설 방지
  if (relativePath.includes("..")) {
    return NextResponse.json({ error: "invalid path" }, { status: 400 });
  }

  const dataDir = join(process.cwd(), "..", "data", "assets");
  const filePath = join(dataDir, relativePath);

  try {
    const buffer = await readFile(filePath);

    const ext = relativePath.split(".").pop()?.toLowerCase();
    const contentType =
      ext === "glb"
        ? "model/gltf-binary"
        : ext === "gltf"
          ? "model/gltf+json"
          : ext === "png"
            ? "image/png"
            : ext === "jpg" || ext === "jpeg"
              ? "image/jpeg"
              : "application/octet-stream";

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
}
