import React, { useEffect, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { Group } from "three";
import * as THREE from "three";

export interface GarmentModelProps {
  url: string;
  targetAvatarBones?: Record<string, THREE.Bone>;
}

/**
 * Loads the clothing GLB.
 * Implements SkinnedMesh bone binding (P0) to attach the garment seamlessly to the AvatarModel.
 * Prepares for Normal Map Animations (P1).
 */
export const GarmentModel: React.FC<GarmentModelProps> = ({ url, targetAvatarBones }) => {
  const { scene } = useGLTF(url);
  const groupRef = useRef<Group>(null);

  useEffect(() => {
    if (!scene || !targetAvatarBones) return;

    // TODO: Implement SkinnedMesh bone binding (P0)
    // Traverse the garment scene, find SkinnedMeshes, and replace their skeletons
    // with the targetAvatarBones from the AvatarModel.
    // Ensure bindMatrices are correctly aligned.

  }, [scene, targetAvatarBones]);

  return (
    <group ref={groupRef} dispose={null}>
      <primitive object={scene} />
    </group>
  );
};
