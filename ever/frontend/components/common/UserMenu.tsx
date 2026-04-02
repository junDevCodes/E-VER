"use client";

import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/components/auth/AuthProvider";

export default function UserMenu() {
  const { user, isAuthenticated, isReady, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!isReady || !isAuthenticated) return null;

  const initial = user?.name?.charAt(0).toUpperCase() ?? "U";

  return (
    <div ref={menuRef} className="fixed right-5 top-5 z-50">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1e1e1e] text-[13px] font-bold text-[#F0EBD8] shadow-md transition-transform hover:scale-105"
      >
        {initial}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-48 overflow-hidden rounded-xl border border-[#e5e5e5] bg-white shadow-xl">
          <div className="border-b border-[#f0f0f0] px-4 py-3">
            <p className="truncate text-[13px] font-semibold text-[#1a1a1a]">
              {user?.name}
            </p>
            <p className="truncate text-[11px] text-[#999]">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              logout();
            }}
            className="w-full px-4 py-2.5 text-left text-[13px] text-[#e74c3c] transition-colors hover:bg-[#fdf2f2]"
          >
            로그아웃
          </button>
        </div>
      )}
    </div>
  );
}
