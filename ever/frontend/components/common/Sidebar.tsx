"use client";

import { useState, useEffect, useMemo } from "react";
import Image from "next/image";
import { LINKS } from "./constants";
import { useFilmTransition } from "@/hooks/useFilmTransition";
import Css3DFilmRoll from "@/components/common/icons/Css3DFilmRoll";
import { useAuth } from "@/components/auth/AuthProvider";

const BASE_NAV_CONFIG: Record<string, { main: string; hidden: string; slide: number }> = {
  "/": { main: "HOME", hidden: "E-VER", slide: 74 },
  "/docs/sdk": { main: "DOCS", hidden: "READ", slide: 79 },
  "/team": { main: "TEAM", hidden: "JOIN", slide: 73 },
  "/hub": { main: "HUB", hidden: "CREW", slide: 88 },
};

const DEMO_CONFIG = { main: "DEMO", hidden: "ENTER", slide: 94 };

const API_BASE =
  process.env.NEXT_PUBLIC_EVER_API_BASE_URL?.replace(/\/+$/, "") ?? "";

export default function Sidebar() {
  const { triggerTransition, isActive, targetHref, originRect, step } = useFilmTransition();
  const [hoveredPath, setHoveredPath] = useState<string | null>(null);
  const { user } = useAuth();
  const [brandLabel, setBrandLabel] = useState<string | null>(null);

  const [windowSize, setWindowSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    setWindowSize({ w: window.innerWidth, h: window.innerHeight }); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);

  useEffect(() => {
    if (!user?.brand_id) {
      setBrandLabel(null); // eslint-disable-line react-hooks/set-state-in-effect
      return;
    }
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/brands/${user.brand_id}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const brand: { name: string } = await res.json();
        setBrandLabel(brand.name.toUpperCase()); // eslint-disable-line react-hooks/set-state-in-effect
      } catch {
        /* 폴백: TEAM 유지 */
      }
    })();
    return () => controller.abort();
  }, [user?.brand_id]);

  const NAV_CONFIG = useMemo(() => {
    if (!brandLabel) return BASE_NAV_CONFIG;
    return {
      ...BASE_NAV_CONFIG,
      "/team": { main: brandLabel, hidden: "JOIN", slide: Math.max(73, brandLabel.length * 11) },
    };
  }, [brandLabel]);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>, href: string) => {
    e.preventDefault();
    if (isActive) return;
    const rect = e.currentTarget.getBoundingClientRect(); 
    triggerTransition(href, {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  };

  const isDimOrBrighten = step === "dim_and_navigate" || step === "brighten";
  const targetY = windowSize.h / 2 + 15;
  const currentY = originRect ? originRect.top + originRect.height / 2 : 0;
  const diffY = isActive && originRect && windowSize.h > 0 && !isDimOrBrighten ? targetY - currentY : 0;

  const renderNavButton = (href: string, config: { main: string; hidden: string; slide: number }, isDemoBtn = false) => {
    const isTarget = isActive && targetHref === href;
    const isHovered = hoveredPath === href;

    const isFlight = step === "capture_and_detach" || step === "flight_and_dock";
    const isRewind = step === "rewind_at_dock";
    const isDimReset = step === "dim_and_navigate" || step === "brighten";

    const chamberCenterX = Math.floor(windowSize.w / 2) - 195;
    const dockLeft = chamberCenterX - 60;

    const baseScale = isDemoBtn ? 0.714 : 0.85;
    const flightScale = isDemoBtn ? 0.85 : 1.0;
    
    // [Fix] DEMO 버튼과 일반 버튼의 출발 Y/X 좌표 분기 논리 복구
    const originLeft = "203px";

    // [Fix] 시각적 클리핑을 막기 위한 DEMO hover 폭 증가
    let targetWidthStr = isHovered ? (isDemoBtn ? "248px" : "220px") : (isDemoBtn ? "110px" : "140px");
    let targetLeftStr = originLeft;
    const targetTopStr = isDemoBtn ? "-35px" : "-25px";
    
    // [Fix] 외부 wrapper에는 scale과 translate만 남겨, Css3DFilmRoll의 내부 rotateY(690deg)와 충돌 차단
    let targetTransform = `scale(${baseScale})`;
    
    let textTranslateX = isHovered ? `translateX(${config.slide}px)` : "translateX(0px)";
    let stripLeft = "0px";

    if (isTarget && isActive) {
      if (isFlight) {
        targetWidthStr = `${chamberCenterX}px`;
        targetTransform = `scale(${flightScale})`;
        targetLeftStr = `${dockLeft}px`;
        textTranslateX = `translateX(${config.slide}px)`;
      } else if (isRewind) {
        targetWidthStr = "0px";
        targetTransform = `scale(${flightScale}) translateY(2px)`;
        targetLeftStr = `${dockLeft}px`;
        stripLeft = `${dockLeft}px`;
        textTranslateX = `translateX(calc(${config.slide}px - ${dockLeft}px))`;
      } else if (isDimReset) {
        // dim_and_navigate / brighten: 딤 커튼 뒤에서 즉시 idle 스냅백
        targetWidthStr = isDemoBtn ? "110px" : "140px";
        targetTransform = `scale(${baseScale})`;
        targetLeftStr = originLeft;
        stripLeft = "0px";
        textTranslateX = "translateX(0px)";
      }
    }

    const btnOpacity = isActive && !isTarget && !isDimReset ? 0 : 1;

    // dim_and_navigate/brighten: transition none (딤 커튼 뒤 즉시 스냅백)
    const stripTransition = isTarget
      ? isDimReset
        ? "none"
        : isRewind
        ? "width 400ms cubic-bezier(0.4, 0, 0.2, 1), left 400ms cubic-bezier(0.4, 0, 0.2, 1)"
        : "width 600ms cubic-bezier(0.2, 1, 0.4, 1), left 600ms cubic-bezier(0.2, 1, 0.4, 1)"
      : "width 800ms cubic-bezier(0.2, 1, 0.4, 1), left 0s";

    const rollTransition = isTarget
      ? isDimReset
        ? "none"
        : isRewind
        ? "all 400ms cubic-bezier(0.4, 0, 0.2, 1)"
        : "all 600ms cubic-bezier(0.2, 1, 0.4, 1)"
      : "none";

    return (
      <button
        key={href}
        onClick={(e) => handleClick(e, href)}
        onMouseEnter={() => setHoveredPath(href)}
        onMouseLeave={() => setHoveredPath(null)}
        className={`relative w-full cursor-pointer group flex items-center ${isDemoBtn ? "h-[50px] mb-0" : "h-[70px] mb-4"} ${isTarget ? "z-50" : "z-10"}`}
        style={{
          opacity: btnOpacity,
          transition: "opacity 0.5s"
        }}
      >
        <div
          className="absolute left-0 h-full overflow-hidden z-10"
          style={{
            width: targetWidthStr,
            left: stripLeft,
            transition: stripTransition,
          }}
        >
          <div
            className="absolute top-0 w-[1200px] h-full"
            style={{
              left: "-250px",
              transform: textTranslateX,
              backgroundImage: "url('/images/film.png')",
              backgroundSize: "auto 100%",
              backgroundRepeat: "repeat-x",
              backgroundPosition: "100px center",
              transition: (isTarget && isDimReset)
                ? "none"
                : (isTarget && isRewind)
                ? "transform 400ms cubic-bezier(0.4, 0, 0.2, 1)"
                : "transform 800ms cubic-bezier(0.2, 1, 0.4, 1)"
            }}
          >
            <div className="absolute top-0 h-full flex items-center" style={{ left: isDemoBtn ? "275px" : "282px" }}>
              <span
                className={`absolute right-[100%] text-[#F0EBD8] font-bold whitespace-nowrap drop-shadow-[2px_2px_4px_rgba(0,0,0,0.8)] ${isDemoBtn ? "mr-[10px] text-[20px] tracking-[2px]" : "mr-[12px] text-[26px] tracking-[3px]"}`}
                style={{ opacity: (isHovered || (isTarget && (isFlight || isRewind))) ? 1 : 0, transition: "opacity 0ms" }}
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
          className="film-roll-trigger absolute z-20 perspective-[1200px] pointer-events-none"
          style={{
            transition: rollTransition,
            left: targetLeftStr,
            top: targetTopStr,
            transformOrigin: "50% 50%",
            transform: targetTransform,
            visibility: (isTarget && isDimReset) ? "hidden" : "visible",
          }}
        >
          <Css3DFilmRoll
            isHovered={(isHovered || isTarget) && !isDimReset}
            isTransitioning={isTarget && !isDimReset}
            isRewinding={isTarget && isRewind}
            isReversing={false}
          />
        </div>
      </button>
    );
  };

  return (
    <aside className="h-full bg-[#F0EBD8] dark:bg-[#DCD5C3] dark:bg-blend-multiply bg-[url('/images/nav-bg.svg')] bg-cover bg-center shrink-0 py-[12px] w-[248px] z-50 content-center overflow-visible relative">
      <div 
        className="flex flex-col gap-[70px] h-full max-h-160 relative"
        style={{
          transform: isActive ? `translateY(${diffY}px)` : "translateY(0px)",
          transition: "transform 600ms cubic-bezier(0.2, 1, 0.4, 1)"
        }}
      >
        {/* [Fix] Inner Dim Overlay를 flex-col(transform 생성) 컨텍스트 내부에 배치하여, 하위 아이템(z-10, z-50)과 동일 덱킹 컨텍스트에서 오직 원거리 버튼들만 가려지도록 안전하게 설계 */}
        <div 
          className="absolute top-[-100vh] bottom-[-100vh] left-[-20px] right-[-20px] bg-[#1e1e1e] z-[15] pointer-events-none"
          style={{
            opacity: step === "dim_and_navigate" ? 0.7 : 0,
            transition: "opacity 300ms ease-out"
          }}
        />

        <div className="h-20 w-full flex items-center justify-center bg-[url('/images/film.png')] bg-cover bg-center relative shrink-0 z-10">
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
