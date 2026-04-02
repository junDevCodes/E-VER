import type { MetadataRoute } from "next";
import { absoluteUrl, getSiteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/login",
        "/signup",
        "/auth",
        "/auth/",
        "/team",
        "/team/",
        "/fit-test",
        "/vision-harness",
        "/internal",
        "/internal/",
        "/showcase/lab",
        "/showcase/*/fit",
        "/showcase/*/fit/side-hide",
      ],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
    host: getSiteUrl().origin,
  };
}
