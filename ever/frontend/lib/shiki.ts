import "server-only";
import { createHighlighter, type Highlighter } from "shiki";

let highlighterPromise: Promise<Highlighter> | null = null;

const SUPPORTED_LANGUAGES = [
  "javascript",
  "typescript",
  "jsx",
  "tsx",
  "python",
  "bash",
  "sh",
  "shell",
  "json",
  "html",
  "css",
  "yaml",
  "markdown",
  "sql",
  "java",
  "c",
  "cpp",
  "go",
  "rust",
  "ruby",
  "php",
  "swift",
  "kotlin",
  "dart",
  "diff",
  "xml",
] as const;

const THEMES = { light: "github-light", dark: "github-dark" } as const;

function getHighlighter(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({
      themes: [THEMES.light, THEMES.dark],
      langs: [...SUPPORTED_LANGUAGES],
    });
  }
  return highlighterPromise;
}

/**
 * Highlight code using Shiki (server-side).
 * Returns highlighted HTML string, or null if the language is unsupported
 * (fallback to plain text rendering on the client).
 */
export async function highlightCode(
  code: string,
  lang: string,
): Promise<string | null> {
  try {
    const highlighter = await getHighlighter();
    const loadedLangs = highlighter.getLoadedLanguages();

    if (!loadedLangs.includes(lang as never)) {
      // Unsupported language: return null for plain text fallback (CA3)
      return null;
    }

    return highlighter.codeToHtml(code, {
      lang,
      themes: THEMES,
      defaultColor: false,
    });
  } catch {
    // Any error: return null for plain text fallback (never throw)
    return null;
  }
}

/**
 * Extract code blocks from markdown content and pre-highlight them.
 * Returns a map of `${lang}:::${code}` -> highlighted HTML.
 */
export async function highlightMarkdownCodeBlocks(
  markdown: string,
): Promise<Record<string, string>> {
  const codeBlockRegex = /```(\w+)?\n([\s\S]*?)```/g;
  const blocks: { lang: string; code: string }[] = [];
  let match: RegExpExecArray | null;

  while ((match = codeBlockRegex.exec(markdown)) !== null) {
    const lang = match[1] || "";
    const code = match[2].replace(/\n$/, "");
    if (lang) {
      blocks.push({ lang, code });
    }
  }

  const uniqueBlocks = Array.from(
    new Map(blocks.map((b) => [`${b.lang}:::${b.code}`, b])).values(),
  );
  const results: Record<string, string> = {};

  await Promise.all(
    uniqueBlocks.map(async ({ lang, code }) => {
      const html = await highlightCode(code, lang);
      if (html) {
        results[`${lang}:::${code}`] = html;
      }
    }),
  );

  return results;
}
