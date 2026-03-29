"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import TopNavBar from "@/components/common/TopNavBar";
import { useAuth } from "@/components/auth/AuthProvider";
import { hasVendorAccess } from "@/lib/auth/rbac";

const TEAM_TABS = [
  { label: "API 키 관리", href: "/team", exact: true },
  { label: "사용량", href: "/team/usage", exact: false },
  { label: "의류 관리", href: "/team/garments", exact: false },
] as const;

function isTabActive(
  pathname: string,
  href: string,
  exact: boolean,
): boolean {
  return exact ? pathname === href : pathname.startsWith(href);
}

export default function TeamLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, isReady } = useAuth();
  const isVendor = hasVendorAccess(user);

  const isTeamRoot = pathname === "/team";
  const needsRedirect = isReady && !isAuthenticated && !isTeamRoot;

  useEffect(() => {
    if (needsRedirect) {
      router.replace("/team");
    }
  }, [needsRedirect, router]);

  if (!isReady) {
    return (
      <div className="flex flex-col min-h-screen w-full bg-[var(--bg-primary)]">
        <TopNavBar />
        <main className="flex-1 relative flex items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-secondary border-t-primary" />
        </main>
      </div>
    );
  }

  if (needsRedirect) {
    return null;
  }

  return (
    <div className="flex flex-col min-h-screen w-full bg-[var(--bg-primary)]">
      <TopNavBar />
      <main className="flex-1 relative">{children}</main>
      {isVendor && (
        <nav role="navigation" aria-label="팀 하단 탐색 메뉴" className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50">
          <div className="flex items-start gap-0 bg-[var(--bg-secondary)] rounded-[10px] outline-1 outline-primary p-1.5 shadow-lg">
            {TEAM_TABS.map((tab) => (
              <Link
                key={tab.href}
                href={tab.href}
                className={`px-5 py-3 rounded-[6px] font-semibold text-lg font-pretendard transition-colors duration-200 whitespace-nowrap ${
                  isTabActive(pathname, tab.href, tab.exact)
                    ? "bg-primary text-white"
                    : "bg-transparent text-primary hover:bg-primary/10"
                }`}
              >
                {tab.label}
              </Link>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
