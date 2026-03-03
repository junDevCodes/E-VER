import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { VRM } from "@pixiv/three-vrm";
import * as THREE from "three";
import { useVRM } from "../../hooks/useVRM";
import { useBoneMapping } from "../../hooks/useBoneMapping";
import { useARStore } from "../../stores/arStore";
import type { PoseEstimationResult } from "../../hooks/usePoseEstimation";

interface VRMAvatarProps {
  vrmUrl: string;
  poseResultRef: React.MutableRefObject<PoseEstimationResult | null>;
}

export function VRMAvatar({ vrmUrl, poseResultRef }: VRMAvatarProps) {
  const showSkeleton = useARStore((s) => s.showSkeleton);

  const { vrm, loading, error } = useVRM(vrmUrl);
  const { updateBones } = useBoneMapping();
  const groupRef = useRef<THREE.Group>(null);
  const vrmRef = useRef<VRM | null>(null);

  // Add VRM scene to group when loaded
  useEffect(() => {
    const group = groupRef.current;
    if (!group || !vrm) return;

    // Remove previous VRM scene
    if (vrmRef.current) {
      group.remove(vrmRef.current.scene);
    }

    group.add(vrm.scene);
    vrmRef.current = vrm;

    // Toggle skeleton visibility for debugging
    if (showSkeleton) {
      vrm.scene.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.visible = true;
          child.material = new THREE.MeshBasicMaterial({
            wireframe: true,
            color: 0x00ff00,
          });
        }
      });
    }

    return () => {
      group.remove(vrm.scene);
    };
  }, [vrm, showSkeleton]);

  // Per-frame: read pose from shared ref → update bones
  useFrame(() => {
    if (!vrm) return;

    const result = poseResultRef.current;
    if (result) {
      updateBones(vrm, result.landmarks, result.worldLandmarks);
    }
  });

  if (loading) return null;

  if (error) {
    return null;
  }

  return <group ref={groupRef} />;
}
