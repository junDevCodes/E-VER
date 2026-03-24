"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { getRoleLabel } from "@/lib/auth/rbac";
import { getVisibleNavigationLinks } from "./constants";

export default function TopNavBar() {
  const pathname = usePathname();
  const { isAuthenticated, isReady, logout, user } = useAuth();
  const links = getVisibleNavigationLinks(user);

  return (
    <nav className="w-full h-16 border-b border-gray-200 flex items-center px-8 gap-6 bg-white shrink-0">
      <div className="text-2xl font-bold mr-auto">E-ver</div>
      {links.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          className={`px-4 py-2 border transition-colors ${
            pathname === item.href
              ? "border-lime-500 bg-lime-50 text-lime-900"
              : "border-gray-300 hover:border-gray-400"
          }`}
        >
          {item.label}
        </Link>
      ))}
      {!isReady ? (
        <span className="text-sm text-gray-500">세션 확인 중</span>
      ) : isAuthenticated && user ? (
        <>
          <div className="text-right">
            <p className="text-sm font-semibold text-gray-900">
              {user.nickname}
            </p>
            <p className="text-xs text-gray-500">{getRoleLabel(user.role)}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="px-4 py-2 border border-gray-300 hover:border-gray-400"
          >
            LOGOUT
          </button>
        </>
      ) : (
        <Link href="/login" className="px-4 py-2 border border-gray-300 hover:border-gray-400">
          LOGIN
        </Link>
      )}
    </nav>
  );
}
