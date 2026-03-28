import Image from "next/image";
import Link from "next/link";

import {
  BrowserHint,
  DemoWindow,
  Footer,
  ProductArtwork,
  ProductGrid,
  SectionHeading,
  StoreHeader,
} from "@/components/showcase/ShowcasePrimitives";
import {
  colorOptions,
  recommendedProducts,
  showcaseProducts,
  sizeOptions,
  type ShowcaseProduct,
} from "@/components/showcase/data";

export function HomePageDemo() {
  return (
    <div className="min-h-screen bg-white text-[#111]">
      <header className="bg-[#1d1d1d] text-white">
        <div className="mx-auto flex h-[68px] max-w-[1710px] items-center justify-between px-6 md:h-[76px] md:px-10">
          <div className="flex items-end text-white">
            <span className="text-[24px] font-extrabold uppercase leading-[24px] tracking-[-1.2px]">
              MUSINSSA
            </span>
            <span className="ml-1 translate-y-[3px] text-[6px] font-semibold uppercase leading-[24px] text-white/78">
              FY
            </span>
          </div>
          <div className="flex items-center gap-4">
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
        <section className="bg-[#EEEEEE]">
          <div className="mx-auto max-w-[1710px] px-4 py-8 sm:px-6 sm:py-10 md:px-10 md:py-14">
            <div className="grid min-h-[460px] items-center gap-8 sm:gap-10 md:grid-cols-[1.02fr_1fr] md:gap-10 lg:gap-14">
              <div className="flex items-center justify-center">
                <div className="relative h-[260px] w-full max-w-[280px] sm:h-[320px] sm:max-w-[420px] md:h-[430px] md:max-w-[560px] lg:h-[460px] lg:max-w-[620px]">
                  <Image
                    src="/showcase-images/hero-model.png"
                    alt="hero model"
                    fill
                    priority
                    className="object-contain object-[82%_center] scale-[1.01] drop-shadow-[0_22px_36px_rgba(91,63,38,0.12)] sm:object-[84%_center] sm:scale-[1.03] sm:drop-shadow-[0_28px_45px_rgba(91,63,38,0.14)] md:object-[88%_center] md:scale-[1.08] lg:object-[98%_center] lg:scale-[1.12]"
                  />
                </div>
              </div>

              <div className="mx-auto flex w-full max-w-[280px] flex-col items-center justify-center gap-5 text-center sm:max-w-[360px] md:max-w-[460px] lg:-translate-x-28 lg:pr-12">
                <h1 className="text-[40px] font-black leading-[0.94] tracking-[-0.08em] text-[#4b3626] sm:text-[54px] md:text-[76px] xl:text-[100px]">
                  ENJOY
                  <br />
                  VIRTUAL
                  <br />
                  EVERY
                  <br />
                  REALITY
                </h1>
                <p className="text-[12px] tracking-[0.22em] text-[#6d5643] sm:text-[16px] sm:tracking-[0.24em]">
                  MODERN COLLECTION
                </p>
                <Link
                  href="/showcase/lab"
                  className="inline-flex min-w-[196px] items-center justify-center bg-[#f8f1ea] px-7 py-4 text-[12px] font-semibold tracking-[0.18em] text-[#5f4a39] shadow-[0_0_0_1px_rgba(91,63,38,0.08)] sm:min-w-[184px] sm:px-9 sm:py-[18px]"
                >
                  컬렉션 둘러보기
                </Link>
              </div>
            </div>

            <div className="flex items-center justify-center gap-1.5 pb-1 pt-4 sm:pt-5">
              <Image
                src="/showcase-icons/Ellipse-1.svg"
                alt="active slide"
                width={10}
                height={10}
                className="translate-y-5 sm:translate-y-8"
              />
              <Image
                src="/showcase-icons/Ellipse-2.svg"
                alt="inactive slide"
                width={10}
                height={10}
                className="translate-y-5 sm:translate-y-8"
              />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1710px] px-6 pb-[150px] pt-6 md:px-10 md:pb-[180px] md:pt-5">
          <div className="border-b border-[#efefef] pb-4">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="text-[18px] font-semibold tracking-[-0.05em] text-[#202020] md:text-[20px]">
                  의류
                </h2>
                <p className="mt-2 text-[10px] tracking-[0.06em] text-[#a4a4a4]">
                  상의 컬렉션
                </p>
              </div>
              <button className="text-[10px] font-medium tracking-[0.04em] text-[#7b7b7b]">
                전체보기
              </button>
            </div>
          </div>

          <div className="grid gap-x-4 gap-y-10 pt-9 md:grid-cols-6">
            {showcaseProducts.map((product) => (
              <Link key={product.slug} href={`/showcase/${product.slug}`} className="block">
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
                      {product.reviewText ?? "12가지색상"}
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
                MUSINSSA
              </span>
              <span className="ml-1 translate-y-[3px] text-[6px] font-semibold uppercase leading-[24px] text-[#1b1f28]/78">
                FY
              </span>
            </div>
            <p className="mt-5 max-w-[255px] text-[11px] leading-6">
              AI 기반 피팅과 엄선된 하이라이트 컬렉션을 통해 디지털 쇼핑 경험을
              재정의합니다.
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
              <p>모든 제품</p>
              <p>신상품</p>
              <p>베스트셀러</p>
              <p>가상 피팅룸</p>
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
              첫 주문 시 15% 할인 혜택과 신상품, 최신 두 가지 피팅 트렌드를
              받아보세요.
            </p>
            <div className="mt-4 flex max-w-[300px] overflow-hidden border border-[#dde3ea] bg-white">
              <input
                className="min-w-0 flex-1 px-4 py-3 text-[11px] outline-none"
                placeholder="이메일 주소"
              />
              <button className="bg-black px-5 text-[10px] font-semibold tracking-[0.08em] text-white">
                가입
                <br />
                하기
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-[#eceff3]">
          <div className="mx-auto flex max-w-[1710px] flex-col gap-3 px-6 py-5 text-[10px] tracking-[0.04em] text-[#b0b8c4] md:flex-row md:items-center md:justify-between md:px-10">
            <p>© 2024 MUSIN SSA. ALL RIGHTS RESERVED.</p>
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

export function LabIntroDemo() {
  return (
    <DemoWindow>
      <div className="px-6 pt-6 md:px-12 md:pt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[20px] font-medium tracking-[-0.04em] text-[#555]">
            E-VER DEMO main homepage
          </h2>
          <BrowserHint
            prevHref="/showcase"
            nextHref="/showcase/oversized-logo-hoodie"
          />
        </div>
      </div>
      <StoreHeader />
      <main className="bg-white">
        <section className="grid gap-6 bg-[#fafafa] px-6 py-8 md:grid-cols-[1.05fr_0.95fr] md:px-10">
          <div className="relative flex min-h-[320px] items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.16),transparent_32%),linear-gradient(135deg,#151616_0%,#2e302e_100%)]">
            <div className="absolute inset-y-[32px] left-[25%] w-[1px] bg-white/10" />
            <div className="relative h-[270px] w-[160px]">
              <div className="absolute left-1/2 top-0 h-[34px] w-[34px] -translate-x-1/2 rounded-full bg-[#d4b7a7]" />
              <div className="absolute left-[38px] top-[28px] h-[120px] w-[86px] rounded-t-[22px] rounded-b-[22px] bg-[#17423f]" />
              <div className="absolute left-[18px] top-[58px] h-[92px] w-[28px] rotate-[8deg] rounded-[18px] bg-[#1c4945]" />
              <div className="absolute right-[18px] top-[58px] h-[92px] w-[28px] -rotate-[8deg] rounded-[18px] bg-[#1c4945]" />
              <div className="absolute left-[54px] top-[146px] h-[116px] w-[24px] rounded-b-[20px] bg-[#182221]" />
              <div className="absolute right-[54px] top-[146px] h-[116px] w-[24px] rounded-b-[20px] bg-[#182221]" />
            </div>
          </div>
          <div className="flex flex-col justify-center">
            <p className="mb-2 text-[10px] tracking-[0.28em] text-[#8a8a8a]">
              E - VER
            </p>
            <h3 className="text-[58px] font-black leading-[0.9] tracking-[-0.08em] text-[#111]">
              AI
              <br />
              VIRTUAL
              <br />
              FITTING
              <br />
              LAB
            </h3>
            <p className="mt-5 max-w-[320px] text-[12px] leading-5 text-[#818181]">
              사용자가 직접 모델을 선택하고, 원하는 제품을 가상으로 피팅해보는
              쇼핑몰 연동형 데모 흐름입니다.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/showcase/oversized-logo-hoodie"
                className="border border-[#e0e0e0] px-4 py-2 text-[11px] font-semibold tracking-[0.06em] text-[#666]"
              >
                시작하기
              </Link>
              <Link
                href="/showcase/oversized-logo-hoodie/fit"
                className="bg-black px-4 py-2 text-[11px] font-semibold tracking-[0.06em] text-white"
              >
                FITTING LAB VIEW
              </Link>
            </div>
          </div>
        </section>
        <section className="px-6 py-8 md:px-10">
          <SectionHeading title="의류" subtitle="신규 컬렉션" actionLabel="전체보기" />
          <div className="mt-5">
            <ProductGrid products={showcaseProducts} />
          </div>
        </section>
      </main>
      <Footer />
    </DemoWindow>
  );
}

export function DetailPageDemo({ product }: { product: ShowcaseProduct }) {
  return (
    <DemoWindow>
      <div className="px-6 pt-6 md:px-12 md:pt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[20px] font-medium tracking-[-0.04em] text-[#555]">
            E-VER DEMO detail page
          </h2>
          <BrowserHint
            prevHref="/showcase/lab"
            nextHref={`/showcase/${product.slug}/fit`}
          />
        </div>
      </div>
      <StoreHeader />
      <main className="bg-white px-6 py-6 md:px-10 md:py-8">
        <div className="grid gap-8 md:grid-cols-[1.15fr_0.85fr]">
          <div>
            <div className="grid gap-4 md:grid-cols-[1fr_88px]">
              <ProductArtwork
                type={product.imageType}
                color={product.color}
                className="order-2 h-[520px] border border-[#efefef] bg-[#fafafa] md:order-1"
              />
              <div className="order-1 grid grid-cols-4 gap-3 md:order-2 md:grid-cols-1">
                {[product.color, "#23242a", "#445149", "#bbc3b4"].map(
                  (color, index) => (
                    <ProductArtwork
                      key={`${color}-${index}`}
                      type={index < 2 ? "hoodie" : index === 2 ? "tee" : "sweatshirt"}
                      color={color}
                      className="h-[88px] border border-[#efefef] bg-[#fafafa]"
                    />
                  )
                )}
              </div>
            </div>
            <div className="mt-8">
              <SectionHeading title="함께 코디한" subtitle="추천 상품" />
              <div className="mt-5">
                <ProductGrid products={recommendedProducts} compact />
              </div>
            </div>
          </div>
          <div className="space-y-6">
            <div>
              <p className="text-[10px] tracking-[0.14em] text-[#a0a0a0]">
                {product.brand}
              </p>
              <h3 className="mt-2 text-[34px] font-semibold tracking-[-0.06em] text-[#181818]">
                오버사이즈 로고 후디
              </h3>
              <p className="mt-3 text-[18px] font-bold text-[#161616]">
                {product.price}
              </p>
              <p className="mt-5 text-[12px] leading-6 text-[#777]">
                절제된 실루엣과 유연한 텍스처를 갖춘 후디로, 데일리 웨어와 가상
                피팅 데모에 모두 어울리도록 구성했습니다.
              </p>
            </div>
            <div className="space-y-4 border-t border-[#efefef] pt-5">
              <div>
                <p className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-[#777]">
                  COLOR
                </p>
                <div className="flex gap-2">
                  {colorOptions.map((option) => (
                    <button
                      key={option.name}
                      className="h-7 w-7 rounded-full border border-[#ddd]"
                      style={{ backgroundColor: option.value }}
                      aria-label={option.name}
                    />
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-[#777]">
                  SIZE
                </p>
                <div className="flex gap-2">
                  {sizeOptions.map((size) => (
                    <button
                      key={size}
                      className={`min-w-10 border px-3 py-2 text-[12px] ${
                        size === "M"
                          ? "border-black bg-black text-white"
                          : "border-[#dfdfdf] text-[#666]"
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="space-y-3 border-t border-[#efefef] pt-5">
              <Link
                href={`/showcase/${product.slug}/fit`}
                className="flex justify-center bg-black px-4 py-4 text-[12px] font-semibold tracking-[0.06em] text-white"
              >
                가상피팅 시작하기
              </Link>
              <button className="flex w-full justify-center border border-[#d9d9d9] px-4 py-4 text-[12px] font-semibold tracking-[0.06em] text-[#555]">
                장바구니 담기
              </button>
            </div>
            <div className="rounded-[6px] bg-[#f6f9fd] px-5 py-4 text-[11px] leading-5 text-[#6b7480]">
              AI 피팅 추천: 현재 선택한 사이즈는 상체 여유가 좋고, 후드 실루엣이
              가장 자연스럽게 표현됩니다.
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </DemoWindow>
  );
}

export function FitPageDemo({
  product,
  compactSidebar = false,
}: {
  product: ShowcaseProduct;
  compactSidebar?: boolean;
}) {
  return (
    <DemoWindow>
      <div className="px-6 pt-6 md:px-12 md:pt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[20px] font-medium tracking-[-0.04em] text-[#555]">
            {compactSidebar
              ? "ai virtual page side hide mode"
              : "E - VER DEMO ai virtual page"}
          </h2>
          <BrowserHint
            prevHref={`/showcase/${product.slug}`}
            nextHref={
              compactSidebar
                ? "/showcase"
                : `/showcase/${product.slug}/fit/side-hide`
            }
          />
        </div>
      </div>
      <StoreHeader />
      <main
        className={`grid gap-0 bg-white ${
          compactSidebar
            ? "md:grid-cols-[0.95fr_1.2fr]"
            : "md:grid-cols-[0.95fr_1.2fr_0.7fr]"
        }`}
      >
        <section className="border-r border-[#ededed] px-6 py-5 md:px-8">
          <div className="grid gap-6 md:grid-cols-[132px_1fr]">
            <div className="space-y-4">
              <ProductArtwork
                type={product.imageType}
                color={product.color}
                className="h-[132px] border border-[#ececec] bg-[#fafafa]"
              />
              <div className="space-y-2 text-[10px] text-[#8d8d8d]">
                <p className="font-semibold tracking-[0.1em]">{product.brand}</p>
                <p className="text-[18px] font-semibold leading-5 tracking-[-0.05em] text-[#1f1f1f]">
                  OVERSIZED
                  <br />
                  LOGO
                  <br />
                  HOODIE
                </p>
              </div>
              <div className="flex gap-2">
                {colorOptions.slice(0, 4).map((option) => (
                  <span
                    key={option.name}
                    className="h-4 w-4 rounded-full border border-[#ddd]"
                    style={{ backgroundColor: option.value }}
                  />
                ))}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {sizeOptions.map((size) => (
                  <div
                    key={size}
                    className={`border py-2 text-center text-[10px] ${
                      size === "M"
                        ? "border-black bg-black text-white"
                        : "border-[#e4e4e4] text-[#666]"
                    }`}
                  >
                    {size}
                  </div>
                ))}
              </div>
              <Link
                href={
                  compactSidebar
                    ? `/showcase/${product.slug}/fit`
                    : `/showcase/${product.slug}/fit/side-hide`
                }
                className="block border border-[#e0e0e0] px-3 py-3 text-center text-[10px] font-semibold tracking-[0.08em] text-[#555]"
              >
                {compactSidebar ? "사이드 패널 보이기" : "사이드 패널 숨기기"}
              </Link>
            </div>
            <div className="grid gap-3">
              {[recommendedProducts[0], recommendedProducts[1], product].map((item) => (
                <div key={item.slug}>
                  <ProductArtwork
                    type={item.imageType}
                    color={item.color}
                    className="h-[98px] border border-[#ececec] bg-[#fafafa]"
                  />
                  <p className="mt-2 text-[9px] font-medium tracking-[0.06em] text-[#888]">
                    {item.name}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="relative min-h-[640px] bg-[linear-gradient(180deg,#cfd1d4_0%,#f4f4f4_100%)]">
          <div className="absolute inset-5 border border-white/40" />
          <div className="absolute left-6 top-1/2 flex -translate-y-1/2 flex-col gap-2">
            {[1, 2, 3, 4].map((tool) => (
              <button
                key={tool}
                className="h-8 w-8 border border-white/60 bg-white/70 text-[11px] text-[#666] backdrop-blur"
              >
                {tool}
              </button>
            ))}
          </div>
          <div className="absolute left-1/2 top-1/2 h-[520px] w-[220px] -translate-x-1/2 -translate-y-1/2">
            <div className="absolute left-1/2 top-0 h-[62px] w-[62px] -translate-x-1/2 rounded-full border border-white/60 bg-[radial-gradient(circle_at_35%_35%,#ffffff_0%,#dfe2e6_55%,#c6c8cc_100%)]" />
            <div className="absolute left-[68px] top-[56px] h-[180px] w-[84px] rounded-t-[38px] rounded-b-[44px] border border-white/40 bg-[linear-gradient(180deg,rgba(246,248,250,0.95),rgba(184,188,193,0.9))]" />
            <div className="absolute left-[18px] top-[84px] h-[152px] w-[42px] rotate-[8deg] rounded-[28px] border border-white/30 bg-[linear-gradient(180deg,rgba(240,243,246,0.95),rgba(181,185,190,0.92))]" />
            <div className="absolute right-[18px] top-[84px] h-[152px] w-[42px] -rotate-[8deg] rounded-[28px] border border-white/30 bg-[linear-gradient(180deg,rgba(240,243,246,0.95),rgba(181,185,190,0.92))]" />
            <div className="absolute left-[74px] top-[230px] h-[190px] w-[30px] rounded-b-[28px] border border-white/30 bg-[linear-gradient(180deg,rgba(240,243,246,0.95),rgba(170,174,180,0.92))]" />
            <div className="absolute right-[74px] top-[230px] h-[190px] w-[30px] rounded-b-[28px] border border-white/30 bg-[linear-gradient(180deg,rgba(240,243,246,0.95),rgba(170,174,180,0.92))]" />
            <div className="absolute left-[68px] top-[128px] w-[84px] border-t border-dashed border-[#8f8f8f]/60" />
            <div className="absolute left-[74px] top-[214px] w-[72px] border-t border-dashed border-[#8f8f8f]/60" />
            <div className="absolute left-[66px] top-[310px] w-[88px] border-t border-dashed border-[#8f8f8f]/60" />
          </div>
        </section>
        {!compactSidebar ? (
          <aside className="border-l border-[#ededed] px-6 py-6">
            <div className="space-y-6">
              <div>
                <p className="text-[10px] font-semibold tracking-[0.12em] text-[#a0a0a0]">
                  FIT PROFILE
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {[
                    ["Height", "173 cm"],
                    ["Weight", "62 kg"],
                    ["Gender", "Female"],
                    ["Body", "Slim"],
                  ].map(([label, value]) => (
                    <div key={label} className="border border-[#ececec] px-3 py-3">
                      <p className="text-[9px] tracking-[0.08em] text-[#9a9a9a]">
                        {label}
                      </p>
                      <p className="mt-1 text-[12px] font-semibold text-[#222]">
                        {value}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-[10px] font-semibold tracking-[0.12em] text-[#a0a0a0]">
                  AI FEEDBACK
                </p>
                <div className="mt-3 space-y-3 text-[11px] leading-5 text-[#777]">
                  <p>
                    어깨 라인은 자연스럽고, 후드 볼륨이 측면 실루엣에서도 균형
                    있게 유지됩니다.
                  </p>
                  <p>
                    소매 길이는 손목을 살짝 덮는 수준이며, 밑단은 힙 상단까지
                    안정적으로 떨어집니다.
                  </p>
                </div>
              </div>
              <div>
                <p className="text-[10px] font-semibold tracking-[0.12em] text-[#a0a0a0]">
                  STYLING NOTE
                </p>
                <div className="mt-3 border border-[#ececec] px-4 py-4 text-[11px] leading-5 text-[#666]">
                  하의는 스트레이트 핏 데님, 슈즈는 밝은 톤 스니커즈를 매칭하면
                  피그마 흐름과 유사한 무드를 재현할 수 있습니다.
                </div>
              </div>
            </div>
          </aside>
        ) : null}
      </main>
    </DemoWindow>
  );
}
