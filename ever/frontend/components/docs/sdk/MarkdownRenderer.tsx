"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import { Check, Copy } from "lucide-react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneLight } from "react-syntax-highlighter/dist/esm/styles/prism";

export default function MarkdownRenderer({ content }: { content: string }) {
  return (
    <article className="prose prose-slate max-w-none font-pretendard pb-36">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSlug]}
        components={{
          pre({ children }) {
            return (
              <div className="not-prose my-6 overflow-hidden rounded-lg border border-[#A2C753]/30">
                {children}
              </div>
            );
          },
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || "");
            const language = match ? match[1] : "";

            if (language) {
              return (
                <CodeBlock
                  language={language}
                  code={String(children).replace(/\n$/, "")}
                />
              );
            }

            return (
              <code
                className="rounded-md border border-[#A2C753]/35 bg-[#F1F5E7] px-1.5 py-0.5 text-base font-d2coding text-[#4E6224]"
                {...props}
              >
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </article>
  );
}

interface CodeBlockProps {
  language: string;
  code: string;
}

function CodeBlock({ language, code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex w-full flex-col font-d2coding text-base">
      <div className="flex items-center justify-between bg-[#A2C753] px-4 py-2 text-black">
        <span className="font-semibold">{language || "text"}</span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 transition-colors hover:text-black/70"
          aria-label="Copy code"
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
          <span className="text-base">{copied ? "Copied!" : "copy"}</span>
        </button>
      </div>

      <div className="overflow-x-auto bg-[#F4EFE6] p-4">
        <SyntaxHighlighter
          language={language}
          style={oneLight}
          customStyle={{
            margin: 0,
            padding: 0,
            background: "transparent",
            fontSize: "1rem",
            lineHeight: "1.7",
          }}
          codeTagProps={{
            style: {
              fontFamily: "var(--font-d2coding)",
            },
          }}
          wrapLongLines
        >
          {code}
        </SyntaxHighlighter>
      </div>
    </div>
  );
}
