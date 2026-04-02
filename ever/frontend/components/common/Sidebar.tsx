"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { LINKS } from "./constants";
import { useAuth } from "@/components/auth/AuthProvider";
import { useFilmTransition } from "@/hooks/useFilmTransition";
import {
  FILM_TRANSITION_EASING,
  FILM_TRANSITION_TIMING,
} from "@/lib/navigation/filmTransitionTiming";
import Css3DFilmRoll from "@/components/common/icons/Css3DFilmRoll";

const NAV_CONFIG: Record<
  string,
  { main: string; hidden: string; slide: number }
> = {
  "/": { main: "HOME", hidden: "E-VER", slide: 74 },
  "/docs/sdk": { main: "DOCS", hidden: "READ", slide: 79 },
  "/team": { main: "TEAM", hidden: "JOIN", slide: 73 },
  "/hub": { main: "HUB", hidden: "CREW", slide: 88 },
};

const DEMO_CONFIG = { main: "DEMO", hidden: "ENTER", slide: 94 };

const NAV_GUIDANCE: Record<string, string> = {
  "/": "홈입니다. E-VER 가상 피팅 SDK 소개와 시작 경로를 확인할 수 있습니다.",
  "/docs/sdk": "문서 페이지입니다. SDK 설치와 연동 방법을 확인할 수 있습니다.",
  "/team":
    "팀 관리 페이지입니다. 브랜드 등록과 API 키 관리를 진행할 수 있습니다.",
  "/hub": "허브 페이지입니다. 연동 중인 브랜드 목록을 확인할 수 있습니다.",
  "/showcase":
    "쇼케이스 데모입니다. 실제 가상 피팅 흐름을 미리 체험할 수 있습니다.",
};

export default function Sidebar() {
  const router = useRouter();
  const { user, isAuthenticated, isReady, logout } = useAuth();
  const { triggerTransition, isActive, targetHref, originRect, step } =
    useFilmTransition();
  const [hoveredPath, setHoveredPath] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [shouldSpeakGuide, setShouldSpeakGuide] = useState(false);
  const lastAnnouncementRef = useRef("");

  const [windowSize, setWindowSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    setWindowSize({ w: window.innerWidth, h: window.innerHeight }); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);

  useEffect(() => {
    const reduceMotionQuery = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    const forcedColorsQuery = window.matchMedia("(forced-colors: active)");

    const syncAssistivePreference = () => {
      setShouldSpeakGuide(
        reduceMotionQuery.matches || forcedColorsQuery.matches,
      );
    };

    syncAssistivePreference();
    reduceMotionQuery.addEventListener("change", syncAssistivePreference);
    forcedColorsQuery.addEventListener("change", syncAssistivePreference);

    return () => {
      window.speechSynthesis?.cancel();
      reduceMotionQuery.removeEventListener("change", syncAssistivePreference);
      forcedColorsQuery.removeEventListener("change", syncAssistivePreference);
    };
  }, []);

  // GlobalRoutePrefetch에서 전체 경로를 프리페치하므로 여기서는 생략

  const announceNavItem = (href: string, trigger: "hover" | "focus") => {
    const message = NAV_GUIDANCE[href];
    if (!message) return;

    const announcementKey = `${trigger}:${href}`;
    if (lastAnnouncementRef.current === announcementKey) return;
    lastAnnouncementRef.current = announcementKey;
    setAnnouncement(message);

    if (trigger !== "hover" && !shouldSpeakGuide) return;
    if (!window.speechSynthesis) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = "ko-KR";
    utterance.rate = 1;
    window.speechSynthesis.speak(utterance);
  };

  const handleClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    href: string,
  ) => {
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

  const isTravelling = step === "flight_and_dock" || step === "rewind_at_dock";
  const isDimOrBrighten = step === "dim_and_navigate" || step === "brighten";
  const targetY = windowSize.h / 2 + 15;
  const currentY = originRect ? originRect.top + originRect.height / 2 : 0;
  const diffY =
    isActive &&
    originRect &&
    windowSize.h > 0 &&
    isTravelling &&
    !isDimOrBrighten
      ? targetY - currentY
      : 0;

  const renderNavButton = (
    href: string,
    config: { main: string; hidden: string; slide: number },
    isDemoBtn = false,
  ) => {
    const isTarget = isActive && targetHref === href;
    const isHovered = hoveredPath === href;
    const guidance = NAV_GUIDANCE[href];

    const isCapture = step === "capture_and_detach";
    const isFlight = step === "flight_and_dock";
    const isRewind = step === "rewind_at_dock";
    const isDimReset = step === "dim_and_navigate" || step === "brighten";

    const chamberCenterX = Math.floor(windowSize.w / 2) - 195;
    const dockLeft = chamberCenterX - 60;

    const baseScale = isDemoBtn ? 0.714 : 0.85;
    const flightScale = isDemoBtn ? 0.85 : 1.0;

    // [Fix] DEMO 버튼과 일반 버튼의 출발 Y/X 좌표 분기 논리 복구
    const originLeft = "203px";

    // [Fix] 시각적 클리핑을 막기 위한 DEMO hover 폭 증가
    let targetWidthStr = isHovered
      ? isDemoBtn
        ? "248px"
        : "220px"
      : isDemoBtn
        ? "110px"
        : "140px";
    let targetLeftStr = originLeft;
    const targetTopStr = isDemoBtn ? "-35px" : "-25px";

    // [Fix] 외부 wrapper에는 scale과 translate만 남겨, Css3DFilmRoll의 내부 rotateY(690deg)와 충돌 차단
    let targetTransform = `scale(${baseScale})`;

    let textTranslateX = isHovered
      ? `translateX(${config.slide}px)`
      : "translateX(0px)";
    let stripLeft = "0px";

    if (isTarget && isActive) {
      if (isCapture) {
        targetWidthStr = isDemoBtn ? "110px" : "140px";
        targetTransform = `scale(${baseScale})`;
        targetLeftStr = originLeft;
        stripLeft = "0px";
        textTranslateX = isHovered
          ? `translateX(${config.slide}px)`
          : "translateX(0px)";
      } else if (isFlight) {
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
          ? `width ${FILM_TRANSITION_TIMING.REWIND}ms ${FILM_TRANSITION_EASING}, left ${FILM_TRANSITION_TIMING.REWIND}ms ${FILM_TRANSITION_EASING}`
          : `width ${FILM_TRANSITION_TIMING.FLIGHT}ms ${FILM_TRANSITION_EASING}, left ${FILM_TRANSITION_TIMING.FLIGHT}ms ${FILM_TRANSITION_EASING}`
      : `width ${FILM_TRANSITION_TIMING.FLIGHT}ms ${FILM_TRANSITION_EASING}, left 0s`;

    const rollTransition = isTarget
      ? isDimReset
        ? "none"
        : isRewind
          ? `all ${FILM_TRANSITION_TIMING.REWIND}ms ${FILM_TRANSITION_EASING}`
          : `all ${FILM_TRANSITION_TIMING.FLIGHT}ms ${FILM_TRANSITION_EASING}`
      : "none";

    return (
      <button
        key={href}
        type="button"
        onClick={(e) => handleClick(e, href)}
        onMouseEnter={() => {
          setHoveredPath(href);
          router.prefetch(href);
          if (shouldSpeakGuide) {
            announceNavItem(href, "hover");
          }
        }}
        onMouseLeave={() => {
          setHoveredPath(null);
          lastAnnouncementRef.current = "";
          window.speechSynthesis?.cancel();
        }}
        onFocus={() => {
          setHoveredPath(href);
          router.prefetch(href);
          announceNavItem(href, "focus");
        }}
        onBlur={() => {
          setHoveredPath((current) => (current === href ? null : current));
          lastAnnouncementRef.current = "";
          window.speechSynthesis?.cancel();
        }}
        aria-label={guidance ? `${config.main}. ${guidance}` : config.main}
        aria-describedby={
          guidance
            ? `sidebar-nav-guide-${href.replaceAll("/", "-") || "home"}`
            : undefined
        }
        className={`relative w-full cursor-pointer group flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary ${isDemoBtn ? "h-[50px] mb-0" : "h-[70px] mb-4"} ${isTarget ? "z-50" : "z-10"}`}
        style={{
          opacity: btnOpacity,
          transition: `opacity ${FILM_TRANSITION_TIMING.DIM_SETTLE}ms ease-out`,
        }}
      >
        {guidance ? (
          <span
            id={`sidebar-nav-guide-${href.replaceAll("/", "-") || "home"}`}
            className="sr-only"
          >
            {guidance}
          </span>
        ) : null}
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
              transition:
                isTarget && isDimReset
                  ? "none"
                  : isTarget && isRewind
                    ? `transform ${FILM_TRANSITION_TIMING.REWIND}ms ${FILM_TRANSITION_EASING}`
                    : `transform ${FILM_TRANSITION_TIMING.FLIGHT}ms ${FILM_TRANSITION_EASING}`,
            }}
          >
            <div
              className="absolute top-0 h-full flex items-center"
              style={{ left: isDemoBtn ? "275px" : "282px" }}
            >
              <span
                className={`absolute right-[100%] text-[#F0EBD8] font-bold whitespace-nowrap drop-shadow-[2px_2px_4px_rgba(0,0,0,0.8)] ${isDemoBtn ? "mr-[10px] text-[20px] tracking-[2px]" : "mr-[12px] text-[26px] tracking-[3px]"}`}
                style={{
                  opacity:
                    isHovered || (isTarget && (isFlight || isRewind)) ? 1 : 0,
                  transition: "opacity 0ms",
                }}
              >
                {config.hidden}
              </span>
              <span
                className={`text-white font-bold whitespace-nowrap drop-shadow-[2px_2px_4px_rgba(0,0,0,0.8)] ${isDemoBtn ? "text-[20px] tracking-[2px]" : "text-[26px] tracking-[3px]"}`}
              >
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
            visibility: isTarget && isDimReset ? "hidden" : "visible",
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
    <aside
      className="h-full  dark:bg-[#DCD5C3] dark:bg-blend-multiply bg-[url('/images/nav-bg.svg')] bg-cover bg-center shrink-0 py-[12px] w-[248px] z-50 content-center overflow-visible relative"
      aria-label="주요 탐색 메뉴"
    >
      <p className="sr-only">
        사이드바 메뉴는 포커스 시 목적지를 안내합니다. 접근성 환경이 감지되면
        호버 시에도 음성 안내를 시도합니다.
      </p>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <div
        className="flex flex-col gap-[70px] h-full max-h-160 relative"
        style={{
          transform: isActive ? `translateY(${diffY}px)` : "translateY(0px)",
          transition: `transform ${FILM_TRANSITION_TIMING.FLIGHT}ms ${FILM_TRANSITION_EASING}`,
        }}
      >
        {/* [Fix] Inner Dim Overlay를 flex-col(transform 생성) 컨텍스트 내부에 배치하여, 하위 아이템(z-10, z-50)과 동일 덱킹 컨텍스트에서 오직 원거리 버튼들만 가려지도록 안전하게 설계 */}
        <div
          className="absolute top-[-100vh] bottom-[-100vh] left-[-20px] right-[-20px] bg-[#1e1e1e] z-[15] pointer-events-none"
          style={{
            opacity: step === "dim_and_navigate" ? 0.7 : 0,
            transition: `opacity ${FILM_TRANSITION_TIMING.DIM_SETTLE}ms ease-out`,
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
              const config = NAV_CONFIG[item.href] || {
                main: item.label,
                hidden: "VIEW",
                slide: 80,
              };
              return renderNavButton(item.href, config, false);
            })}
          </div>

          <div className="flex flex-col w-full mb-8 gap-4 px-0">
            {renderNavButton("/showcase", DEMO_CONFIG, true)}
            {isReady && isAuthenticated && (
              <div className="flex items-center justify-between mx-auto w-[210px] rounded-lg bg-black/20 px-4 py-2.5 backdrop-blur-sm">
                <span className="truncate text-[13px] font-medium text-[#F0EBD8]/80">
                  {user?.name}
                </span>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="ml-3 shrink-0 rounded px-2.5 py-1 text-[11px] font-semibold tracking-[0.04em] text-[#F0EBD8]/60 transition-colors hover:bg-white/10 hover:text-[#F0EBD8]"
                >
                  로그아웃
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
