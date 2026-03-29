"use client";

import Image from "next/image";
import Link from "next/link";
import { useAuth } from "@/components/auth/AuthProvider";

export default function TopNavBar() {
  const { user, isAuthenticated, isReady, logout } = useAuth();

  return (
    <nav className="w-full h-16 border-b border-secondary/40 flex items-center px-8 gap-4 bg-[var(--bg-secondary)] shrink-0">
      <Link href="/" className="relative h-10 w-28 shrink-0">
        <Image
          src="/images/logo.png"
          alt="E-VER"
          fill
          sizes="112px"
          className="object-contain"
          priority
        />
      </Link>

      <Link
        href="/"
        className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-base font-semibold text-ink-black/70 dark:text-[var(--text-secondary)] transition-colors hover:bg-primary/10 hover:text-ink-black dark:hover:text-[var(--text-primary)]"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="shrink-0">
          <path d="M10 12L6 8l4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        홈으로
      </Link>

      <div className="flex-1" />

      {isReady && isAuthenticated && (
        <>
          <span className="text-base text-ink-black/60 dark:text-[var(--text-secondary)]">{user?.name}</span>
          <button
            type="button"
            onClick={() => logout()}
            className="px-4 py-2 bg-red-500 text-white font-semibold text-base rounded transition-colors hover:bg-red-600"
          >
            로그아웃
          </button>
        </>
      )}
    </nav>
  );
}
