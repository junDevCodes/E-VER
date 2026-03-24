"use client";

import AvatarPresetPanel from "@/components/home/AvatarPresetPanel";
import WebcamBackground from "@/components/home/WebcamBackground";
import VirtualFittingScene from "@/components/home/VirtualFittingScene";
import ClothingList from "@/components/home/ClothingList";

export default function Home() {
  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#06090d]">
      <WebcamBackground />
      <VirtualFittingScene />
      <div className="pointer-events-none absolute inset-0 z-20 bg-[radial-gradient(circle_at_top,rgba(163,230,53,0.18),transparent_35%),radial-gradient(circle_at_bottom_right,rgba(34,197,94,0.16),transparent_28%)]" />
      <AvatarPresetPanel />
      <ClothingList />
    </div>
  );
}
