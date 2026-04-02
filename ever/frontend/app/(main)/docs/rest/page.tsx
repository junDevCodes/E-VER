import type { Metadata } from "next";
import RestDocsPageClient from "@/components/docs/rest/RestDocsPageClient";
import { createPageMetadata } from "@/lib/seo";

export const dynamic = "force-static";
export const metadata: Metadata = createPageMetadata({
  title: "REST API 문서",
  description: "E-VER | REST API 엔드포인트와 요청 및 응답 예제를 확인하세요.",
  path: "/docs/rest",
  keywords: ["REST API", "API 문서"],
});

export default function RestDocsPage() {
  return <RestDocsPageClient />;
}
