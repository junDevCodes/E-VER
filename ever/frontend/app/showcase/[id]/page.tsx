import type { Metadata } from "next";
import { getShowcaseProduct } from "@/components/showcase/data";
import { ShowcaseProductDetailPage } from "@/components/showcase/ShowcaseProductDetailPage";
import { createNoIndexMetadata, createPageMetadata } from "@/lib/seo";
import { notFound } from "next/navigation";

function buildShowcaseProductDescription(id: string): string {
  const product = getShowcaseProduct(id);

  if (!product) {
    return "요청한 쇼케이스 상품을 찾을 수 없습니다.";
  }

  return `E-VER | ${product.brand} ${product.name} ${product.price}. 컬러 옵션과 가상 피팅 체험을 확인하세요.`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const product = getShowcaseProduct(id);

  if (!product) {
    return createNoIndexMetadata({
      title: "상품을 찾을 수 없습니다",
      description: "요청한 쇼케이스 상품을 찾을 수 없습니다.",
    });
  }

  const title = `${product.brand} ${product.name}`;
  const description = buildShowcaseProductDescription(id);
  const imagePath =
    product.detailImages?.front ?? product.imageSrc ?? "/images/og-default.png";

  return createPageMetadata({
    title,
    description,
    path: `/showcase/${product.slug}`,
    image: imagePath,
    keywords: [product.brand, product.name, "쇼케이스", "가상 피팅"],
  });
}

export default async function ShowcaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const product = getShowcaseProduct(id);

  if (!product) {
    notFound();
  }

  return <ShowcaseProductDetailPage product={product} />;
}
