"use client";

import { useEffect, useState } from "react";

export function useScrollSpy(
  selectors: string[],
  offset: number = 0,
  containerId: string = "docs-scroll-container",
) {
  const [activeId, setActiveId] = useState<string>("");

  useEffect(() => {
    const container = containerId
      ? document.getElementById(containerId)
      : window;
    if (!container) return;

    const containerNode =
      container === window ? window : (container as HTMLElement);

    const handleScroll = () => {
      const containerTop =
        container === window
          ? 0
          : (container as HTMLElement).getBoundingClientRect().top;

      const visibleHeadings = selectors
        .map((selector) => {
          const element = document.getElementById(selector);
          if (!element) return null;

          const relativeTop =
            element.getBoundingClientRect().top - containerTop;
          return { id: selector, relativeTop };
        })
        .filter(
          (item): item is { id: string; relativeTop: number } => item !== null,
        );

      if (visibleHeadings.length === 0) return;

      // Find the last heading that has crossed the top offset
      const activeHeading = visibleHeadings.findLast(
        (h) => h.relativeTop <= offset,
      );

      // If no heading crossed the top offset (e.g. at the very top of the page), pick the very first one
      const targetId = activeHeading ? activeHeading.id : visibleHeadings[0].id;

      setActiveId(targetId);
    };

    containerNode.addEventListener("scroll", handleScroll, { passive: true });

    const timeoutId = setTimeout(handleScroll, 100);

    return () => {
      containerNode.removeEventListener("scroll", handleScroll);
      clearTimeout(timeoutId);
    };
  }, [selectors, offset, containerId]);

  return activeId;
}
