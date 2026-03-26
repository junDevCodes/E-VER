"use client";

import { Suspense } from "react";
import { Leva } from "leva";
import AvatarPresetPanel from "@/components/home/AvatarPresetPanel";
import ClothingList from "@/components/home/ClothingList";
import VirtualFittingScene from "@/components/home/VirtualFittingScene";
import { useAppStore } from "@/lib/ar/store";

export default function Home() {
  const debugMode = useAppStore((state) => state.debugMode);
  const toggleDebug = useAppStore((state) => state.toggleDebug);

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#06090d]">
      <Suspense fallback={null}>
        <VirtualFittingScene />
      </Suspense>
      <div className="pointer-events-none absolute inset-0 z-20 bg-[radial-gradient(circle_at_top,rgba(163,230,53,0.18),transparent_35%),radial-gradient(circle_at_bottom_right,rgba(34,197,94,0.16),transparent_28%)]" />
      <AvatarPresetPanel />

      <div className="relative z-10 h-full w-full pointer-events-none">
        <div className="pointer-events-auto">
          <ClothingList />
        </div>

        <button
          type="button"
          onClick={toggleDebug}
          className={`pointer-events-auto absolute right-4 top-4 z-[100] rounded-full px-3 py-1.5 font-mono text-[10px] tracking-widest shadow-lg transition-colors ${
            debugMode
              ? "bg-amber-400 text-black"
              : "border border-white/10 bg-black/30 text-white/70 backdrop-blur-sm hover:bg-black/50"
          }`}
        >
          DEBUG
        </button>

        <div className="pointer-events-auto absolute right-16 top-4 z-[90]">
          <Leva
            hidden={!debugMode}
            collapsed
            titleBar={{ title: "가상 피팅 디버그" }}
          />
        </div>
      </div>
    </div>
  );
}
