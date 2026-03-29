import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  Search,
  Share2,
  ShoppingBag,
} from "lucide-react";

import {
  hasShowcaseProduct,
  type ShowcaseProduct,
} from "@/components/showcase/data";

export function ShowcaseStage({
  title,
  pathLabel,
  children,
}: {
  title: string;
  pathLabel: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#c8c8c8] px-4 py-8 text-[#111]">
      <div className="mx-auto max-w-[1320px]">
        <div className="mb-6">
          <p className="text-xs font-medium tracking-[0.18em] text-[#4e4e4e]">
            {pathLabel}
          </p>
          <h1 className="mt-2 text-[20px] font-medium tracking-[-0.03em] text-[#4d4d4d] md:text-[28px]">
            {title}
          </h1>
        </div>
        {children}
      </div>
    </div>
  );
}

export function DemoWindow({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[22px] border border-[#d8d8d8] bg-white shadow-[0_24px_80px_rgba(0,0,0,0.18)]">
      {children}
    </div>
  );
}

export function DemoTopBar({ highlighted = false }: { highlighted?: boolean }) {
  return (
    <div className="flex items-center justify-between border-b border-[#dfe7ff] bg-white px-5 py-4">
      <h2
        className={`text-[18px] font-semibold tracking-[-0.04em] ${
          highlighted ? "text-[#5d96ff]" : "text-[#555]"
        }`}
      >
        E-VER DEMO main homepage
      </h2>
      <div className="rounded-[10px] bg-[#60bb66] px-3 py-1.5 text-[20px] font-semibold text-white">
        {"</>"}
      </div>
    </div>
  );
}

export function StoreHeader() {
  return (
    <header className="flex items-center justify-between bg-[#131313] px-6 py-3 text-white">
      <div className="text-[12px] font-bold tracking-[0.04em]">MUSINSSA..</div>
      <div className="flex items-center gap-2.5 text-white/90">
        <Search size={12} strokeWidth={1.8} />
        <Heart size={12} strokeWidth={1.8} />
        <ShoppingBag size={12} strokeWidth={1.8} />
        <Share2 size={12} strokeWidth={1.8} />
      </div>
    </header>
  );
}

export function SectionHeading({
  title,
  subtitle,
  actionLabel,
}: {
  title: string;
  subtitle: string;
  actionLabel?: string;
}) {
  return (
    <div className="flex items-end justify-between gap-4 border-b border-[#ededed] pb-2">
      <div>
        <h3 className="text-[28px] font-semibold tracking-[-0.05em] text-[#212121]">
          {title}
        </h3>
        <p className="mt-1 text-[11px] tracking-[0.08em] text-[#8e8e8e]">
          {subtitle}
        </p>
      </div>
      {actionLabel ? (
        <span className="text-[10px] font-medium tracking-[0.08em] text-[#8c8c8c]">
          {actionLabel}
        </span>
      ) : null}
    </div>
  );
}

export function ProductGrid({
  products,
  compact = false,
}: {
  products: ShowcaseProduct[];
  compact?: boolean;
}) {
  return (
    <div
      className={`grid gap-4 ${
        compact ? "grid-cols-2 md:grid-cols-4" : "grid-cols-2 md:grid-cols-6"
      }`}
    >
      {products.map((product) => (
        <ProductCard key={product.slug} product={product} />
      ))}
    </div>
  );
}

export function ProductCard({ product }: { product: ShowcaseProduct }) {
  const href = hasShowcaseProduct(product.slug) ? `/showcase/${product.slug}` : null;
  const content = (
    <div className="border border-[#efefef] bg-white p-3 transition hover:-translate-y-0.5 hover:shadow-[0_12px_30px_rgba(0,0,0,0.08)]">
      <ProductArtwork
        type={product.imageType}
        color={product.color}
        className="h-[148px] bg-[#f5f6f8]"
      />
      <div className="mt-3 space-y-1">
        <p className="text-[9px] font-semibold tracking-[0.08em] text-[#a0a0a0]">
          {product.brand}
        </p>
        <p className="text-[12px] font-medium tracking-[-0.03em] text-[#1e1e1e]">
          {product.name}
        </p>
        <p className="text-[12px] font-semibold text-[#191919]">{product.price}</p>
      </div>
    </div>
  );

  if (!href) {
    return <div className="group block opacity-85">{content}</div>;
  }

  return (
    <Link href={href} className="group block">
      {content}
    </Link>
  );
}

export function ProductArtwork({
  type,
  color,
  className = "",
}: {
  type: ShowcaseProduct["imageType"];
  color: string;
  className?: string;
}) {
  const garmentStyle = { "--garment-color": color } as CSSProperties;

  return (
    <div className={`relative overflow-hidden ${className}`} style={garmentStyle}>
      {type === "sweatshirt" && <Sweatshirt />}
      {type === "hoodie" && <Hoodie />}
      {type === "pants" && <Pants />}
      {type === "sneakers" && <Sneakers />}
      {type === "tee" && <Tee />}
      {type === "cap" && <Cap />}
    </div>
  );
}

function Sweatshirt() {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <div className="relative h-[110px] w-[92px]">
        <div className="absolute left-1/2 top-0 h-[18px] w-[26px] -translate-x-1/2 rounded-b-[12px] bg-[var(--garment-color)]" />
        <div className="absolute left-[8px] top-[18px] h-[72px] w-[76px] rounded-t-[14px] rounded-b-[18px] bg-[var(--garment-color)] shadow-[inset_0_-10px_18px_rgba(255,255,255,0.12)]" />
        <div className="absolute left-0 top-[16px] h-[24px] w-[26px] rotate-[24deg] rounded-[14px] bg-[var(--garment-color)]" />
        <div className="absolute right-0 top-[16px] h-[24px] w-[26px] -rotate-[24deg] rounded-[14px] bg-[var(--garment-color)]" />
      </div>
    </div>
  );
}

function Hoodie() {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <div className="relative h-[126px] w-[104px]">
        <div className="absolute left-1/2 top-0 h-[34px] w-[44px] -translate-x-1/2 rounded-t-[20px] rounded-b-[12px] border-[8px] border-transparent border-t-[var(--garment-color)] bg-[#f5f6f8]" />
        <div className="absolute left-[14px] top-[24px] h-[84px] w-[76px] rounded-t-[14px] rounded-b-[20px] bg-[var(--garment-color)] shadow-[inset_0_-12px_18px_rgba(255,255,255,0.08)]" />
        <div className="absolute left-[6px] top-[22px] h-[32px] w-[28px] rotate-[26deg] rounded-[16px] bg-[var(--garment-color)]" />
        <div className="absolute right-[6px] top-[22px] h-[32px] w-[28px] -rotate-[26deg] rounded-[16px] bg-[var(--garment-color)]" />
        <div className="absolute left-[37px] top-[38px] h-[28px] w-[2px] bg-[#d8d1c2]" />
        <div className="absolute right-[37px] top-[38px] h-[28px] w-[2px] bg-[#d8d1c2]" />
      </div>
    </div>
  );
}

function Pants() {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <div className="relative h-[124px] w-[86px]">
        <div className="absolute left-[17px] top-0 h-[26px] w-[52px] rounded-b-[12px] bg-[var(--garment-color)]" />
        <div className="absolute left-[18px] top-[20px] h-[100px] w-[24px] rounded-b-[14px] bg-[var(--garment-color)]" />
        <div className="absolute right-[18px] top-[20px] h-[100px] w-[24px] rounded-b-[14px] bg-[var(--garment-color)]" />
      </div>
    </div>
  );
}

function Sneakers() {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <div className="relative h-[88px] w-[118px]">
        <div className="absolute left-[12px] top-[36px] h-[28px] w-[82px] skew-x-[-18deg] rounded-[18px] bg-[var(--garment-color)] shadow-[inset_0_-6px_12px_rgba(0,0,0,0.08)]" />
        <div className="absolute left-[56px] top-[24px] h-[22px] w-[34px] rounded-t-[10px] bg-[var(--garment-color)]" />
        <div className="absolute left-[8px] top-[58px] h-[8px] w-[94px] rounded-full bg-white" />
      </div>
    </div>
  );
}

function Tee() {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <div className="relative h-[114px] w-[90px]">
        <div className="absolute left-[12px] top-[18px] h-[72px] w-[66px] rounded-t-[14px] rounded-b-[18px] bg-[var(--garment-color)]" />
        <div className="absolute left-0 top-[18px] h-[20px] w-[24px] rotate-[22deg] rounded-[14px] bg-[var(--garment-color)]" />
        <div className="absolute right-0 top-[18px] h-[20px] w-[24px] -rotate-[22deg] rounded-[14px] bg-[var(--garment-color)]" />
        <div className="absolute left-1/2 top-[10px] h-[16px] w-[24px] -translate-x-1/2 rounded-b-[12px] bg-[#f5f6f8]" />
      </div>
    </div>
  );
}

function Cap() {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <div className="relative h-[80px] w-[96px]">
        <div className="absolute left-[18px] top-[18px] h-[34px] w-[48px] rounded-t-[30px] bg-[var(--garment-color)]" />
        <div className="absolute left-[34px] top-[36px] h-[16px] w-[46px] rounded-r-[16px] rounded-bl-[18px] bg-[var(--garment-color)]" />
      </div>
    </div>
  );
}

export function Footer() {
  const linkGroups = [
    ["소개", "브랜드 철학", "스토리", "지속가능성", "구독 상품"],
    ["고객 서비스", "문의하기", "배송 안내", "교환 및 환불", "FAQ"],
    ["뉴스레터", "할인 소식과 신상품 안내", "매주 새로운 에디토리얼 업데이트"],
  ];

  return (
    <footer className="border-t border-[#ececec] bg-white px-6 py-10 text-[#6d6d6d]">
      <div className="grid gap-8 md:grid-cols-[1.2fr_1fr_1fr_1.2fr]">
        <div>
          <div className="text-[22px] font-extrabold tracking-[-0.06em] text-[#171717]">
            MUSINSSA
          </div>
          <p className="mt-3 max-w-[220px] text-[11px] leading-5">
            AI 기반 가상 피팅 데모 페이지로 브랜드 경험과 개인화된 쇼핑 흐름을 재현했습니다.
          </p>
          <div className="mt-4 flex gap-3 text-[12px] text-[#8a8a8a]">
            <span>&lt;</span>
            <span>&gt;</span>
            <span>@</span>
          </div>
        </div>
        {linkGroups.slice(0, 2).map((group) => (
          <div key={group[0]}>
            <h4 className="mb-3 text-[11px] font-semibold tracking-[0.08em] text-[#8b8b8b]">
              {group[0]}
            </h4>
            <div className="space-y-2">
              {group.slice(1).map((item) => (
                <p key={item} className="text-[11px]">
                  {item}
                </p>
              ))}
            </div>
          </div>
        ))}
        <div>
          <h4 className="mb-3 text-[11px] font-semibold tracking-[0.08em] text-[#8b8b8b]">
            {linkGroups[2][0]}
          </h4>
          <div className="space-y-2 text-[11px]">
            <p>{linkGroups[2][1]}</p>
            <p>{linkGroups[2][2]}</p>
          </div>
          <div className="mt-4 flex max-w-[260px] border border-[#e3e3e3]">
            <input
              className="min-w-0 flex-1 px-3 py-3 text-[11px] outline-none"
              placeholder="이메일 주소"
            />
            <button className="bg-black px-5 text-[11px] font-medium text-white">
              확인
            </button>
          </div>
        </div>
      </div>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#f0f0f0] pt-5 text-[10px] tracking-[0.06em] text-[#9a9a9a]">
        <p>© 2024 MUSIN SSA. ALL RIGHTS RESERVED.</p>
        <div className="flex gap-4">
          <span>개인정보처리방침</span>
          <span>이용약관</span>
        </div>
      </div>
    </footer>
  );
}

export function BrowserHint({
  prevHref,
  nextHref,
}: {
  prevHref?: string;
  nextHref?: string;
}) {
  return (
    <div className="flex items-center justify-end gap-2 text-[#8d8d8d]">
      {prevHref ? (
        <Link href={prevHref} className="rounded-full border border-[#ddd] p-2">
          <ChevronLeft size={14} />
        </Link>
      ) : null}
      {nextHref ? (
        <Link href={nextHref} className="rounded-full border border-[#ddd] p-2">
          <ChevronRight size={14} />
        </Link>
      ) : null}
    </div>
  );
}
