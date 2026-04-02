import type { Metadata } from "next";
import JsonLdScript from "@/components/common/JsonLdScript";
import RestDocsPageClient from "@/components/docs/rest/RestDocsPageClient";
import { createDocsJsonLd, createPageMetadata } from "@/lib/seo";

export const dynamic = "force-static";
const restDocsDescription =
  "E-VER | REST API 엔드포인트와 요청 및 응답 예제를 확인하세요.";
export const metadata: Metadata = createPageMetadata({
  title: "REST API 문서",
  description: restDocsDescription,
  path: "/docs/rest",
  keywords: ["REST API", "API 문서"],
});

export default function RestDocsPage() {
  const jsonLd = createDocsJsonLd({
    title: "REST API 문서",
    description: restDocsDescription,
    path: "/docs/rest",
  });

  return (
    <>
      <JsonLdScript data={jsonLd} />
      <RestDocsPageClient />
    </>
  );
}
