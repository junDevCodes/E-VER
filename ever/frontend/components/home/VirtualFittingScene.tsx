"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";

const ARScene = dynamic(
  () =>
    import("@/components/ar/scene/ARScene").then((mod) => ({
      default: mod.ARScene,
    })),
  { ssr: false },
);

export default function VirtualFittingScene() {
  return (
    <div className="absolute inset-0 w-full h-full z-10 pointer-events-none">
      <div className="pointer-events-auto w-full h-full">
        <Suspense fallback={null}>
          <ARScene />
        </Suspense>
      </div>
    </div>
  );
}
