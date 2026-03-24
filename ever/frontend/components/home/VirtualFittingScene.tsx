"use client";

import {
  EverCanvas,
  AvatarModel,
  GarmentModel,
  useEverStore,
} from "@ssafy-mhk/e-ver";

export default function VirtualFittingScene() {
  const { activeAvatarUrl, activeGarmentUrl } = useEverStore();

  return (
    <div className="absolute inset-0 pointer-events-none z-10 transition-opacity duration-700">
      <EverCanvas>
        {/* 아바타 렌더링 */}
        <AvatarModel url={activeAvatarUrl} />

        {/* 의류 렌더링 (리깅 바인딩 포함) */}
        <GarmentModel url={activeGarmentUrl} />
      </EverCanvas>
    </div>
  );
}
