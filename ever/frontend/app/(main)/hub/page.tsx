import type { Metadata } from "next";
import BrandList from "@/components/hub/BrandList";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "파트너 허브",
  description: "E-VER | 가상 피팅 SDK를 연동 중인 파트너 브랜드를 확인하세요.",
  path: "/hub",
  keywords: ["파트너", "브랜드", "허브"],
});

export default function HubPage() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-6 py-12">
        <div className="mb-8 space-y-2">
          <p className="text-base font-semibold tracking-[0.28em] text-tertiary">
            E-VER HUB
          </p>
          <h1 className="text-3xl font-black text-ink-black">
            등록 업체 목록
          </h1>
          <p className="text-base leading-7 text-ink-black/60">
            E-VER 가상 피팅 SDK를 연동 중인 파트너 브랜드를 확인하세요.
          </p>
        </div>

        <BrandList />
      </div>
    </div>
  );
}
