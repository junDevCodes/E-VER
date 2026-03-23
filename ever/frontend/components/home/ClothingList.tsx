"use client";

import Image from "next/image";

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
  return (
    <div className="absolute top-1/2 right-20 -translate-y-1/2 z-20 flex flex-col gap-4">
      {DUMMY_CLOTHES.map((item) => (
        <div key={item.id} className="flex items-center justify-end gap-4 bg-black/20 backdrop-blur-sm p-4 rounded-xl cursor-pointer hover:bg-black/40 transition">
          <div className="flex flex-col text-white font-pretendard text-right">
            <span className="text-lg font-medium">size: {item.size}</span>
            <span className="text-lg font-medium">texture: {item.texture}</span>
          </div>
          <div className="w-20 h-20 relative bg-white rounded-lg overflow-hidden shrink-0">
            <Image
              src={item.imageSrc}
              alt={`${item.texture} clothing`}
              fill
              sizes="80px"
              className="object-cover"
            />
          </div>
        </div>
      ))}
    </div>
  );
}
