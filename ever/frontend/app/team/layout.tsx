"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import TopNavBar from "@/components/common/TopNavBar";
import { useAuth } from "@/components/auth/AuthProvider";
import { hasVendorAccess } from "@/lib/auth/rbac";

const TEAM_TABS = [
  { label: "API 키 관리", href: "/team", exact: true },
  { label: "사용량", href: "/team/usage", exact: false },
  { label: "의류 관리", href: "/team/garments", exact: false },
] as const;

const TEAM_HOME_PATH = "/team";
type ProtectedRouteState = "open" | "pending" | "redirect";

function isTabActive(pathname: string, href: string, exact: boolean): boolean {
  return exact ? pathname === href : pathname.startsWith(href);
}

function isProtectedTeamRoute(pathname: string): boolean {
  return (
    pathname !== TEAM_HOME_PATH && pathname.startsWith(`${TEAM_HOME_PATH}/`)
  );
}

function getProtectedRouteState({
  pathname,
  isReady,
  isAuthenticated,
  isVendor,
}: {
  pathname: string;
  isReady: boolean;
  isAuthenticated: boolean;
  isVendor: boolean;
}): ProtectedRouteState {
  if (!isProtectedTeamRoute(pathname)) {
    return "open";
  }

  if (!isReady) {
    return "pending";
  }

  return isAuthenticated && isVendor ? "open" : "redirect";
}

export default function TeamLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const { user, isAuthenticated, isReady } = useAuth();
  const isVendor = hasVendorAccess(user);
  const protectedRouteState = getProtectedRouteState({
    pathname,
    isReady,
    isAuthenticated,
    isVendor,
  });

  useEffect(() => {
    if (protectedRouteState === "redirect") {
      router.replace(TEAM_HOME_PATH);
    }
  }, [protectedRouteState, router]);

  const isTeamRoot = pathname === "/team";
  const needsRedirect = isReady && !isAuthenticated && !isTeamRoot;

  useEffect(() => {
    if (needsRedirect) {
      router.replace("/team");
    }
  }, [needsRedirect, router]);

  if (!isReady) {
    return (
      <div className="flex flex-col min-h-screen w-full bg-[#F0EBD8] dark:bg-[#DCD5C3]">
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
    <div className="flex flex-col min-h-screen w-full bg-eggshell-white dark:bg-[#DCD5C3]">
      <TopNavBar />
      <main className="flex-1 relative">
        {protectedRouteState !== "open" ? (
          <div className="flex items-center justify-center py-32">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-secondary border-t-primary" />
          </div>
        ) : (
          children
        )}
      </main>
      {isVendor && (
        <nav className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50">
          <div className="flex items-start gap-0 bg-white dark:bg-[#C9C2B1] rounded-[10px] outline-1 outline-primary p-1.5 shadow-lg">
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
