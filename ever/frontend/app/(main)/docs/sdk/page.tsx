import type { Metadata } from "next";
import { cache } from "react";
import { readFile } from "node:fs/promises";
import path from "node:path";
import JsonLdScript from "@/components/common/JsonLdScript";
import MarkdownRenderer from "@/components/docs/sdk/MarkdownRenderer";
import TableOfContents from "@/components/docs/sdk/TableOfContents";
import { createDocsJsonLd, createPageMetadata } from "@/lib/seo";
import { highlightMarkdownCodeBlocks } from "@/lib/shiki";
import "./scrollbar.css";

export const dynamic = "force-static";
const sdkDocsDescription = "E-VER | SDK 설치, Quick Start, 연동 방법을 문서로 확인하세요.";
export const metadata: Metadata = createPageMetadata({
  title: "SDK 문서",
  description: sdkDocsDescription,
  path: "/docs/sdk",
  keywords: ["SDK 문서", "Quick Start", "설치 가이드"],
});

const getSdkDocsPayload = cache(async () => {
  const content = await readFile(
    path.join(process.cwd(), "components/docs/sdk/content.md"),
    "utf8",
  );
  const highlightedBlocks = await highlightMarkdownCodeBlocks(content);

  return {
    content,
    highlightedBlocks,
  };
});

export default async function SdkDocsPage() {
  const { content, highlightedBlocks } = await getSdkDocsPayload();
  const jsonLd = createDocsJsonLd({
    title: "SDK 문서",
    description: sdkDocsDescription,
    path: "/docs/sdk",
  });

  return (
    <div className="relative flex w-full h-full overflow-hidden">
      <JsonLdScript data={jsonLd} />
      {/* Main Content Area */}
      <div
        id="docs-scroll-container"
        className="flex-1 w-full px-10 py-[40px] overflow-y-auto flex flex-col items-center gap-12 relative z-10 h-full scrollbar-docs"
      >
        <div className="flex flex-col gap-20 w-full max-w-[1400px] pb-36">
          <MarkdownRenderer
            content={content}
            highlightedBlocks={highlightedBlocks}
          />
        </div>
      </div>

      {/* Right Table of Contents Sidebar — absolute so it doesn't shift content */}
      <div className="hidden lg:flex absolute right-0 top-0 h-full z-20">
        <TableOfContents content={content} />
      </div>
    </div>
  );
}
