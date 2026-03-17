"use client";

import { Canvas } from "@react-three/fiber";
import World from "@/scene/World";

export default function VirtualFittingScene() {
  return (
    <div className="absolute inset-0 w-full h-full z-10 pointer-events-none">
      {/* Three.js Canvas */}
      <Canvas className="pointer-events-auto">
        <World />
      </Canvas>
    </div>
  );
}
