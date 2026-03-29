import MarkdownRenderer from "@/components/docs/sdk/MarkdownRenderer";
import TableOfContents from "@/components/docs/sdk/TableOfContents";
import { highlightMarkdownCodeBlocks } from "@/lib/shiki";
// We configure Webpack/Turbopack in next.config.ts to treat .md files as raw strings
import content from "@/components/docs/sdk/content.md";
import "./scrollbar.css";

export default async function SdkDocsPage() {
  const highlightedBlocks = await highlightMarkdownCodeBlocks(content);

  return (
    <div className="flex flex-col lg:flex-row w-full h-full items-start justify-start">
      {/* Main Content Area */}
      <div
        id="docs-scroll-container"
        className="flex-1 px-10 py-[30px] overflow-y-auto flex flex-col items-start gap-5 relative z-10 h-full scrollbar-docs"
      >
        <MarkdownRenderer
          content={content}
          highlightedBlocks={highlightedBlocks}
        />
      </div>

      {/* Right Table of Contents Sidebar */}
      <div className="hidden lg:flex shrink-0">
        <TableOfContents content={content} />
      </div>
    </div>
  );
}
