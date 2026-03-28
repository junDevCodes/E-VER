"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { LINKS } from "@/components/common/constants";
import { showcaseProducts } from "@/components/showcase/data";

const PREFETCH_ROUTES = Array.from(
  new Set([
    ...LINKS.map(({ href }) => href),
    "/auth/verified",
    "/docs/rest",
    "/fit-test",
    "/login",
    "/showcase",
    "/showcase/lab",
    "/signup",
    "/team/garments",
    "/team/garments/new",
    "/team/usage",
    "/vision-harness",
    ...showcaseProducts.flatMap(({ slug }) => [
      `/showcase/${slug}`,
      `/showcase/${slug}/fit`,
      `/showcase/${slug}/fit/side-hide`,
    ]),
  ]),
);

export default function GlobalRoutePrefetch() {
  const router = useRouter();

  useEffect(() => {
    const queue = [...PREFETCH_ROUTES];
    let cancelled = false;
    let idleHandle: number | null = null;
    let timeoutHandle: number | null = null;

    const flushQueue = (deadline?: IdleDeadline) => {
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

        void router.prefetch(href);
        processed += 1;
      }

      if (!cancelled && queue.length > 0) {
        schedule();
      }
    };

    const schedule = () => {
      if (cancelled) {
        return;
      }

      if (typeof window.requestIdleCallback === "function") {
        idleHandle = window.requestIdleCallback(flushQueue, { timeout: 1500 });
        return;
      }

      timeoutHandle = window.setTimeout(() => flushQueue(), 250);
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
