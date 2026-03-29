"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import { Check, Copy } from "lucide-react";

interface MarkdownRendererProps {
  content: string;
  /** Pre-highlighted code blocks from server-side Shiki processing.
   *  Key format: `${lang}:::${code}` -> highlighted HTML string. */
  highlightedBlocks?: Record<string, string>;
}

export default function MarkdownRenderer({
  content,
  highlightedBlocks = {},
}: MarkdownRendererProps) {
  return (
    <article className="prose prose-slate dark:prose-invert max-w-none font-pretendard">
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
              const code = String(children).replace(/\n$/, "");
              const highlightKey = `${language}:::${code}`;
              return (
                <CodeBlock
                  language={language}
                  code={code}
                  highlightedHtml={highlightedBlocks[highlightKey]}
                />
              );
            }

            return (
              <code
                className="bg-gray-100 dark:bg-[var(--code-bg)] px-1.5 py-0.5 rounded text-base text-pink-600 dark:text-[var(--inline-code-text)] font-d2coding"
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
  /** Pre-highlighted HTML from server-side Shiki. Undefined for unsupported languages. */
  highlightedHtml?: string;
}

function fallbackCopyText(text: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

function CodeBlock({ language, code, highlightedHtml }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      if (fallbackCopyText(code)) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } else {
        setCopyFailed(true);
        setTimeout(() => setCopyFailed(false), 2000);
      }
    }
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
          {copyFailed ? (
            <Copy size={16} className="text-red-600" />
          ) : copied ? (
            <Check size={16} />
          ) : (
            <Copy size={16} />
          )}
          <span className={`text-base ${copyFailed ? "text-red-600" : ""}`}>
            {copyFailed ? "복사 실패" : copied ? "Copied!" : "copy"}
          </span>
        </button>
      </div>
      {/* Code body (Beige) */}
      <div className="p-4 bg-[#F4EFE6] dark:bg-[var(--code-bg)] text-black dark:text-[var(--code-text)] overflow-x-auto">
        {highlightedHtml ? (
          <div
            className="shiki-container [&>pre]:m-0 [&>pre]:bg-transparent [&>pre]:p-0 [&_code]:font-d2coding"
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />
        ) : (
          /* Fallback: plain text for unsupported languages (CA3) */
          <pre className="m-0 bg-transparent p-0">
            <code>{code}</code>
          </pre>
        )}
      </div>
    </div>
  );
}
