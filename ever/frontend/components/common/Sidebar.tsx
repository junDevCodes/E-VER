"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { getVisibleNavigationLinks } from "./constants";

export default function Sidebar() {
  const pathname = usePathname();
  const { isReady, logout, user } = useAuth();
  const links = getVisibleNavigationLinks(user);

  return (
    <aside className="h-full bg-[url('/images/nav-bg.svg')] bg-cover bg-center shrink-0 py-[12px] w-[248px] z-50 content-center">
      <div className="flex flex-col gap-[100px] h-full max-h-160">
        {/* 2. 사이드바 위에 위치한 로고의 배경 및 3. 로고 글자 */}
        <div className="h-20 w-full flex items-center justify-center bg-[url('/images/film.png')] bg-cover bg-center relative shrink-0">
          <div className="w-[210px] relative h-full">
            <Image
              src="/images/logo.png"
              alt="Ever Logo"
              fill
              sizes="210px"
              className="object-contain"
            />
          </div>
        </div>

        {/* 4. 사이드바에 위치한 탭(링크)들 */}
        <div className="w-full flex flex-col h-full justify-between">
          {links.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="w-full cursor-pointer"
            >
              <div
                className={`w-full h-16 bg-[url('/images/film.png')] bg-cover bg-center py-0.5 px-0 flex items-center justify-center relative transition-opacity ${
                  pathname === item.href ? "opacity-100" : "opacity-75 hover:opacity-100"
                }`}
              >
                <span className="font-pretendard text-white text-[3.125rem] font-bold leading-none tracking-widest z-10 whitespace-nowrap">
                  {item.label}
                </span>
              </div>
            </Link>
          ))}

          <div className="flex justify-center px-4 pb-4">
            {isReady && user ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="bg-[url('/images/film.png')] bg-cover bg-center font-bold py-2 text-white px-7 text-2xl"
              >
                LOGOUT
              </button>
            ) : isReady ? (
              <Link
                href="/login"
                className="bg-[url('/images/film.png')] bg-cover bg-center font-bold py-2 text-white px-7 text-2xl"
              >
                LOGIN
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </aside>
  );
}
