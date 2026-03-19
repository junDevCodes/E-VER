'use client';

import Link from 'next/link';

import { GarmentSelectorCard } from '@/components/ui/GarmentSelectorCard';
import { getFavoriteAvailability } from '@/lib/favoriteAvailability';
import type { GarmentItem } from '@/lib/garmentCatalog';

interface GarmentSelectorProps {
  onClose: () => void;
  garments: GarmentItem[];
  selectedId: string;
  isLoading: boolean;
  loadMessage: string | null;
  retryingIds: Record<string, boolean>;
  favoriteIds: Set<string>;
  favoritePendingIds: Record<string, boolean>;
  favoriteMessage: string | null;
  favoriteEnabled: boolean;
  favoriteReady: boolean;
  handleSelect: (garment: GarmentItem) => void;
  handleRetry: (garmentId: string) => Promise<void>;
  handleFavoriteToggle: (garmentId: string) => Promise<void>;
}

export function GarmentSelector({
  onClose,
  garments,
  selectedId,
  isLoading,
  loadMessage,
  retryingIds,
  favoriteIds,
  favoritePendingIds,
  favoriteMessage,
  favoriteEnabled,
  favoriteReady,
  handleSelect,
  handleRetry,
  handleFavoriteToggle,
}: GarmentSelectorProps) {
  return (
    <div className="flex h-full flex-col bg-[linear-gradient(180deg,rgba(10,15,24,0.96),rgba(6,10,18,0.9))] text-white">
      <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-cyan-200/80">
            Garment Library
          </p>
          <h2 className="mt-2 text-xl font-semibold">시착 의류 선택</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300/80">
            백엔드에서 최적화된 GLB를 불러오고, 준비되지 않은 의류는 파이프라인 상태를 표시합니다.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-400/16"
            href="/favorites"
          >
            즐겨찾기 {favoriteIds.size}
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/10 px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
          >
            닫기
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {isLoading ? (
          <div className="rounded-3xl border border-white/10 bg-white/5 px-4 py-6 text-center text-sm text-slate-300/85">
            의류 목록을 불러오는 중입니다...
          </div>
        ) : null}

        {loadMessage ? (
          <div className="rounded-2xl border border-amber-300/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
            {loadMessage}
          </div>
        ) : null}
        {favoriteMessage ? (
          <div className="rounded-2xl border border-rose-300/18 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
            {favoriteMessage}
          </div>
        ) : null}

        <div className="grid gap-3">
          {garments.map((garment) => {
            const favoriteAvailability = getFavoriteAvailability(
              garment,
              favoriteEnabled,
              favoriteReady,
            );

            return (
              <GarmentSelectorCard
                key={garment.id}
                favoriteDisabled={favoriteAvailability.disabled}
                favoriteDisabledReason={favoriteAvailability.message}
                garment={garment}
                isFavorite={favoriteIds.has(garment.id)}
                isFavoritePending={Boolean(favoritePendingIds[garment.id])}
                isSelected={selectedId === garment.id}
                isRetrying={Boolean(retryingIds[garment.id])}
                onToggleFavorite={handleFavoriteToggle}
                onSelect={handleSelect}
                onRetry={handleRetry}
              />
            );
          })}
        </div>

        {!isLoading && garments.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-slate-400">
            표시할 의류가 없습니다.
          </div>
        ) : null}
      </div>
    </div>
  );
}
