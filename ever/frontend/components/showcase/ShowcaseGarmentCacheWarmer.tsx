"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { showcaseProducts } from "@/components/showcase/data";
import { SHOWCASE_GARMENT_PRELOAD_URLS } from "@/components/showcase/showcaseGarmentPreload";
import { warmGarmentCaches } from "@/lib/ar/garmentCache";

export function ShowcaseGarmentCacheWarmer() {
  const router = useRouter();

  useEffect(() => {
    warmGarmentCaches(SHOWCASE_GARMENT_PRELOAD_URLS);

    showcaseProducts.forEach((product) => {
      router.prefetch(`/showcase/${product.slug}`);
      router.prefetch(`/showcase/${product.slug}/fit`);
    });
  }, [router]);

  return null;
}
