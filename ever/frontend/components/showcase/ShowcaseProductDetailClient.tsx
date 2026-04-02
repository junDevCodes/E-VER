"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { sizeOptions, type ShowcaseProduct } from "@/components/showcase/data";
import {
  DetailMediaPreview,
  type DetailMedia,
} from "@/components/showcase/ShowcaseProductDetailShared";

export function ShowcaseProductDetailClient({
  product,
  detailMedia,
  variantProducts,
}: {
  product: ShowcaseProduct;
  detailMedia: DetailMedia[];
  variantProducts: ShowcaseProduct[];
}) {
  const router = useRouter();
  const firstMediaId = detailMedia[0]?.id ?? "primary-image";
  const [selectedMediaId, setSelectedMediaId] = useState(firstMediaId);
  const [selectedSize, setSelectedSize] = useState("M");
  const fitHref = useMemo(
    () =>
      `/showcase/${product.slug}/fit?size=${encodeURIComponent(
        selectedSize,
      )}&color=${encodeURIComponent(product.color)}`,
    [product.color, product.slug, selectedSize],
  );

  useEffect(() => {
    setSelectedMediaId(firstMediaId);
  }, [firstMediaId]);

  const selectedMedia =
    detailMedia.find((item) => item.id === selectedMediaId) ?? detailMedia[0];

  return (
    <section className="grid gap-10 lg:grid-cols-[minmax(0,0.98fr)_minmax(360px,0.72fr)] lg:gap-14">
      <div className="space-y-5">
        <div className="relative h-[520px] overflow-hidden bg-[#f7f8f9] md:h-[680px]">
          {selectedMedia ? (
            <DetailMediaPreview item={selectedMedia} product={product} />
          ) : null}
        </div>

        <div className="grid grid-cols-4 gap-3 md:max-w-[520px]">
          {detailMedia.map((item) => {
            const isSelected = item.id === selectedMedia?.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedMediaId(item.id)}
                className={`overflow-hidden border transition ${
                  isSelected ? "border-[#1b1b1b]" : "border-[#e7e8ea]"
                }`}
              >
                <div className="h-[96px]">
                  <DetailMediaPreview item={item} product={product} thumbnail />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="max-w-[540px] space-y-6">
        <div className="space-y-3 border-b border-[#eceef1] pb-6">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#9fa6ad]">
            {product.brand}
          </p>
          <div className="space-y-2">
            <h1 className="text-[34px] font-semibold tracking-[-0.05em] text-[#1a1d21] md:text-[40px]">
              {product.name}
            </h1>
            <div className="flex items-center gap-3">
              <p className="text-[28px] font-semibold tracking-[-0.04em] text-[#16181b]">
                {product.price}
              </p>
              <span className="bg-[#111] px-2 py-1 text-[10px] font-semibold text-white">
                NEW
              </span>
            </div>
          </div>
          <p className="max-w-[480px] text-[12px] leading-6 text-[#666d75]">
            유연한 실루엣과 안정적인 핏 밸런스를 갖춘 데일리 스웨트 아이템입니다.
            클릭한 상품 이미지를 중심으로 상세 확인과 가상 피팅 흐름이 자연스럽게
            이어지도록 구성했습니다.
          </p>
        </div>

        <div className="space-y-5 border-b border-[#eceef1] pb-6">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold tracking-[0.1em] text-[#8e97a3]">
              색상
            </p>
            <span className="text-[10px] tracking-[0.08em] text-[#b0b6be]">
              사용 가능한 색상 {variantProducts.length}개
            </span>
          </div>
          <div className="flex gap-2.5">
            {variantProducts.map((variant, index) => (
              <button
                key={variant.slug}
                type="button"
                onClick={() => {
                  if (variant.slug === product.slug) {
                    return;
                  }

                  router.replace(`/showcase/${variant.slug}`);
                }}
                className={`h-7 w-7 rounded-full border transition ${
                  variant.slug === product.slug
                    ? "border-[#111] ring-2 ring-[#111]/10"
                    : "border-[#d8dce1]"
                }`}
                style={{ backgroundColor: variant.color }}
                aria-label={`색상 ${index + 1}`}
              />
            ))}
          </div>

          <div className="grid gap-3">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold tracking-[0.1em] text-[#8e97a3]">
                사이즈
              </p>
              <span className="text-[10px] tracking-[0.08em] text-[#b0b6be]">
                추천 사이즈 {selectedSize}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {sizeOptions.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setSelectedSize(size)}
                  className={`h-11 border text-[12px] font-semibold transition ${
                    size === selectedSize
                      ? "border-[#111] bg-[#111] text-white"
                      : "border-[#dfe3e7] text-[#69717a]"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-[1fr_56px] gap-3">
            <button className="h-12 bg-[#111] text-[12px] font-semibold tracking-[0.08em] text-white">
              장바구니 담기
            </button>
            <button className="flex items-center justify-center border border-[#d8dde2] text-[#6b737d] transition hover:border-[#b7bfc7]">
              <Heart size={18} strokeWidth={1.8} />
            </button>
          </div>

          <div className="bg-[#f4f7fa] px-5 py-5 text-center">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-[#8f98a3]">
              핏 가이드
            </p>
            <p className="mt-2 text-[11px] leading-5 text-[#7d858f]">
              내 체형과 선택한 상품 정보를 바탕으로
              <br />
              AI 추천 사이즈와 가상 피팅을 바로 확인할 수 있습니다.
            </p>
            <Link
              href={fitHref}
              className="mt-4 inline-flex h-11 min-w-[220px] items-center justify-center bg-[#111] px-6 text-[11px] font-semibold tracking-[0.08em] text-white"
            >
              AI 추천 사이즈 보기
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
