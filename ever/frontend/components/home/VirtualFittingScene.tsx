"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import { useStoreBridge } from "@/lib/ar/storeBridge";
import { useEverStore } from "@/sdk/src/store/useEverStore";

const ARScene = dynamic(
  () =>
    import("@/components/ar/scene/ARScene").then((mod) => ({
      default: mod.ARScene,
    })),
  { ssr: false },
);

export default function VirtualFittingScene() {
  const { activeAvatarUrl, activeGarmentUrl } = useEverStore();
  useStoreBridge(activeGarmentUrl);

  return (
    <div className="absolute inset-0 z-10 h-full w-full pointer-events-none">
      <div className="h-full w-full pointer-events-auto">
        <Suspense fallback={null}>
          <ARScene bodyPresetUrlOverride={activeAvatarUrl} />
        </Suspense>
      </div>
    </div>
  );
}
