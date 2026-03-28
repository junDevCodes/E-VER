'use client';

import Link from 'next/link';

import { FavoriteButton } from '@/components/ar/ui/FavoriteButton';
import { GarmentPreview } from '@/components/ar/ui/GarmentPreview';
import type { FavoriteGarmentEntry } from '@/lib/ar/favoriteCatalog';

interface FavoriteGarmentCardProps {
  entry: FavoriteGarmentEntry;
  isPending: boolean;
  onRemove: (garmentId: string) => void;
}

function formatFavoriteDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '방금 저장됨';
  }

  return new Intl.DateTimeFormat('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatStageLabel(stage: string): string {
  switch (stage) {
    case 'READY':
      return '바로 시착 가능';
    case 'RIGGING_FALLBACK':
      return '폴백 에셋 사용';
    case 'RIGGING_FAILED':
      return '에셋 점검 필요';
    default:
      return '처리 상태 확인';
  }
}

export function FavoriteGarmentCard({
  entry,
  isPending,
  onRemove,
}: FavoriteGarmentCardProps) {
  return (
    <article className="rounded-[28px] border border-white/10 bg-white/6 p-5 shadow-[0_20px_60px_rgba(2,6,23,0.32)] backdrop-blur-xl">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 gap-4">
          <GarmentPreview garment={entry.garment} />
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.26em] text-cyan-200/78">
              {formatStageLabel(entry.garment.pipelineStage)}
            </p>
            <h2 className="mt-2 truncate text-xl font-semibold text-white">
              {entry.garment.name}
            </h2>
            <p className="mt-2 text-base leading-6 text-slate-300/82">
              {entry.garment.description ?? '설명이 아직 등록되지 않은 상품입니다.'}
            </p>
            <p className="mt-3 text-xs text-slate-400">
              즐겨찾기 등록: {formatFavoriteDate(entry.favoritedAt)}
            </p>
          </div>
        </div>

        <FavoriteButton
          compact
          isFavorite
          isPending={isPending}
          label="즐겨찾기 제거"
          onClick={() => onRemove(entry.garment.id)}
        />
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <Link
          className="inline-flex items-center rounded-full bg-cyan-400 px-4 py-2 text-base font-semibold text-slate-950 transition hover:bg-cyan-300"
          href={`/?garmentId=${encodeURIComponent(entry.garment.id)}`}
        >
          시착 화면으로 이동
        </Link>
        <span className="inline-flex items-center rounded-full border border-white/10 px-4 py-2 text-base text-slate-300">
          {entry.garment.pipelineMessage}
        </span>
      </div>
    </article>
  );
}
