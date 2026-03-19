import type { GarmentItem } from '@/lib/garmentCatalog';

interface GarmentPreviewProps {
  garment: Pick<GarmentItem, 'name' | 'thumbnail'>;
}

export function GarmentPreview({ garment }: GarmentPreviewProps) {
  if (garment.thumbnail) {
    return (
      <div
        aria-label={`${garment.name} 미리보기`}
        className="h-16 w-16 rounded-2xl border border-white/10 bg-slate-950/40 bg-cover bg-center"
        style={{ backgroundImage: `url(${garment.thumbnail})` }}
      />
    );
  }

  return (
    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_top,#38bdf8,transparent_55%),linear-gradient(180deg,rgba(15,23,42,0.95),rgba(15,23,42,0.55))] font-mono text-xs uppercase tracking-[0.24em] text-cyan-100">
      GLB
    </div>
  );
}
