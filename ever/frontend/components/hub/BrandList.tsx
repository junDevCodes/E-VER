"use client";

import { useEffect, useState } from "react";

const API_BASE =
  process.env.NEXT_PUBLIC_EVER_API_BASE_URL?.replace(/\/+$/, "") ?? "";

interface Brand {
  id: string;
  name: string;
  logo_url: string | null;
  website_url: string | null;
  contact_email: string | null;
  is_active: boolean;
  created_at: string;
}

interface BrandListResponse {
  items: Brand[];
  total: number;
  page: number;
  per_page: number;
}

const DEMO_BRANDS: Brand[] = [
  { id: "demo-1", name: "싸신사", logo_url: null, website_url: "https://ssasinsa.co.kr", contact_email: "contact@ssasinsa.co.kr", is_active: true, created_at: "2025-01-15T00:00:00Z" },
  { id: "demo-2", name: "싸블리", logo_url: null, website_url: "https://ssably.com", contact_email: "hello@ssably.com", is_active: true, created_at: "2025-02-01T00:00:00Z" },
  { id: "demo-3", name: "싸이버", logo_url: null, website_url: "https://ssaiber.kr", contact_email: "info@ssaiber.kr", is_active: true, created_at: "2025-02-20T00:00:00Z" },
  { id: "demo-4", name: "싸파오", logo_url: null, website_url: "https://ssapao.com", contact_email: "support@ssapao.com", is_active: true, created_at: "2025-03-05T00:00:00Z" },
  { id: "demo-5", name: "싸튜브", logo_url: null, website_url: "https://ssatube.io", contact_email: "team@ssatube.io", is_active: true, created_at: "2025-03-18T00:00:00Z" },
  { id: "demo-6", name: "싸글", logo_url: null, website_url: "https://ssagle.com", contact_email: "dev@ssagle.com", is_active: true, created_at: "2025-04-01T00:00:00Z" },
];

/** 공개 업체 목록 — 비인증 접근 가능 */
export default function BrandList() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    (async () => {
      try {
        const res = await fetch(`${API_BASE}/brands`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
        const data: BrandListResponse = await res.json();
        setBrands([...DEMO_BRANDS, ...(data.items ?? [])]); // eslint-disable-line react-hooks/set-state-in-effect
        setError(null); // eslint-disable-line react-hooks/set-state-in-effect
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setBrands(DEMO_BRANDS); // eslint-disable-line react-hooks/set-state-in-effect
        setError(null); // eslint-disable-line react-hooks/set-state-in-effect
      } finally {
        setLoading(false); // eslint-disable-line react-hooks/set-state-in-effect
      }
    })();

    return () => controller.abort();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-secondary border-t-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-8 text-center text-base text-red-600">
        {error}
      </div>
    );
  }

  if (brands.length === 0) {
    return (
      <div className="rounded-2xl border border-secondary/70 bg-eggshell-white/80 px-6 py-12 text-center">
        <p className="text-base font-bold text-ink-black/60">
          아직 등록된 업체가 없습니다
        </p>
        <p className="mt-2 text-base text-ink-black/40">
          업체 등록은 TEAM 포털에서 진행할 수 있습니다.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {brands.map((brand) => (
        <article
          key={brand.id}
          className="flex items-start gap-4 rounded-2xl border border-secondary/70 bg-white/90 p-5 transition-shadow hover:shadow-lg"
        >
          {/* 로고 또는 이니셜 */}
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-secondary/50 text-lg font-bold text-ink-black">
            {brand.logo_url ? (
              <img
                src={brand.logo_url}
                alt={brand.name}
                className="h-full w-full rounded-xl object-cover"
              />
            ) : (
              brand.name.charAt(0).toUpperCase()
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-bold text-ink-black">
              {brand.name}
            </h3>

            {brand.website_url && (
              <a
                href={brand.website_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 block truncate text-base text-tertiary hover:underline"
              >
                {brand.website_url.replace(/^https?:\/\//, "")}
              </a>
            )}

            {brand.contact_email && (
              <p className="mt-1 truncate text-base text-ink-black/50">
                {brand.contact_email}
              </p>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
