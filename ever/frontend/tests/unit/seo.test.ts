import { afterEach, describe, expect, it } from "vitest";
import { absoluteUrl, createPageMetadata, getSiteUrl } from "@/lib/seo";

const env = process.env as Record<string, string | undefined>;
const originalNodeEnv = env.NODE_ENV;
const originalSiteUrl = env.NEXT_PUBLIC_SITE_URL;

afterEach(() => {
  env.NODE_ENV = originalNodeEnv;

  if (originalSiteUrl === undefined) {
    delete env.NEXT_PUBLIC_SITE_URL;
  } else {
    env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
  }
});

describe("seo helpers", () => {
  it("NEXT_PUBLIC_SITE_URL이 있으면 canonical base로 사용해야 한다", () => {
    env.NEXT_PUBLIC_SITE_URL = "https://example.com/";

    expect(getSiteUrl().toString()).toBe("https://example.com/");
    expect(absoluteUrl("/showcase")).toBe("https://example.com/showcase");
  });

  it("production에서는 기본 프로덕션 도메인을 fallback으로 사용해야 한다", () => {
    delete env.NEXT_PUBLIC_SITE_URL;
    env.NODE_ENV = "production";

    expect(absoluteUrl("/docs/sdk")).toBe("https://j14m104.p.ssafy.io/docs/sdk");
  });

  it("페이지 메타데이터에 canonical과 OG 이미지가 포함되어야 한다", () => {
    env.NEXT_PUBLIC_SITE_URL = "https://example.com";

    const metadata = createPageMetadata({
      title: "쇼케이스",
      description: "쇼케이스 메타데이터",
      path: "/showcase",
      image: "/images/og-default.png",
    });

    expect(metadata.alternates?.canonical).toBe("https://example.com/showcase");
    expect(metadata.openGraph?.images).toEqual([
      {
        url: "https://example.com/images/og-default.png",
        alt: "쇼케이스",
      },
    ]);
  });
});
