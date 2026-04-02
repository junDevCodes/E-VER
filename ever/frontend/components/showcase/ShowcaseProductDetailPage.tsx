"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Heart, Search, Share2, ShoppingBag } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import {
  getShowcaseColorVariants,
  hasShowcaseProduct,
  recommendedProducts,
  sizeOptions,
  type ShowcaseProduct,
} from "@/components/showcase/data";
import { ProductArtwork } from "@/components/showcase/ShowcasePrimitives";

type DetailMedia =
  | {
      id: string;
      label: string;
      kind: "image";
      src: string;
      alt: string;
    }
  | {
      id: string;
      label: string;
      kind: "artwork";
      type: ShowcaseProduct["imageType"];
      color: string;
    }
  | {
      id: string;
      label: string;
      kind: "fabric";
      color: string;
    };

function shiftHex(hex: string, amount: number) {
  const value = hex.replace("#", "");
  const normalized = value.length === 3
    ? value
        .split("")
        .map((char) => char + char)
        .join("")
    : value;

  const parts = normalized.match(/.{2}/g);

  if (!parts) {
    return hex;
  }

  const adjusted = parts.map((part) => {
    const channel = Number.parseInt(part, 16);
    const next = Math.max(0, Math.min(255, channel + amount));
    return next.toString(16).padStart(2, "0");
  });

  return `#${adjusted.join("")}`;
}

function buildDetailMedia(product: ShowcaseProduct): DetailMedia[] {
  if (product.detailImages) {
    return [
      {
        id: "front",
        label: "정면",
        kind: "image",
        src: product.detailImages.front,
        alt: `${product.name} front`,
      },
      {
        id: "back",
        label: "후면",
        kind: "image",
        src: product.detailImages.back,
        alt: `${product.name} back`,
      },
      {
        id: "detail",
        label: "확대",
        kind: "image",
        src: product.detailImages.detail,
        alt: `${product.name} detail`,
      },
      {
        id: "side",
        label: "측면",
        kind: "image",
        src: product.detailImages.side,
        alt: `${product.name} side`,
      },
    ];
  }

  const media: DetailMedia[] = [];

  if (product.imageSrc) {
    media.push({
      id: "primary-image",
      label: "정면",
      kind: "image",
      src: product.imageSrc,
      alt: product.name,
    });
  }

  media.push(
    {
      id: "silhouette",
      label: "실루엣",
      kind: "artwork",
      type: product.imageType,
      color: product.color,
    },
    {
      id: "fabric",
      label: "소재",
      kind: "fabric",
      color: product.color,
    },
    {
      id: "tone",
      label: "컬러",
      kind: "artwork",
      type: product.imageType,
      color: shiftHex(product.color, 22),
    }
  );

  return media;
}

function DetailMediaPreview({
  item,
  product,
  thumbnail = false,
}: {
  item: DetailMedia;
  product: ShowcaseProduct;
  thumbnail?: boolean;
}) {
  const panelClassName = thumbnail
    ? "relative h-full w-full overflow-hidden bg-[#f5f7f9]"
    : "relative h-full w-full overflow-hidden bg-[#f6f7f8]";

  if (item.kind === "image") {
    return (
      <div className={panelClassName}>
        <Image
          src={item.src}
          alt={item.alt}
          fill
          unoptimized
          quality={100}
          sizes={thumbnail ? "96px" : "(min-width: 1024px) 58vw, 100vw"}
          priority={!thumbnail}
          className={thumbnail ? "object-contain p-2" : "object-contain p-6 md:p-10"}
        />
      </div>
    );
  }

  if (item.kind === "fabric") {
    return (
      <div
        className={`${panelClassName} ${
          thumbnail ? "" : "shadow-[inset_0_0_0_1px_rgba(0,0,0,0.04)]"
        }`}
        style={{
          backgroundColor: shiftHex(item.color, -10),
          backgroundImage:
            "linear-gradient(135deg, rgba(255,255,255,0.16), rgba(255,255,255,0.02)), repeating-linear-gradient(90deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 7px)",
        }}
      >
        {!thumbnail ? (
          <div className="absolute inset-x-6 bottom-6 rounded bg-white/84 px-4 py-3 text-[11px] text-[#4f5a5b] backdrop-blur-sm">
            미세한 립 텍스처와 매트한 표면감이 살아 있는 소재 디테일
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className={panelClassName}>
      <ProductArtwork
        type={item.type}
        color={item.color}
        className={
          thumbnail
            ? "h-full w-full bg-[#f5f7f9]"
            : "h-full w-full bg-[radial-gradient(circle_at_50%_25%,#ffffff_0%,#f2f4f6_55%,#eef1f3_100%)]"
        }
      />
      {!thumbnail ? (
        <div className="absolute left-6 top-6 rounded-full bg-white/85 px-3 py-1 text-[10px] font-medium tracking-[0.08em] text-[#65717b]">
          {product.brand}
        </div>
      ) : null}
    </div>
  );
}

function StyledWithCard({ product }: { product: ShowcaseProduct }) {
  const href = hasShowcaseProduct(product.slug) ? `/showcase/${product.slug}` : null;
  const content = (
    <div className="space-y-3">
      <div className="relative h-[220px] overflow-hidden bg-[#f6f7f8]">
        {product.imageSrc ? (
          <Image
            src={product.imageSrc}
            alt={product.name}
            fill
            className="object-contain p-4 transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <ProductArtwork
            type={product.imageType}
            color={product.color}
            className="h-full w-full bg-[#f6f7f8]"
          />
        )}
      </div>
      <div className="space-y-1">
        <p className="text-[9px] font-medium tracking-[0.08em] text-[#9aa1ab]">
          {product.brand}
        </p>
        <p className="text-[12px] font-medium tracking-[-0.03em] text-[#1e2328]">
          {product.name}
        </p>
        <p className="text-[11px] font-semibold text-[#111]">{product.price}</p>
      </div>
    </div>
  );

  if (!href) {
    return <div className="block opacity-85">{content}</div>;
  }

  return (
    <Link href={href} className="group block">
      {content}
    </Link>
  );
}

export function ShowcaseProductDetailPage({ product }: { product: ShowcaseProduct }) {
  const router = useRouter();
  const detailMedia = buildDetailMedia(product);
  const firstMediaId = detailMedia[0]?.id ?? "primary-image";
  const [selectedMediaId, setSelectedMediaId] = useState(firstMediaId);
  const [selectedSize, setSelectedSize] = useState("M");
  const variantProducts = useMemo(
    () => getShowcaseColorVariants(product),
    [product],
  );
  const fitHref = `/showcase/${product.slug}/fit?size=${encodeURIComponent(
    selectedSize
  )}&color=${encodeURIComponent(product.color)}`;

  useEffect(() => {
    setSelectedMediaId(firstMediaId);
  }, [firstMediaId]);

  const selectedMedia =
    detailMedia.find((item) => item.id === selectedMediaId) ?? detailMedia[0];

  return (
    <div className="min-h-screen bg-white text-[#111]">
      <header className="bg-[#1c1c1c] text-white">
        <div className="mx-auto flex h-[58px] max-w-[1680px] items-center justify-between px-4 md:px-8">
          <div className="flex items-end">
            <span className="text-[22px] font-extrabold uppercase leading-none tracking-[-0.08em]">
              SSASINSA
            </span>
          </div>
          <div className="flex items-center gap-3 text-white/90">
            <Link
              href="/"
              className="flex items-center gap-1.5 rounded-full bg-white/12 px-4 py-1.5 text-[11px] font-semibold tracking-[0.06em] text-white transition hover:bg-white/20"
            >
              E-VER
              <span className="text-[9px] text-white/60">→</span>
            </Link>
            <Search size={14} strokeWidth={1.8} />
            <Heart size={14} strokeWidth={1.8} />
            <ShoppingBag size={14} strokeWidth={1.8} />
            <Share2 size={14} strokeWidth={1.8} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1680px] px-4 pb-16 pt-6 md:px-8 md:pb-24 md:pt-8">
        <div className="mb-6 flex flex-wrap items-center gap-2 text-[10px] tracking-[0.08em] text-[#b1b6bd]">
          <Link href="/showcase" className="hover:text-[#666]">
            홈
          </Link>
          <span>/</span>
          <span>의류</span>
          <span>/</span>
          <span className="text-[#80858d]">{product.name}</span>
        </div>

        <section className="grid gap-10 lg:grid-cols-[minmax(0,0.98fr)_minmax(360px,0.72fr)] lg:gap-14">
          <div className="space-y-5">
            <div className="relative h-[520px] overflow-hidden bg-[#f7f8f9] md:h-[680px]">
              <DetailMediaPreview item={selectedMedia} product={product} />
            </div>

            <div className="grid grid-cols-4 gap-3 md:max-w-[520px]">
              {detailMedia.map((item) => {
                const isSelected = item.id === selectedMedia.id;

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

        <section className="mt-18">
          <div className="mb-8 flex items-end justify-between gap-4 border-b border-[#eceef1] pb-3">
            <div>
              <h2 className="text-[24px] font-semibold tracking-[-0.05em] text-[#1a1d21]">
                함께 코디하다
              </h2>
              <p className="mt-1 text-[11px] tracking-[0.08em] text-[#9ca3ad]">
                기본 아이템과 함께 스타일링하면 더 자연스러운 실루엣을 완성할 수 있어요.
              </p>
            </div>
            <div className="flex items-center gap-2 text-[#9ea4ad]">
              <button className="rounded-full border border-[#d7dde4] p-2">
                <ChevronLeft size={14} />
              </button>
              <button className="rounded-full border border-[#d7dde4] p-2">
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-4">
            {recommendedProducts.map((item) => (
              <StyledWithCard key={item.slug} product={item} />
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#eceff3] bg-[#f8f9fc]">
        <div className="mx-auto grid max-w-[1680px] gap-10 px-4 py-11 text-[#667085] md:grid-cols-[1.2fr_0.8fr_0.8fr_1fr] md:px-8">
          <div>
            <div className="flex items-end text-[#1b1f28]">
              <span className="text-[24px] font-extrabold uppercase leading-[24px] tracking-[-1.2px]">
                SSASINSA
              </span>
            </div>
            <p className="mt-5 max-w-[255px] text-[11px] leading-6">
              AI 기반 가상 피팅으로 상품 비교부터 스타일링 추천까지 더 빠르게 이어집니다.
            </p>
            <div className="mt-5 flex items-center gap-4 text-[#98a2b3]">
              <span>&lt;</span>
              <span>&gt;</span>
              <span>@</span>
            </div>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold tracking-[0.08em] text-[#7f8a9a]">
              쇼핑
            </h3>
            <div className="mt-5 space-y-3 text-[11px]">
              <p>모든 상품</p>
              <p>신상품</p>
              <p>베스트</p>
              <p>가상 피팅 랩</p>
            </div>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold tracking-[0.08em] text-[#7f8a9a]">
              고객 서비스
            </h3>
            <div className="mt-5 space-y-3 text-[11px]">
              <p>문의하기</p>
              <p>배송 안내</p>
              <p>교환 및 환불</p>
              <p>FAQ</p>
            </div>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold tracking-[0.08em] text-[#7f8a9a]">
              뉴스레터
            </h3>
            <p className="mt-5 max-w-[260px] text-[11px] leading-6">
              첫 주문 혜택과 최신 가상 피팅 소식을 이메일로 받아보세요.
            </p>
            <div className="mt-4 flex max-w-[300px] overflow-hidden border border-[#dde3ea] bg-white">
              <input
                className="min-w-0 flex-1 px-4 py-3 text-[11px] outline-none"
                placeholder="이메일 주소"
              />
              <button className="bg-black px-5 text-[10px] font-semibold tracking-[0.08em] text-white">
                구독
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-[#eceff3]">
          <div className="mx-auto flex max-w-[1680px] flex-col gap-3 px-4 py-5 text-[10px] tracking-[0.04em] text-[#b0b8c4] md:flex-row md:items-center md:justify-between md:px-8">
            <p>© 2024 SSASINSA. ALL RIGHTS RESERVED.</p>
            <div className="flex gap-6">
              <span>개인정보처리방침</span>
              <span>이용약관</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
