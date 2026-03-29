"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Layout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isSDK = pathname.startsWith("/docs/sdk");
  const isREST = pathname.startsWith("/docs/rest");

  return (
    <div className="h-full">
      {children}
      <nav role="navigation" aria-label="문서 하단 탐색 메뉴" className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50">
        <div className="flex items-start gap-0 bg-[var(--bg-secondary)] rounded-[10px] outline-1 outline-primary p-1.5 shadow-lg">
          <Link
            href="/docs/sdk"
            className={`px-5 py-3 rounded-[6px] font-semibold text-lg font-pretendard transition-colors duration-200 whitespace-nowrap ${
              isSDK
                ? "bg-primary text-white"
                : "bg-transparent text-primary hover:bg-primary/10"
            }`}
          >
            SDK API Docs
          </Link>
          <Link
            href="/docs/rest"
            className={`px-5 py-3 rounded-[6px] font-semibold text-lg font-pretendard transition-colors duration-200 whitespace-nowrap ${
              isREST
                ? "bg-primary text-white"
                : "bg-transparent text-primary hover:bg-primary/10"
            }`}
          >
            REST API Docs
          </Link>
        </div>
      </nav>
    </div>
  );
}
