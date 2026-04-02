"use client";

import dynamic from "next/dynamic";
import { Suspense, useMemo } from "react";
import {
  DEFAULT_GARMENT_ASSET,
  resolveGarmentAsset,
} from "@/lib/ar/garmentAssetCatalog";
import { useStoreBridge } from "@/lib/ar/storeBridge";

const ARScene = dynamic(
  () =>
    import("@/components/ar/scene/ARScene").then((mod) => ({
      default: mod.ARScene,
    })),
  { ssr: false },
);

interface VirtualFittingSceneProps {
  garmentUrlOverride?: string | null;
  garmentSlugOverride?: string | null;
  enabled?: boolean;
  enableBackgroundMeasurement?: boolean;
  showMeasurementPanel?: boolean;
  className?: string;
}

export default function VirtualFittingScene({
  garmentUrlOverride = null,
  garmentSlugOverride = null,
  enabled = true,
  enableBackgroundMeasurement = false,
  showMeasurementPanel = false,
  className,
}: VirtualFittingSceneProps) {
  const garmentAsset = useMemo(
    () =>
      garmentSlugOverride ? resolveGarmentAsset(garmentSlugOverride) : null,
    [garmentSlugOverride],
  );
  const rootClassName = [
    "h-full w-full pointer-events-none",
    className ?? "absolute inset-0",
  ].join(" ");

  useStoreBridge(garmentAsset, garmentUrlOverride, DEFAULT_GARMENT_ASSET);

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
