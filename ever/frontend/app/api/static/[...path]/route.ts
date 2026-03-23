import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * 로컬 개발용 정적 파일 서빙.
 * /static/* 요청을 ever/data/* 파일로 매핑한다.
 * nginx dev.conf 매핑 참조:
 *   /static/uploads/  → /data/uploads/
 *   /static/glb/      → /data/assets/glb/
 *   /static/rigged/   → /data/assets/rigged/
 *   /static/garments/ → /data/assets/garments/
 */
const STATIC_ALIAS: Record<string, string> = {
  uploads: join("..", "data", "uploads"),
  glb: join("..", "data", "assets", "glb"),
  rigged: join("..", "data", "assets", "rigged"),
  garments: join("..", "data", "assets", "garments"),
};

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await params;
  const relativePath = segments.join("/");

  if (relativePath.includes("..")) {
    return NextResponse.json({ error: "invalid path" }, { status: 400 });
  }

  const prefix = segments[0];
  const aliasBase = STATIC_ALIAS[prefix];

  let filePath: string;
  if (aliasBase) {
    filePath = join(process.cwd(), aliasBase, ...segments.slice(1));
  } else {
    filePath = join(process.cwd(), "..", "data", "static", relativePath);
  }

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
