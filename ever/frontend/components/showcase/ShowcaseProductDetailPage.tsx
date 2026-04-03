import Link from "next/link";
import { ChevronLeft, ChevronRight, Search, Share2, ShoppingBag } from "lucide-react";

import {
  getShowcaseColorVariants,
  recommendedProducts,
  type ShowcaseProduct,
} from "@/components/showcase/data";
import { ShowcaseProductDetailClient } from "@/components/showcase/ShowcaseProductDetailClient";
import {
  buildDetailMedia,
  StyledWithCard,
} from "@/components/showcase/ShowcaseProductDetailShared";

export function ShowcaseProductDetailPage({ product }: { product: ShowcaseProduct }) {
  const detailMedia = buildDetailMedia(product);
  const variantProducts = getShowcaseColorVariants(product);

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

        <ShowcaseProductDetailClient
          product={product}
          detailMedia={detailMedia}
          variantProducts={variantProducts}
        />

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
