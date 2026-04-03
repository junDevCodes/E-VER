import Image from "next/image";
import Link from "next/link";

import { ShowcaseGarmentCacheWarmer } from "@/components/showcase/ShowcaseGarmentCacheWarmer";
import { ProductArtwork } from "@/components/showcase/ShowcasePrimitives";
import { ShowcaseHeroCarousel } from "@/components/showcase/ShowcaseHeroCarousel";
import { showcaseProducts } from "@/components/showcase/data";

export function ShowcaseHomePage() {
  return (
    <div className="min-h-screen bg-white text-[#111]">
      <ShowcaseGarmentCacheWarmer />
      <header className="bg-[#1d1d1d] text-white">
        <div className="mx-auto flex h-[68px] max-w-[1710px] items-center justify-between px-6 md:h-[76px] md:px-10">
          <div className="flex items-end text-white">
            <Link href="/">
              <span className="text-[24px] font-extrabold uppercase leading-[24px] tracking-[-1.2px]">
                SSASINSA
              </span>
            </Link>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="flex items-center gap-1.5 rounded-full bg-white/12 px-4 py-1.5 text-[11px] font-semibold tracking-[0.06em] text-white transition hover:bg-white/20"
            >
              E-VER
              <span className="text-[9px] text-white/60">→</span>
            </Link>
            {["Icon-2", "Icon", "Icon-1", "Icon-3"].map((name) => (
              <Image
                key={name}
                src={`/showcase-icons/header/${name}.svg`}
                alt={name}
                width={20}
                height={20}
                className="h-[18px] w-auto opacity-95"
              />
            ))}
          </div>
        </div>
      </header>

      <main>
        <ShowcaseHeroCarousel />

        <section className="mx-auto max-w-[1710px] px-6 pb-[150px] pt-6 md:px-10 md:pb-[180px] md:pt-5">
          <div className="border-b border-[#efefef] pb-4">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="text-[18px] font-semibold tracking-[-0.05em] text-[#202020] md:text-[20px]">
                  의류
                </h2>
                <p className="mt-2 text-[10px] tracking-[0.06em] text-[#a4a4a4]">
                  신규 컬렉션
                </p>
              </div>
              <button className="text-[10px] font-medium tracking-[0.04em] text-[#7b7b7b]">
                전체보기
              </button>
            </div>
          </div>

          <div className="grid gap-x-4 gap-y-10 pt-9 md:grid-cols-6">
            {showcaseProducts.map((product) => (
              <Link
                key={product.slug}
                href={`/showcase/${product.slug}`}
                className="block"
              >
                <div className="relative flex h-[164px] items-center justify-center bg-[#f7f8fb] px-3 py-3">
                  {product.imageSrc ? (
                    <Image
                      src={product.imageSrc}
                      alt={product.name}
                      fill
                      className="object-contain p-2"
                    />
                  ) : (
                    <ProductArtwork
                      type={product.imageType}
                      color={product.color}
                      className="h-[150px]"
                    />
                  )}
                </div>
                <div className="pt-3">
                  <p className="text-[9px] font-semibold tracking-[0.08em] text-[#98a2b3]">
                    {product.brand}
                  </p>
                  <p className="mt-1 text-[12px] font-medium tracking-[-0.03em] text-[#212121]">
                    {product.name}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <span className="text-[12px] font-bold text-[#161616]">
                      {product.price}
                    </span>
                    <span className="text-[8px] tracking-[0.04em] text-[#c1c7d0]">
                      {product.reviewText ?? "12 COLORS"}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#eceff3] bg-[#f8f9fc]">
        <div className="mx-auto grid max-w-[1710px] gap-10 px-6 py-11 text-[#667085] md:grid-cols-[1.2fr_0.8fr_0.8fr_1fr] md:px-10">
          <div>
            <div className="flex items-end text-[#1b1f28]">
              <span className="text-[24px] font-extrabold uppercase leading-[24px] tracking-[-1.2px]">
                SSASINSA
              </span>
            </div>
            <p className="mt-5 max-w-[255px] text-[11px] leading-6">
              AI 기반 가상 피팅이 더 쉬운 스타일 탐색과 정밀한 착장 비교를
              제공합니다.
            </p>
            <div className="mt-5 flex items-center gap-4">
              {["Icon-6", "Icon-5", "Icon-4"].map((name) => (
                <Image
                  key={name}
                  src={`/showcase-icons/${name}.svg`}
                  alt={name}
                  width={20}
                  height={20}
                  className="h-[18px] w-auto"
                />
              ))}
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
              <p>반품 및 환불</p>
              <p>FAQ</p>
            </div>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold tracking-[0.08em] text-[#7f8a9a]">
              뉴스레터
            </h3>
            <p className="mt-5 max-w-[260px] text-[11px] leading-6">
              첫 주문 15% 혜택과 최신 가상 피팅 업데이트 소식을 받아보세요.
            </p>
            <div className="mt-4 flex max-w-[300px] overflow-hidden border border-[#dde3ea] bg-white">
              <input
                className="min-w-0 flex-1 px-4 py-3 text-[11px] outline-none"
                placeholder="이메일 주소"
              />
              <button className="bg-black px-5 text-[10px] font-semibold tracking-[0.08em] text-white">
                가입
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-[#eceff3]">
          <div className="mx-auto flex max-w-[1710px] flex-col gap-3 px-6 py-5 text-[10px] tracking-[0.04em] text-[#b0b8c4] md:flex-row md:items-center md:justify-between md:px-10">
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
