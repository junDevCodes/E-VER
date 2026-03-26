import React, { useEffect, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { Group } from "three";
import * as THREE from "three";
import { useEver } from "./ever-context";

export interface AvatarModelProps {
  url: string | null;
  onBonesReady?: (bones: Record<string, THREE.Bone>) => void;
}

/**
 * Loads and renders the user's 3D avatar (GLB/VRM).
 * Automatically registers bone references to the EverProvider for the pose mapping pipeline.
 */
export const AvatarModel: React.FC<AvatarModelProps> = ({
  url,
  onBonesReady,
}) => {
  if (!url) return null;
  return <AvatarInternal url={url} onBonesReady={onBonesReady} />;
};

function isBoneObject(child: THREE.Object3D): child is THREE.Bone {
  return "isBone" in child && child.isBone === true;
}

const AvatarInternal: React.FC<AvatarModelProps & { url: string }> = ({ url, onBonesReady }) => {
  const { scene } = useGLTF(url);
  const groupRef = useRef<Group>(null);
  const { setAvatarBones } = useEver();

  useEffect(() => {
    if (!scene) return;

    const boneMap: Record<string, THREE.Bone> = {};
    scene.traverse((child) => {
      if (isBoneObject(child)) {
        boneMap[child.name] = child;
      }
    });

    setAvatarBones(boneMap);
    if (onBonesReady) onBonesReady(boneMap);

    return () => setAvatarBones(null);
  }, [scene, onBonesReady, setAvatarBones]);

  return (
    <group ref={groupRef} dispose={null}>
      <primitive object={scene} />
    </group>
  );
};
