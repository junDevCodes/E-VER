"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import { useAppStore } from "@/lib/ar/store";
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const activeGarmentUrl = useEverStore((state: any) => state.activeGarmentUrl) as string | null;

  // ClothingList에서 선택한 garment URL → AR store로 동기화
  useStoreBridge(activeGarmentUrl);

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
