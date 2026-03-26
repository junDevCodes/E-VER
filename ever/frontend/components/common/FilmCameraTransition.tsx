"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  useFilmTransition,
  type TransitionStep,
} from "@/hooks/useFilmTransition";
import OpenFilmCameraIcon from "./icons/OpenFilmCameraIcon";
import Css3DFilmRoll from "./icons/Css3DFilmRoll";

/* ── Timing (ms) ── */
const T = {
  FLIGHT: 600,
  THREAD: 450,
  CLOSE: 300,
  PAUSE: 100,
  REVEAL: 500,
} as const;

export default function FilmCameraTransition() {
  const router = useRouter();
  const { isActive, step, targetHref, originRect, setStep, completeTransition } =
    useFilmTransition();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const negativeRef = useRef<HTMLDivElement>(null);
  const [windowSize, setWindowSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    setWindowSize({ w: window.innerWidth, h: window.innerHeight });
  }, []);

  /* ── Step sequencer ── */
  useEffect(() => {
    if (!isActive || !targetHref) return;
    if (timerRef.current) clearTimeout(timerRef.current);

    const next = (s: TransitionStep, ms: number) => {
      timerRef.current = setTimeout(() => setStep(s), ms);
    };

    switch (step) {
      case "capture_and_detach":
        next("flight_and_dock", 20);
        break;
      case "flight_and_dock":
        next("thread_film", T.FLIGHT);
        break;
      case "thread_film":
        next("close_cover_and_shoot", T.THREAD);
        break;
      case "close_cover_and_shoot":
        timerRef.current = setTimeout(() => {
          router.push(targetHref);
          setTimeout(() => setStep("reveal"), T.PAUSE);
        }, T.CLOSE);
        break;
      case "reveal": {
        const el = negativeRef.current;
        if (el) {
          el.style.transition = "none";
          const invertFilter = "invert(1) sepia(0.35) contrast(1.15) brightness(1.1)";
          el.style.backdropFilter = invertFilter;
          el.style.setProperty("-webkit-backdrop-filter", invertFilter);
          el.style.opacity = "1";

          setTimeout(() => {
            el.style.transition = "backdrop-filter 550ms ease-out, -webkit-backdrop-filter 550ms ease-out, opacity 500ms ease-out";
            el.style.backdropFilter = "none";
            el.style.setProperty("-webkit-backdrop-filter", "none");
            el.style.opacity = "0";
          }, 40);
        }
        timerRef.current = setTimeout(completeTransition, T.REVEAL + 100);
        break;
      }
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isActive, step, targetHref, router, setStep, completeTransition]);

  /* ── Reduced-motion bail-out ── */
  useEffect(() => {
    if (!isActive || !targetHref) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      router.push(targetHref);
      completeTransition();
    }
  }, [isActive, targetHref, router, completeTransition]);

  if (!isActive) return null;

  /* ── Derived states ── */
  const isFlying = step === "capture_and_detach" || step === "flight_and_dock";
  const isDocked = step === "thread_film" || step === "close_cover_and_shoot";
  const isClosing = step === "close_cover_and_shoot";

  // FLIP Coordinates (Using 90x90 for perfectly matching the Sidebar's scale-75 width)
  const targetW = 90;
  const targetH = 90;
  const targetLeft = windowSize.w / 2 - 108; // camera center X offset
  const targetTop = windowSize.h / 2 - 15;    // camera center Y offset

  const startLeft = originRect?.left ?? 0;
  const startTop = originRect?.top ?? 0;
  const startW = originRect?.width ?? 90;
  const startH = originRect?.height ?? 90;

  // The Flying Clone Roll Position
  let currentLeft, currentTop, currentW, currentH, currentTransform;

  if (step === "capture_and_detach") {
    currentLeft = startLeft;
    currentTop = startTop;
    currentW = startW;
    currentH = startH;
    currentTransform = "rotateX(0deg) rotateY(0deg)";
  } else {
    currentLeft = targetLeft;
    currentTop = targetTop;
    currentW = targetW;
    currentH = targetH;
    currentTransform = "rotateX(15deg) rotateY(-5deg) translateZ(10px)";
  }

  // Film Threading Width
  const filmStripWidth = Array.isArray(["thread_film", "close_cover_and_shoot"]) && isDocked ? "185px" : "0px";

  return (
    <div className="fixed inset-0 z-[9999] pointer-events-none perspective-[1200px]">
      {/* ── Dim background ── */}
      <div
        className={`absolute inset-0 bg-black/85 transition-opacity duration-300 ${
          step !== "reveal" ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* ── 1. The FLIP Cloned Roll (Flies from origin to camera) ── */}
      {isFlying && (
        <div
          className="absolute z-50 origin-center flex items-center justify-center transform-gpu"
          style={{
            left: currentLeft + currentW / 2, // translate to center based rendering
            top: currentTop + currentH / 2,
            width: currentW,
            height: currentH,
            transform: `translate(-50%, -50%) ${currentTransform}`,
            transition:
              step === "flight_and_dock"
                ? `all ${T.FLIGHT}ms cubic-bezier(0.25, 1, 0.4, 1)`
                : "none",
            filter: "drop-shadow(0 15px 25px rgba(0,0,0,0.5))",
          }}
        >
          {/* 부모 FLIP 영역(w:currentW)에 정확히 들어맞도록 120px 원본을 실시간 동적비율로 Scale 합니다 */}
          <div className="w-[120px] h-[120px] transform flex items-center justify-center" style={{ transform: `scale(${currentW / 120})` }}>
            <Css3DFilmRoll isHovered={true} isTransitioning={true} className="w-full h-full" />
          </div>
        </div>
      )}

      {/* ── 2. Unified 3D Camera Assembly ── */}
      {(isFlying || isDocked) && (
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] h-[240px]"
          style={{
            transformStyle: "preserve-3d",
            transform: `rotateX(15deg) rotateY(-5deg) ${
              isClosing ? "translateZ(-30px)" : "translateZ(0)"
            }`,
            transition: "transform 400ms ease-out",
          }}
        >
          {/* Main Open Camera Body */}
          <OpenFilmCameraIcon className="w-full h-full drop-shadow-2xl" />

          {/* ── 3. Docked Film Roll (Appears perfectly seamlessly when flight ends) ── */}
          {isDocked && (
            <div className="absolute top-1/2 left-1/2 -translate-x-[108px] -translate-y-[15px] w-[90px] h-[90px] z-20 flex items-center justify-center drop-shadow-xl transform translate-z-[10px]">
              <div className="w-[120px] h-[120px] transform scale-[0.75]">
                <Css3DFilmRoll isHovered={false} isTransitioning={true} className="w-full h-full" />
              </div>
            </div>
          )}

          {/* ── 4. Film Strip Winding (Physical tension) ── */}
          <div
            className="absolute top-[80px] left-[70px] h-[78px] z-10 overflow-hidden"
            style={{
              width: filmStripWidth,
              transition: `width ${T.THREAD}ms cubic-bezier(0.4, 0, 0.2, 1)`,
            }}
          >
            <div
              className="h-full w-[240px] bg-[url('/images/film.png')] opacity-90"
              style={{
                backgroundSize: "auto 100%",
                backgroundPosition: "left center",
              }}
            />
          </div>

          {/* ── 5. Camera Back Cover (Flips closed) ── */}
          <div
            className="absolute inset-x-[12px] top-[30px] h-[180px] bg-[#1a1a1a] rounded-sm transform-gpu origin-bottom z-30"
            style={{
              transform: isClosing ? "rotateX(0deg)" : "rotateX(100deg)",
              opacity: isClosing ? 1 : 0.4,
              transition: `transform ${T.CLOSE}ms cubic-bezier(0.5, 0, 0.5, 1.2), opacity ${T.CLOSE}ms`,
              boxShadow: "inset 0 20px 50px rgba(0,0,0,0.9)",
              border: "1px solid #333",
            }}
          >
            <div className="absolute inset-1 rounded-sm bg-[#12100e] opacity-60" />
            <div className="absolute top-4 left-1/2 -translate-x-1/2 w-32 h-24 border border-[#333] opacity-20" />
          </div>
        </div>
      )}

      {/* ── 6. Shutter / Flash Effects ── */}
      <div
        className="absolute inset-0 bg-white z-50 pointer-events-none transition-opacity"
        style={{
          opacity: isClosing ? 0.95 : 0,
          transitionDuration: isClosing ? "40ms" : "200ms",
          transitionDelay: isClosing ? `${T.CLOSE - 30}ms` : "0ms",
        }}
      />

      {/* ── 7. Film Negative Development (Reveal) ── */}
      {step === "reveal" && (
        <div
          ref={negativeRef}
          className="absolute inset-0 z-40 pointer-events-none"
        />
      )}
    </div>
  );
}
