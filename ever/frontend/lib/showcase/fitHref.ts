import type { ShowcaseSupportedSize } from "./fitRecommendation";

interface BuildShowcaseFitHrefOptions {
  slug: string;
  fitRouteSuffix?: string;
  size: ShowcaseSupportedSize;
  color?: string | null;
}

export function buildShowcaseFitHref({
  slug,
  fitRouteSuffix = "/fit",
  size,
  color,
}: BuildShowcaseFitHrefOptions): string {
  const searchParams = new URLSearchParams({
    size,
  });

  if (color) {
    searchParams.set("color", color);
  }

  return `/showcase/${slug}${fitRouteSuffix}?${searchParams.toString()}`;
}
