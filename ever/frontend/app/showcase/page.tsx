import type { Metadata } from "next";
import { ShowcaseHomePage } from "@/components/showcase/ShowcaseHomePage";
import { preloadShowcaseGarments } from "@/components/showcase/showcaseGarmentPreload";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "쇼케이스",
  description: "E-VER | 쇼케이스에서 상품 상세와 가상 피팅 경험을 살펴보세요.",
  path: "/showcase",
  keywords: ["쇼케이스", "상품 상세", "가상 피팅 데모"],
});

export default function ShowcasePage() {
  preloadShowcaseGarments();
  return <ShowcaseHomePage />;
}
