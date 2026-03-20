import React, { useEffect, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { Group } from "three";
import * as THREE from "three";

export interface AvatarModelProps {
  url: string;
  onBonesReady?: (bones: Record<string, THREE.Bone>) => void;
}

/**
 * Loads and renders the user's 3D avatar (GLB/VRM).
 * Exposes structured bone references for the pose mapping pipeline.
 */
export const AvatarModel: React.FC<AvatarModelProps> = ({ url, onBonesReady }) => {
  const { scene } = useGLTF(url);
  const groupRef = useRef<Group>(null);

  useEffect(() => {
    if (!scene || !onBonesReady) return;

    // Traverse the scene to find and map specific bones (e.g., hips, spine, etc.)
    const boneMap: Record<string, THREE.Bone> = {};
    scene.traverse((child) => {
      // In a real scenario, map by name or by specific VRM/GLB bone conventions
      if ((child as any).isBone) {
        boneMap[child.name] = child as THREE.Bone;
      }
    });

    onBonesReady(boneMap);
  }, [scene, onBonesReady]);

  return (
    <group ref={groupRef} dispose={null}>
      <primitive object={scene} />
    </group>
  );
};
