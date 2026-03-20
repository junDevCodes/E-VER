import Image from "next/image";
import { useEverGeneration, useEverStore } from "@ssafy-mhk/e-ver";
import { useState } from "react";

type ClothingItem = {
  id: string;
  size: string;
  texture: string;
  imageSrc: string;
};

const DUMMY_CLOTHES: ClothingItem[] = [
  { id: "1", size: "L", texture: "털", imageSrc: "/images/cloth1.png" },
  { id: "2", size: "XL", texture: "나일론", imageSrc: "/images/cloth2.png" },
  { id: "3", size: "XL", texture: "면", imageSrc: "/images/cloth3.png" },
];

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
          <div className="w-20 h-20 relative bg-white rounded-lg overflow-hidden shrink-0">
            <Image
              src={item.imageSrc}
              alt={`${item.texture} clothing`}
              fill
              className="object-cover"
            />
          </div>
        </div>
      ))}
    </div>
  );
}
