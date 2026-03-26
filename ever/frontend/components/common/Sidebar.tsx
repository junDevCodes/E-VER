"use client";

import Image from "next/image";
import { LINKS } from "./constants";
import { useFilmTransition } from "@/hooks/useFilmTransition";

export default function Sidebar() {
  const triggerTransition = useFilmTransition((state) => state.triggerTransition);

  return (
    <aside className="h-full bg-[#F0EBD8] dark:bg-[#DCD5C3] dark:bg-blend-multiply bg-[url('/images/nav-bg.svg')] bg-cover bg-center shrink-0 py-[12px] w-[248px] z-50 content-center">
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
        <div className="w-full flex flex-col h-full justify-between items-center perspective-[1000px]">
          {LINKS.map((item) => (
            <button
              key={item.label}
              onClick={() => triggerTransition(item.href)}
              className="w-full cursor-pointer group origin-left"
            >
              <div className="w-full h-16 bg-[url('/images/film.png')] bg-cover bg-center py-0.5 px-0 flex items-center justify-center relative transition-transform duration-300 group-hover:[transform:rotateY(-15deg)_scaleX(0.95)]">
                <span className="font-pretendard text-white text-[3.125rem] font-bold leading-none tracking-widest z-10 whitespace-nowrap">
                  {item.label}
                </span>
              </div>
            </button>
          ))}

          <div className="flex justify-center w-full mb-8 perspective-[1000px]">
            <button
              onClick={() => triggerTransition("/showcase")}
              className="bg-[url('/images/film.png')] bg-cover bg-center font-bold py-2 text-white px-7 text-2xl transition-transform duration-300 hover:[transform:rotateY(-15deg)_scaleX(0.95)] origin-left"
            >
              DEMO
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
