"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import { Check, Copy } from "lucide-react";

export default function MarkdownRenderer({ content }: { content: string }) {
  return (
    <article className="prose prose-slate max-w-none font-pretendard">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSlug]}
        components={{
          pre({ children }) {
            return (
              <div className="not-prose my-6 rounded-lg overflow-hidden border border-[#A2C753]/30">
                {children}
              </div>
            );
          },
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || "");
            const language = match ? match[1] : "";
            const isBlock = match;

            if (isBlock) {
              return (
                <CodeBlock
                  language={language}
                  code={String(children).replace(/\n$/, "")}
                />
              );
            }

            return (
              <code
                className="bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded text-base text-pink-600 dark:text-pink-400 font-d2coding"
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
    <div className="flex flex-col w-full font-d2coding text-base">
      {/* Header bar (Green) */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#A2C753] text-black">
        <span className="font-semibold">{language || "text"}</span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 hover:text-black/70 transition-colors"
          aria-label="Copy code"
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
          <span className="text-base">{copied ? "Copied!" : "copy"}</span>
        </button>
      </div>
      {/* Code body (Beige) */}
      <div className="p-4 bg-[#F4EFE6] text-black overflow-x-auto">
        <pre className="m-0 bg-transparent p-0">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}
