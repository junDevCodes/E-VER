"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { LINKS } from "@/components/common/constants";

// 홈 진입 시 AR/MediaPipe 경로까지 한꺼번에 프리페치하면
// 대용량 청크가 선로딩되어 첫 화면 체감이 무거워진다.
const PRIORITY_PREFETCH_ROUTES = ["/docs/sdk"];
const LIGHTWEIGHT_PREFETCH_ROUTES = Array.from(
  new Set([
    ...PRIORITY_PREFETCH_ROUTES,
    ...LINKS.map(({ href }) => href),
    "/auth/verified",
    "/login",
    "/showcase",
    "/signup",
  ]),
);

export default function GlobalRoutePrefetch() {
  const router = useRouter();

  useEffect(() => {
    const queue = LIGHTWEIGHT_PREFETCH_ROUTES.filter(
      (href) => !PRIORITY_PREFETCH_ROUTES.includes(href),
    );
    let cancelled = false;
    let idleHandle: number | null = null;
    let timeoutHandle: number | null = null;

    const flushQueue = (deadline?: IdleDeadline) => {
      idleHandle = null;
      timeoutHandle = null;
      let processed = 0;

      while (queue.length > 0) {
        if (deadline) {
          if (!deadline.didTimeout && deadline.timeRemaining() < 8) {
            break;
          }
        } else if (processed >= 3) {
          break;
        }

        const href = queue.shift();

        if (!href) {
          break;
        }

        router.prefetch(href);
        processed += 1;
      }

      if (!cancelled && queue.length > 0) {
        schedule();
      }
    };

    PRIORITY_PREFETCH_ROUTES.forEach((href) => {
      router.prefetch(href);
    });

    const schedule = () => {
      if (cancelled) {
        return;
      }

      if (typeof window.requestIdleCallback === "function") {
        idleHandle = window.requestIdleCallback(flushQueue, { timeout: 1500 });
      }

      timeoutHandle = window.setTimeout(() => flushQueue(), 200);
    };

    schedule();

    return () => {
      cancelled = true;

      if (idleHandle !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleHandle);
      }

      if (timeoutHandle !== null) {
        window.clearTimeout(timeoutHandle);
      }
    };
  }, [router]);

  return null;
}
