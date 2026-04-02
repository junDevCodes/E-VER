import type { Metadata } from "next";

export const SITE_NAME = "E-VER";
export const HOME_TITLE = "E-VER 가상피팅서비스";
export const DEFAULT_DESCRIPTION =
  "E-VER | 가상 피팅 기능을 웹 서비스에 바로 연결하세요";
export const DEFAULT_KEYWORDS = [
  "E-VER",
  "가상 피팅",
  "virtual fitting",
  "패션 테크",
  "웹 SDK",
  "REST API",
];

const DEFAULT_DEV_SITE_URL = "http://localhost:3000";
const DEFAULT_PRODUCTION_SITE_URL = "https://j14m104.p.ssafy.io";
const DEFAULT_OG_IMAGE_PATH = "/images/og-default.png";

type MetadataOptions = {
  title: string;
  description: string;
  path: string;
  image?: string;
  keywords?: string[];
  noIndex?: boolean;
};

function normalizeSiteUrl(url: string): string {
  return url.endsWith("/") ? url.slice(0, -1) : url;
}

export function getSiteUrl(): URL {
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const fallbackUrl =
    process.env.NODE_ENV === "production"
      ? DEFAULT_PRODUCTION_SITE_URL
      : DEFAULT_DEV_SITE_URL;

  return new URL(normalizeSiteUrl(configuredUrl || fallbackUrl));
}

export function absoluteUrl(path = "/"): string {
  return new URL(path, getSiteUrl()).toString();
}

function getOrganizationId(): string {
  return `${absoluteUrl("/") }#organization`;
}

export function createHomeJsonLd() {
  const siteUrl = absoluteUrl("/");

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": getOrganizationId(),
        name: SITE_NAME,
        url: siteUrl,
        logo: {
          "@type": "ImageObject",
          url: absoluteUrl("/images/logo.png"),
        },
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}#website`,
        url: siteUrl,
        name: SITE_NAME,
        description: DEFAULT_DESCRIPTION,
        publisher: {
          "@id": getOrganizationId(),
        },
      },
    ],
  };
}

export function createDocsJsonLd({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  path: string;
}) {
  const pageUrl = absoluteUrl(path);

  return {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: title,
    description,
    url: pageUrl,
    mainEntityOfPage: pageUrl,
    author: {
      "@id": getOrganizationId(),
    },
    publisher: {
      "@id": getOrganizationId(),
    },
    about: {
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: absoluteUrl("/"),
    },
  };
}

function createRobotsDirective(noIndex: boolean): Metadata["robots"] {
  if (!noIndex) {
    return {
      index: true,
      follow: true,
    };
  }

  return {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  };
}

export function createPageMetadata({
  title,
  description,
  path,
  image = DEFAULT_OG_IMAGE_PATH,
  keywords = [],
  noIndex = false,
}: MetadataOptions): Metadata {
  const canonicalUrl = absoluteUrl(path);
  const imageUrl = absoluteUrl(image);

  return {
    title,
    description,
    keywords: [...DEFAULT_KEYWORDS, ...keywords],
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: SITE_NAME,
      locale: "ko_KR",
      type: "website",
      images: [
        {
          url: imageUrl,
          alt: title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
    robots: createRobotsDirective(noIndex),
  };
}

export function createNoIndexMetadata({
  title,
  description,
}: Omit<MetadataOptions, "path">): Metadata {
  return {
    title,
    description,
    keywords: DEFAULT_KEYWORDS,
    robots: createRobotsDirective(true),
  };
}
