"use client";

import AvatarPresetPanel from "@/components/home/AvatarPresetPanel";
import { Suspense } from "react";
import { Leva } from "leva";
import WebcamBackground from "@/components/home/WebcamBackground";
import VirtualFittingScene from "@/components/home/VirtualFittingScene";
import ClothingList from "@/components/home/ClothingList";
import { useAppStore } from "@/lib/ar/store";

export default function Home() {
  const debugMode = useAppStore((s) => s.debugMode);
  const toggleDebug = useAppStore((s) => s.toggleDebug);

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#06090d]">
      <WebcamBackground />
      <Suspense>
        <VirtualFittingScene />
      </Suspense>
      <div className="pointer-events-none absolute inset-0 z-20 bg-[radial-gradient(circle_at_top,rgba(163,230,53,0.18),transparent_35%),radial-gradient(circle_at_bottom_right,rgba(34,197,94,0.16),transparent_28%)]" />
      <AvatarPresetPanel />

      {/* UI 오버레이: main 영역(Sidebar 오른쪽) 안에서 표시 */}
      <div className="relative z-10 h-full w-full pointer-events-none">
        {/* 의류 리스트 */}
        <div className="pointer-events-auto">
          <ClothingList />
        </div>

        {/* 디버그 토글 버튼 */}
        <button
          type="button"
          onClick={toggleDebug}
          className={`pointer-events-auto absolute right-4 top-4 z-[100] rounded-full px-3 py-1.5 font-mono text-[10px] tracking-widest shadow-lg transition-colors ${
            debugMode
              ? "bg-amber-400 text-black"
              : "bg-black/30 text-white/70 hover:bg-black/50 backdrop-blur-sm border border-white/10"
          }`}
        >
          DEBUG
        </button>

        {/* Leva 물리 파라미터 패널 */}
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
