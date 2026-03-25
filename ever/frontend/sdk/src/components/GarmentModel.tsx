"use client";

import { useGLTF } from "@react-three/drei";

export interface GarmentModelProps {
  url: string | null;
}

export function GarmentModel({ url }: GarmentModelProps) {
  if (!url) {
    return null;
  }

  return <GarmentModelPrimitive url={url} />;
}

function GarmentModelPrimitive({ url }: { url: string }) {
  const { scene } = useGLTF(url);

  return <primitive object={scene} />;
}
