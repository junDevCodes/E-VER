"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import { DEFAULT_GARMENT_ASSET } from "@/lib/ar/garmentAssetCatalog";
import { useStoreBridge } from "@/lib/ar/storeBridge";
import { useEverStore } from "@ssafy-mhk/e-ver";

const ARScene = dynamic(
  () =>
    import("@/components/ar/scene/ARScene").then((mod) => ({
      default: mod.ARScene,
    })),
  { ssr: false },
);

interface VirtualFittingSceneProps {
  garmentUrlOverride?: string | null;
  enabled?: boolean;
  enableBackgroundMeasurement?: boolean;
  showMeasurementPanel?: boolean;
  className?: string;
}

export default function VirtualFittingScene({
  garmentUrlOverride = null,
  enabled = true,
  enableBackgroundMeasurement = false,
  showMeasurementPanel = false,
  className,
}: VirtualFittingSceneProps) {
  const activeGarmentUrl = useEverStore((state) => state.activeGarmentUrl);
  const resolvedGarmentUrl = garmentUrlOverride ?? activeGarmentUrl;
  const rootClassName = [
    "h-full w-full pointer-events-none",
    className ?? "absolute inset-0",
  ].join(" ");

  useStoreBridge(resolvedGarmentUrl, DEFAULT_GARMENT_ASSET.modelUrl);

  return (
    <div className={rootClassName}>
      <div className="h-full w-full pointer-events-auto">
        <Suspense fallback={null}>
          <ARScene
            enabled={enabled}
            enableBackgroundMeasurement={enableBackgroundMeasurement}
            showMeasurementPanel={showMeasurementPanel}
          />
        </Suspense>
      </div>
    </div>
  );
}
