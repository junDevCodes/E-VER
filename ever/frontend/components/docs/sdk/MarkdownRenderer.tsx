"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import { Check, Copy } from "lucide-react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneLight } from "react-syntax-highlighter/dist/esm/styles/prism";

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
            const code = String(children).replace(/\n$/, "");
            const isBlock = Boolean(language) || code.includes("\n");

            if (isBlock) {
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
    <div className="flex w-full flex-col font-d2coding text-base">
      <div className="flex items-center justify-between bg-[#A2C753] px-4 py-2 text-black">
        <span className="font-semibold">{language || "text"}</span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 transition-colors hover:text-black/70"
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
      <div className="p-4 bg-[#F4EFE6] text-black overflow-x-auto">
        {highlightedHtml ? (
          <div
            className="shiki-container [&>pre]:m-0 [&>pre]:bg-transparent! [&>pre]:p-0 [&_code]:font-d2coding"
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />
        ) : (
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
        )}
      </div>
    </div>
  );
}
