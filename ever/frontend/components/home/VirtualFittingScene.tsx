"use client";

import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { useEverStore } from "@/sdk/src/store/useEverStore";
import World from "@/scene/World";

export default function VirtualFittingScene() {
  const activeGarmentUrl = useEverStore((state) => state.activeGarmentUrl);

  return (
    <div className="absolute inset-0 w-full h-full z-10 pointer-events-none">
      <Canvas className="pointer-events-auto">
        <Suspense fallback={null}>
          <World />
        </Suspense>
      </Canvas>

      {!activeGarmentUrl ? (
        <div className="pointer-events-none absolute left-4 top-20 max-w-xs rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white/70 backdrop-blur-md">
          백엔드에서 불러온 의류를 선택하면 여기서 3D 미리보기를 시도합니다.
        </div>
      ) : null}
    </div>
  );
}
