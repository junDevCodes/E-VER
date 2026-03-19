'use client';

import { FavoriteButton } from '@/components/ui/FavoriteButton';
import { GarmentPreview } from '@/components/ui/GarmentPreview';
import {
  isGarmentPending,
  isGarmentSelectable,
  type GarmentItem,
} from '@/lib/garmentCatalog';

interface GarmentSelectorCardProps {
  garment: GarmentItem;
  isSelected: boolean;
  isRetrying: boolean;
  isFavorite: boolean;
  isFavoritePending: boolean;
  favoriteDisabled: boolean;
  favoriteDisabledReason: string | null;
  onSelect: (garment: GarmentItem) => void;
  onRetry: (garmentId: string) => void;
  onToggleFavorite: (garmentId: string) => void;
}

function getStatusTone(isSelected: boolean): string {
  return isSelected ? 'bg-cyan-300 text-slate-950' : 'bg-white/10 text-slate-300';
}

function getPrimaryBadgeLabel(garment: GarmentItem, isSelected: boolean): string {
  if (isSelected && isGarmentSelectable(garment)) {
    return '선택됨';
  }

  switch (garment.pipelineStage) {
    case 'READY':
      return '준비됨';
    case 'RIGGING_FAILED':
      return '오류';
    case 'RIGGING_FALLBACK':
      return '준비됨';
    default:
      return '처리중';
  }
}

export function GarmentSelectorCard({
  garment,
  isSelected,
  isRetrying,
  isFavorite,
  isFavoritePending,
  favoriteDisabled,
  favoriteDisabledReason,
  onSelect,
  onRetry,
  onToggleFavorite,
}: GarmentSelectorCardProps) {
  const isSelectable = isGarmentSelectable(garment);
  const isPending = isGarmentPending(garment);
  const progressPercent = Math.round(garment.pipelineProgress * 100);

  return (
    <div
      className={`relative overflow-hidden rounded-3xl border transition-all ${
        isSelected
          ? 'border-cyan-300/70 bg-cyan-400/15 shadow-[0_16px_35px_rgba(56,189,248,0.18)]'
          : 'border-white/10 bg-white/5'
      }`}
    >
      <div className="absolute right-4 top-4 z-10">
        <FavoriteButton
          compact
          disabled={favoriteDisabled}
          disabledReason={favoriteDisabledReason}
          isFavorite={isFavorite}
          isPending={isFavoritePending}
          onClick={() => onToggleFavorite(garment.id)}
        />
      </div>

      <button
        data-testid={`garment-select-${garment.id}`}
        type="button"
        onClick={() => onSelect(garment)}
        disabled={!isSelectable}
        className={`w-full text-left transition-all ${
          isSelectable ? 'hover:bg-white/8' : 'cursor-not-allowed opacity-80'
        }`}
      >
        <div className="flex items-center gap-4 p-4 pr-16">
          <GarmentPreview garment={garment} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{garment.name}</p>
                <p className="mt-2 font-mono text-[11px] text-slate-400">ID {garment.id}</p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <span
                  className={`rounded-full px-2 py-1 font-mono text-[10px] uppercase tracking-[0.18em] ${getStatusTone(isSelected)}`}
                >
                  {getPrimaryBadgeLabel(garment, isSelected)}
                </span>
                {garment.pipelineStage === 'RIGGING_FALLBACK' ? (
                  <span className="rounded-full bg-amber-300/15 px-2 py-1 text-[10px] font-semibold text-amber-100">
                    미최적화
                  </span>
                ) : null}
              </div>
            </div>

            <p className="mt-2 text-xs text-slate-300/85">{garment.pipelineMessage}</p>
            <p className="mt-1 truncate text-xs text-slate-400/85">
              {garment.glbUrl || garment.meshUrl || garment.fallbackGlbUrl || '에셋 생성 대기 중'}
            </p>
          </div>
        </div>
      </button>

      {isPending ? (
        <div className="border-t border-white/10 px-4 pb-4 pt-3">
          <div className="flex items-center justify-between text-[11px] text-slate-300/85">
            <span>파이프라인 진행 상태</span>
            <span>{progressPercent}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[linear-gradient(90deg,#22d3ee,#38bdf8)] transition-[width] duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      ) : null}

      {garment.pipelineStage === 'RIGGING_FAILED' ? (
        <div className="border-t border-red-300/20 bg-red-400/10 px-4 pb-4 pt-3">
          <p className="text-xs text-red-100">리깅에 실패했습니다. 다시 시도해 주세요.</p>
          <button
            type="button"
            onClick={() => onRetry(garment.id)}
            disabled={isRetrying}
            className="mt-3 rounded-full border border-red-200/30 px-3 py-1 text-xs font-medium text-red-50 transition-colors hover:bg-red-200/10 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isRetrying ? '재시도 중...' : '재시도'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
