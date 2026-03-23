import Image from "next/image";
import { useEverGeneration, useEverStore } from "@ssafy-mhk/e-ver";
import { useState } from "react";

type GarmentItem = {
  id: string;
  name: string;
  category: string;
  material: string | null;
  price: number | string | null;
  thumbnail_url: string | null;
  model_url: string | null;
  asset_status: string;
  is_active: boolean;
};

type GarmentListResponse = {
  items: GarmentItem[];
  total: number;
  page: number;
  size: number;
};

const FALLBACK_THUMBNAILS = [
  "/images/cloth1.png",
  "/images/cloth2.png",
  "/images/cloth3.png",
];

const STATUS_LABELS: Record<string, string> = {
  uploaded: "업로드 완료",
  trellis_pending: "3D 생성 대기",
  trellis_complete: "기본 메쉬 준비",
  rigging_pending: "리깅 대기",
  rigging_in_progress: "리깅 진행 중",
  rigging_complete: "리깅 완료",
  rigging_failed: "리깅 실패",
  rigging_fallback: "폴백 메쉬 사용",
  ready: "미리보기 가능",
};

function normalizeAssetUrl(assetUrl: string | null): string | null {
  if (!assetUrl) {
    return null;
  }

  if (
    assetUrl.startsWith("/") ||
    assetUrl.startsWith("http://") ||
    assetUrl.startsWith("https://")
  ) {
    return assetUrl;
  }

  return `/${assetUrl}`;
}

function formatPrice(price: number | string | null): string {
  if (price === null || price === undefined || price === "") {
    return "가격 미정";
  }

  const numericPrice =
    typeof price === "number" ? price : Number.parseFloat(String(price));
  if (Number.isNaN(numericPrice)) {
    return "가격 미정";
  }

  return `${new Intl.NumberFormat("ko-KR").format(numericPrice)}원`;
}

export default function ClothingList() {
  const { createGarment, status, error } = useEverGeneration();
  const { setActiveGarmentUrl } = useEverStore();
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const handleSelect = async (item: ClothingItem) => {
    setLoadingId(item.id);
    try {
      // In a real app, these would come from an upload form.
      // Here we fetch the local image to simulate a file upload.
      const response = await fetch(item.imageSrc);
      const blob = await response.blob();

      const url = await createGarment(
        {
          name: `${item.texture} Clothing`,
          category: "top", // Default for demo
        },
        blob,
        undefined, // Back image optional
        { chest_cm: item.size === "XL" ? 110 : 100 } // Example dimension
      );

      setActiveGarmentUrl(url);
    } catch (err) {
      console.error("Garment generation failed:", err);
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="absolute top-1/2 right-20 -translate-y-1/2 z-20 flex flex-col gap-4">
      {status !== "idle" && (
        <div className="bg-black/60 backdrop-blur-md text-white px-4 py-2 rounded-lg text-sm self-end">
          {status === "uploading" ? "Uploading... ⬆️" :
           status === "processing" ? "Generating 3D... ⏳" :
           status === "ready" ? "Garment Ready! ✨" :
           status === "error" ? `Error: ${error} ❌` : ""}
        </div>
      )}
      
      {DUMMY_CLOTHES.map((item) => (
        <div 
          key={item.id} 
          onClick={() => handleSelect(item)}
          className={`flex items-center justify-end gap-4 bg-black/20 backdrop-blur-sm p-4 rounded-xl cursor-pointer hover:bg-black/40 transition border ${loadingId === item.id ? "border-primary" : "border-transparent"}`}
        >
          <div className="flex flex-col text-white font-pretendard text-right">
            <span className="text-lg font-medium">size: {item.size}</span>
            <span className="text-lg font-medium">texture: {item.texture}</span>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <div className="flex flex-col gap-3">
              {items.map((item, index) => {
                const thumbnailSrc =
                  normalizeAssetUrl(item.thumbnail_url) ??
                  FALLBACK_THUMBNAILS[index % FALLBACK_THUMBNAILS.length];
                const isSelected = item.id === selectedId;
                const isPreviewing =
                  isSelected &&
                  normalizeAssetUrl(item.model_url) === activeGarmentUrl;

                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => void activateGarment(item)}
                    className={`flex items-center gap-4 rounded-2xl border p-4 text-left transition ${
                      isSelected
                        ? "border-lime-300/70 bg-lime-300/15 text-white"
                        : "border-white/10 bg-white/5 text-white/90 hover:bg-white/10"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-base font-semibold">
                          {item.name}
                        </p>
                        {checkingId === item.id ? (
                          <span className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-medium text-white/70">
                            확인 중
                          </span>
                        ) : null}
                        {isPreviewing ? (
                          <span className="rounded-full bg-lime-300/20 px-2 py-1 text-[10px] font-medium text-lime-100">
                            씬 반영됨
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm text-white/60">
                        {item.category} · {item.material ?? "소재 정보 없음"}
                      </p>
                      <p className="mt-1 text-sm text-white/75">
                        {formatPrice(item.price)}
                      </p>
                      <p className="mt-2 text-xs text-white/50">
                        {STATUS_LABELS[item.asset_status] ?? item.asset_status}
                      </p>
                    </div>

                    <div className="h-20 w-20 overflow-hidden rounded-2xl border border-white/10 bg-white/90 shadow-inner shadow-black/10">
                      <img
                        src={thumbnailSrc}
                        alt={item.name}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-white/10 px-5 py-4 text-sm text-white/70">
        {selectedItem ? (
          <p>
            선택 중: <span className="font-medium text-white">{selectedItem.name}</span>
          </p>
        ) : (
          <p>선택된 의류가 없습니다.</p>
        )}
        {previewMessage ? (
          <p className="mt-1 text-xs leading-5 text-amber-100/80">
            {previewMessage}
          </p>
        ) : (
          <p className="mt-1 text-xs leading-5 text-white/45">
            준비된 GLB가 있으면 카드 선택만으로 3D 씬에 연결됩니다.
          </p>
        )}
      </div>
    </aside>
  );
}
