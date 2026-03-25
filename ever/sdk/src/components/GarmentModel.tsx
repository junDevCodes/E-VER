import React, { useEffect, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { Group, SkinnedMesh, Skeleton } from "three";
import * as THREE from "three";
import { useEver } from "./EverProvider";

export interface GarmentModelProps {
  url: string | null;
  targetAvatarBones?: Record<string, THREE.Bone>;
}

/**
 * Loads the clothing GLB and binds its SkinnedMeshes to the target avatar's bones.
 */
export const GarmentModel: React.FC<GarmentModelProps> = ({ url, targetAvatarBones: manualBones }) => {
  if (!url) return null;
  return <GarmentInternal url={url} targetAvatarBones={manualBones} />;
};

function isSkinnedMeshObject(child: THREE.Object3D): child is SkinnedMesh {
  return "isSkinnedMesh" in child && child.isSkinnedMesh === true;
}

const GarmentInternal: React.FC<GarmentModelProps & { url: string }> = ({ url, targetAvatarBones: manualBones }) => {
  const { scene } = useGLTF(url);
  const groupRef = useRef<Group>(null);
  const { avatarBones: contextBones } = useEver();

  const activeBones = manualBones || contextBones;

  useEffect(() => {
    if (!scene || !activeBones) return;

    // P0: SkinnedMesh bone binding
    scene.traverse((child) => {
      if (isSkinnedMeshObject(child)) {
        const skinnedMesh = child;
        const newBones: THREE.Bone[] = [];

        // Match garment's bone names to avatar's bones
        skinnedMesh.skeleton.bones.forEach((bone) => {
          if (activeBones[bone.name]) {
            newBones.push(activeBones[bone.name]);
          } else {
            newBones.push(bone); // Fallback to original if not found
          }
        });

        skinnedMesh.bind(new Skeleton(newBones), skinnedMesh.bindMatrix);
      }
    });
  }, [scene, activeBones]);

  return (
    <group ref={groupRef} dispose={null}>
      <primitive object={scene} />
    </group>
  );
};
