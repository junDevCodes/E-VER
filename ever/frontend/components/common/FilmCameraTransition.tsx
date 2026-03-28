"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useFilmTransition, type TransitionStep } from "@/hooks/useFilmTransition";
import { FILM_TRANSITION_EASING, FILM_TRANSITION_TIMING } from "@/lib/navigation/filmTransitionTiming";
import OpenFilmCameraIcon from "./icons/OpenFilmCameraIcon";

export default function FilmCameraTransition() {
  const router = useRouter();
  const { isActive, step, targetHref, setStep, completeTransition } = useFilmTransition();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── 5-step sequencer ── */
  useEffect(() => {
    if (!isActive || !targetHref) return;
    if (timerRef.current) clearTimeout(timerRef.current);

    const next = (s: TransitionStep, ms: number) => {
      timerRef.current = setTimeout(() => setStep(s), ms);
    };

    switch (step) {
      case "capture_and_detach":
        next("flight_and_dock", FILM_TRANSITION_TIMING.PREPARE);
        break;
      case "flight_and_dock":
        next("rewind_at_dock", FILM_TRANSITION_TIMING.FLIGHT);
        break;
      case "rewind_at_dock":
        next("dim_and_navigate", FILM_TRANSITION_TIMING.REWIND);
        break;
      case "dim_and_navigate":
        router.push(targetHref);
        next("brighten", FILM_TRANSITION_TIMING.DIM_SETTLE);
        break;
      case "brighten":
        timerRef.current = setTimeout(completeTransition, FILM_TRANSITION_TIMING.BRIGHTEN);
        break;
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isActive, step, targetHref, router, setStep, completeTransition]);

  /* ── Unmount safety: reset stuck transition when leaving (main) layout ── */
  useEffect(() => {
    return () => {
      completeTransition();
    };
  }, [completeTransition]);

  /* ── Reduced-motion bail-out ── */
  useEffect(() => {
    if (!isActive || !targetHref) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      router.push(targetHref);
      completeTransition();
    }
  }, [isActive, targetHref, router, completeTransition]);

  if (!isActive) return null;

  // 카메라: flight~rewind 표시, dim 이후 즉시 사라짐
  const showCamera =
    step === "flight_and_dock" ||
    step === "rewind_at_dock";

  // 딤: dim_and_navigate = ON, brighten = OFF (fade out)
  const isDimmed = step === "dim_and_navigate";

  // 리와인드 반동
  const isRewind = step === "rewind_at_dock";

  return (
    <>
      {/* ── 1. Camera SVG (z-40, behind Sidebar z-50) ── */}
      <div className="fixed inset-0 z-[40] pointer-events-none perspective-[1200px] overflow-hidden">
        <div
          className="absolute top-1/2 left-1/2 w-[600px] h-[360px]"
          style={{
            transform: showCamera
              ? (isRewind ? "translate(calc(-50% + 2px), -50%) scale(1)" : "translate(-50%, -50%) scale(1)")
              : "translate(-50%, -50%) scale(0.8)",
            opacity: showCamera ? 1 : 0,
            transition: `all ${FILM_TRANSITION_TIMING.REWIND}ms ${FILM_TRANSITION_EASING}`,
          }}
        >
          <OpenFilmCameraIcon className="w-full h-full drop-shadow-2xl" />
        </div>
      </div>

      {/* ── 2. Dim Overlay (z-35, covers main content) ── */}
      <div
        className="fixed inset-0 z-[35] bg-[#1e1e1e] pointer-events-none"
        style={{
          opacity: isDimmed ? 0.7 : 0,
          transition: `opacity ${FILM_TRANSITION_TIMING.DIM_SETTLE}ms ease-out`,
        }}
      />
    </>
  );
}
