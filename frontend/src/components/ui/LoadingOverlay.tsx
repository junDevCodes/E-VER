'use client';

interface LoadingOverlayProps {
  message?: string;
}

export function LoadingOverlay({
  message = '장면을 준비하고 있습니다...',
}: LoadingOverlayProps) {
  return (
    <div className="flex h-screen w-full items-center justify-center overflow-hidden bg-[#05070c] text-white">
      <div className="relative flex flex-col items-center gap-5">
        <div className="absolute inset-0 -z-10 rounded-full bg-cyan-500/15 blur-3xl" />
        <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-white/5 backdrop-blur-xl">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-cyan-300/80 border-t-transparent" />
        </div>
        <div className="space-y-2 text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-cyan-200/80">
            AR Prototype
          </p>
          <p className="text-sm text-slate-200/85">{message}</p>
        </div>
      </div>
    </div>
  );
}
