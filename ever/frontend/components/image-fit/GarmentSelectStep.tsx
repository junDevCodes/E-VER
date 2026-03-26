"use client";

import type { GarmentListItem } from "@/types/image-fit";

interface GarmentSelectStepProps {
  garments: GarmentListItem[];
  onSelect: (garment: GarmentListItem) => void;
}

export function GarmentSelectStep({ garments, onSelect }: GarmentSelectStepProps) {
  return (
    <div className="space-y-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
        1. 의류 선택
      </p>
      {garments.length === 0 ? (
        <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-8 text-center">
          <p className="text-[13px] text-neutral-400">등록된 의류가 없습니다.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {garments.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onSelect(g)}
              className="group rounded-xl border border-neutral-800 bg-neutral-900 p-4 text-left transition-colors hover:border-neutral-500"
            >
              {g.thumbnail_url ? (
                <img
                  src={g.thumbnail_url}
                  alt={g.name}
                  className="mb-2 h-32 w-full rounded-lg object-cover"
                />
              ) : (
                <div className="mb-2 flex h-32 items-center justify-center rounded-lg bg-neutral-900 text-[24px] text-neutral-700">
                  +
                </div>
              )}
              <p className="truncate text-[12px] font-medium">{g.name}</p>
              <p className="text-[10px] text-neutral-400">{g.category}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
