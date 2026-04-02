import type { MetadataRoute } from "next";
import { showcaseProducts } from "@/components/showcase/data";
import { absoluteUrl } from "@/lib/seo";

const STATIC_ROUTES = [
  {
    path: "/",
    changeFrequency: "weekly",
    priority: 1,
  },
  {
    path: "/hub",
    changeFrequency: "weekly",
    priority: 0.7,
  },
  {
    path: "/docs/sdk",
    changeFrequency: "weekly",
    priority: 0.8,
  },
  {
    path: "/docs/rest",
    changeFrequency: "weekly",
    priority: 0.8,
  },
  {
    path: "/showcase",
    changeFrequency: "weekly",
    priority: 0.9,
  },
] as const satisfies Array<{
  path: string;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;
  priority: number;
}>;

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  return [
    ...STATIC_ROUTES.map((route) => ({
      url: absoluteUrl(route.path),
      lastModified,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    })),
    ...showcaseProducts.map((product) => ({
      url: absoluteUrl(`/showcase/${product.slug}`),
      lastModified,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
