"use client";

import { useState } from "react";
import Image from "next/image";
import { LINKS } from "./constants";
import { useFilmTransition } from "@/hooks/useFilmTransition";
import Css3DFilmRoll from "@/components/common/icons/Css3DFilmRoll";

const NAV_CONFIG: Record<string, { main: string; hidden: string; slide: number }> = {
  "/": { main: "HOME", hidden: "E-VER", slide: 80 },
  "/docs/sdk": { main: "DOCS", hidden: "READ", slide: 80 },
  "/team": { main: "TEAM", hidden: "JOIN", slide: 70 },
  "/panel": { main: "HUB", hidden: "CREW", slide: 80 },
};

const DEMO_CONFIG = { main: "DEMO", hidden: "ENTER", slide: 75 };

export default function Sidebar() {
  const { triggerTransition, isActive, targetHref } = useFilmTransition();
  const [hoveredPath, setHoveredPath] = useState<string | null>(null);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>, href: string) => {
    e.preventDefault();
    const rollEl = e.currentTarget.querySelector('.film-roll-trigger');
    if (rollEl) {
      const rect = rollEl.getBoundingClientRect();
      triggerTransition(href, {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      });
    } else {
      triggerTransition(href);
    }
  };

  const renderNavButton = (href: string, config: { main: string; hidden: string; slide: number }, isDemoBtn = false) => {
    const isTarget = isActive && targetHref === href;
    const isHovered = hoveredPath === href;

    return (
      <button
        key={href}
        onClick={(e) => handleClick(e, href)}
        onMouseEnter={() => setHoveredPath(href)}
        onMouseLeave={() => setHoveredPath(null)}
        className={`relative w-full cursor-pointer group flex items-center ${isDemoBtn ? "h-[50px] mb-0" : "h-[70px] mb-4"}`}
      >
        <div
          className="absolute left-0 h-full overflow-hidden z-10"
          style={{
            width: isHovered
              ? (isDemoBtn ? "190px" : "220px")
              : (isDemoBtn ? "110px" : "140px"),
            transition: "width 800ms cubic-bezier(0.2, 1, 0.4, 1)"
          }}
        >
          <div
            className="absolute top-0 w-[500px] h-full"
            style={{
              left: "-250px",
              transform: isHovered ? `translateX(${config.slide}px)` : "translateX(0px)",
              backgroundImage: "url('/images/film.png')",
              backgroundSize: "auto 100%",
              backgroundRepeat: "repeat-x",
              backgroundPosition: "100px center",
              transition: "transform 800ms cubic-bezier(0.2, 1, 0.4, 1)"
            }}
          >
            <div className="absolute top-0 h-full flex items-center" style={{ left: isDemoBtn ? "275px" : "282px" }}>
              <span
                className={`absolute right-[100%] text-[#F0EBD8] font-bold whitespace-nowrap drop-shadow-[2px_2px_4px_rgba(0,0,0,0.8)] ${isDemoBtn ? "mr-[15px] text-[20px] tracking-[2px]" : "mr-[18px] text-[26px] tracking-[3px]"}`}
                style={{ opacity: isHovered ? 1 : 0, transition: "opacity 0ms" }}
              >
                {config.hidden}
              </span>
              <span className={`text-white font-bold whitespace-nowrap drop-shadow-[2px_2px_4px_rgba(0,0,0,0.8)] ${isDemoBtn ? "text-[20px] tracking-[2px]" : "text-[26px] tracking-[3px]"}`}>
                {config.main}
              </span>
            </div>
          </div>
        </div>

        <div
          className={`film-roll-trigger absolute z-20 perspective-[1200px] pointer-events-none ${
            isTarget ? 'opacity-0' : 'opacity-100'
          }`}
          style={{
            transition: isTarget ? "opacity 0ms" : "opacity 0ms 500ms",
            ...(isDemoBtn
              ? { left: "170px", top: "-18px", transform: "scale(0.714)", transformOrigin: 'top left' }
              : { left: "188px", top: "-25px", transform: "scale(1)", transformOrigin: 'top left' })
          }}
        >
          <Css3DFilmRoll 
            isHovered={isHovered} 
            isTransitioning={isTarget} 
          />
        </div>
      </button>
    );
  };

  return (
    <aside className="h-full bg-[#F0EBD8] dark:bg-[#DCD5C3] dark:bg-blend-multiply bg-[url('/images/nav-bg.svg')] bg-cover bg-center shrink-0 py-[12px] w-[248px] z-50 content-center overflow-visible shadow-[5px_0_15px_rgba(0,0,0,0.5)]">
      <div className="flex flex-col gap-[70px] h-full max-h-160">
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

        <div className="w-full flex flex-col h-full justify-between items-center px-0">
          <div className="flex flex-col w-full px-0">
            {LINKS.map((item) => {
              const config = NAV_CONFIG[item.href] || { main: item.label, hidden: "VIEW", slide: 80 };
              return renderNavButton(item.href, config, false);
            })}
          </div>

          <div className="flex w-full mb-8 px-0">
            {renderNavButton("/showcase", DEMO_CONFIG, true)}
          </div>
        </div>
      </div>
    </aside>
  );
}
