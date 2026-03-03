import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useGarmentBinding } from "../../hooks/useGarmentBinding";
import { useVRM } from "../../hooks/useVRM";
import { useARStore } from "../../stores/arStore";
import type { PoseEstimationResult } from "../../hooks/usePoseEstimation";

interface GarmentModelProps {
  glbUrl: string;
  poseResultRef: React.MutableRefObject<PoseEstimationResult | null>;
}

/**
 * Loads and renders a rigged garment GLB, bound to the VRM skeleton.
 * The garment deforms along with the VRM avatar's bones.
 * Only renders when a VRM URL is set in the store.
 */
export function GarmentModel({ glbUrl, poseResultRef: _poseResultRef }: GarmentModelProps) {
  const vrmUrl = useARStore((s) => s.vrmUrl);
  const { vrm } = useVRM(vrmUrl);
  const { garmentScene, loading, error } = useGarmentBinding(glbUrl, vrm);
  const groupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    const group = groupRef.current;
    if (!group || !garmentScene) return;

    // Clear previous garment
    while (group.children.length > 0) {
      group.remove(group.children[0]!);
    }

    group.add(garmentScene);

    return () => {
      group.remove(garmentScene);
    };
  }, [garmentScene]);

  if (loading || error) return null;

  return <group ref={groupRef} />;
}
