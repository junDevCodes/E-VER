"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useFilmTransition, type TransitionStep } from "@/hooks/useFilmTransition";
import OpenFilmCameraIcon from "./icons/OpenFilmCameraIcon";

/* ── Timing (ms) ── */
const T = {
  PREPARE: 50,
  FLIGHT: 600,
  REWIND: 400,
  DIM_SETTLE: 300,
  EXTEND: 400,
  RETURN: 600,
  BRIGHTEN: 300,
} as const;

export default function FilmCameraTransition() {
  const router = useRouter();
  const { isActive, step, targetHref, setStep, completeTransition } = useFilmTransition();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── Step sequencer ── */
  useEffect(() => {
    if (!isActive || !targetHref) return;
    if (timerRef.current) clearTimeout(timerRef.current);

    const next = (s: TransitionStep, ms: number) => {
      timerRef.current = setTimeout(() => setStep(s), ms);
    };

    switch (step) {
      case "capture_and_detach":
        next("flight_and_dock", T.PREPARE);
        break;
      case "flight_and_dock":
        next("rewind_at_dock", T.FLIGHT);
        break;
      case "rewind_at_dock":
        next("dim_and_navigate", T.REWIND);
        break;
      case "dim_and_navigate":
        router.push(targetHref);
        next("extend_to_sidebar", T.DIM_SETTLE);
        break;
      case "extend_to_sidebar":
        next("return_to_origin", T.EXTEND);
        break;
      case "return_to_origin":
        next("brighten", T.RETURN);
        break;
      case "brighten":
        timerRef.current = setTimeout(completeTransition, T.BRIGHTEN);
        break;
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

  // 카메라 가시성: flight~extend 표시, return 페이드아웃, brighten 비표시
  const showCamera =
    step === "flight_and_dock" ||
    step === "rewind_at_dock" ||
    step === "dim_and_navigate" ||
    step === "extend_to_sidebar";
  const isCameraFading = step === "return_to_origin";

  // 딤 조건: dim_and_navigate + extend + return = ON, brighten = OFF
  const isDimmed =
    step === "dim_and_navigate" ||
    step === "extend_to_sidebar" ||
    step === "return_to_origin";

  // 리와인드 반동
  const isRewind = step === "rewind_at_dock";

  return (
    <>
      {/* ── 1. Camera SVG (z-40, behind Sidebar z-50) ── */}
      <div className="fixed inset-0 z-[40] pointer-events-none perspective-[1200px] overflow-hidden">
        <div
          className="absolute top-1/2 left-1/2 w-[600px] h-[360px]"
          style={{
            transform: (showCamera || isCameraFading)
              ? (isRewind ? "translate(calc(-50% + 2px), -50%) scale(1)" : "translate(-50%, -50%) scale(1)")
              : "translate(-50%, -50%) scale(0.8)",
            opacity: showCamera ? 1 : (isCameraFading ? 0 : 0),
            transition: isCameraFading
              ? "opacity 600ms ease-out, transform 400ms cubic-bezier(0.2, 1, 0.4, 1)"
              : "all 400ms cubic-bezier(0.2, 1, 0.4, 1)",
          }}
        >
          <OpenFilmCameraIcon className="w-full h-full drop-shadow-2xl" />
        </div>
      </div>

      {/* ── 2. Dim Overlay (z-35, main only) ── */}
      <div
        className="fixed inset-0 z-[35] bg-[#1e1e1e] pointer-events-none"
        style={{
          opacity: isDimmed ? 0.7 : 0,
          transition: "opacity 300ms ease-out",
        }}
      />
    </>
  );
}
