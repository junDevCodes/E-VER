import { useEffect } from "react";
import { detectGpu } from "../lib/gpuDetect";
import { useARStore } from "../stores/arStore";

/**
 * Detects GPU tier on mount and stores it in the AR store.
 * Used for adaptive quality settings.
 */
export function useGpuTier(): void {
  const setGpuTier = useARStore((s) => s.setGpuTier);

  useEffect(() => {
    const info = detectGpu();
    setGpuTier(info.tier);
  }, [setGpuTier]);
}
