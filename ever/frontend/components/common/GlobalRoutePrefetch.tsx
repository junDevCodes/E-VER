"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { LINKS } from "@/components/common/constants";
import { showcaseProducts } from "@/components/showcase/data";

const PRIORITY_ROUTES = Array.from(
  new Set([
    ...LINKS.map(({ href }) => href),
    "/auth/verified",
    "/docs/rest",
    "/fit-test",
    "/login",
    "/showcase",
    "/signup",
    "/team",
    "/team/garments",
    "/team/garments/new",
    "/team/usage",
    "/vision-harness",
  ]),
);

const BACKGROUND_ROUTES = Array.from(
  new Set([
    "/showcase/lab",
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
    const prefetched = new Set<string>();
    const queue = [...BACKGROUND_ROUTES];
    let cancelled = false;
    let idleHandle: number | null = null;
    let timeoutHandle: number | null = null;

    const prefetchRoute = (href: string) => {
      if (cancelled || prefetched.has(href)) {
        return;
      }

      prefetched.add(href);
      router.prefetch(href);
    };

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

        prefetchRoute(href);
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
      }

      timeoutHandle = window.setTimeout(() => flushQueue(), 200);
    };

    for (const href of PRIORITY_ROUTES) {
      prefetchRoute(href);
    }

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
