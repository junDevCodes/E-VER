"use client";

import { useScrollSpy } from "@/hooks/useScrollSpy";
import { useMemo } from "react";
import GithubSlugger from "github-slugger";

type TOCItem = {
  id: string;
  text: string;
  level: number;
};

interface TableOfContentsProps {
  content: string;
}

export default function TableOfContents({ content }: TableOfContentsProps) {
  const headings = useMemo(() => {
    const slugger = new GithubSlugger();
    const headingRegex = /^(#{1,3})\s+(.+)$/gm;
    const items: TOCItem[] = [];

    let match;
    while ((match = headingRegex.exec(content)) !== null) {
      const level = match[1].length;
      const text = match[2].trim();
      const id = slugger.slug(text);
      items.push({ id, text, level });
    }
    return items;
  }, [content]);

  // We track h1, h2, h3 and update the URL when the active hash changes
  const activeId = useScrollSpy(
    headings.map((h) => h.id),
    50,
  );

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    const element = document.getElementById(id);
    const container = document.getElementById("docs-scroll-container");

    if (element && container) {
      const containerRect = container.getBoundingClientRect();
      const elementRect = element.getBoundingClientRect();

      const relativeTop =
        elementRect.top - containerRect.top + container.scrollTop;

      container.scrollTo({ top: relativeTop - 30, behavior: "smooth" });

      window.history.pushState(null, "", `#${id}`);
    }
  };

  return (
    <nav className="sticky top-24 max-h-[calc(100vh-6rem)] overflow-y-auto px-[30px] py-5 hidden lg:flex flex-col justify-start items-end gap-[10px]">
      <ul className="flex flex-col items-end gap-[10px] w-full font-pretendard">
        {headings.map((heading) => {
          const isH1 = heading.level === 1;
          const fontSizeClass = isH1 ? "text-[24px]" : "text-[18px]";
          const isActive = activeId === heading.id;

          return (
            <li key={heading.id} className="w-full text-right">
              <a
                href={`#${heading.id}`}
                onClick={(e) => handleClick(e, heading.id)}
                className={`block transition-colors font-bold wrap-break-word w-full ${fontSizeClass} ${
                  isActive
                    ? "text-ink-black dark:text-[var(--text-primary)]"
                    : "text-ink-black/50 dark:text-[var(--text-secondary)] hover:text-ink-black dark:hover:text-[var(--text-primary)]"
                }`}
              >
                {heading.text}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
