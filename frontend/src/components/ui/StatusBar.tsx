'use client';

import { useAppStore } from '@/lib/store';

interface StatusBarProps {
  webcamReady: boolean;
  garmentLoaded: boolean;
  debugMode: boolean;
}

export function StatusBar({
  webcamReady,
  garmentLoaded,
  debugMode,
}: StatusBarProps) {
  const toggleDebug = useAppStore((state) => state.toggleDebug);

  return (
    <div data-testid="status-bar" className="absolute inset-x-0 top-0 z-20 px-4 pt-4 sm:px-6 sm:pt-6">
      <div className="flex items-center justify-between gap-3 rounded-full border border-white/10 bg-black/35 px-3 py-2 backdrop-blur-xl shadow-[0_18px_40px_rgba(5,7,12,0.35)]">
        <div className="flex items-center gap-2">
          <Badge active={webcamReady} label="CAM" testId="status-cam" />
          <Badge active={garmentLoaded} label="3D" testId="status-3d" />
        </div>

        <div className="hidden min-w-0 text-center sm:block">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-cyan-200/75">
            Live Session
          </p>
          <h1 className="truncate text-sm font-semibold tracking-[0.08em] text-white">
            AR Virtual Try-On
          </h1>
        </div>

        <button
          type="button"
          onClick={toggleDebug}
          className={`rounded-full px-3 py-1.5 font-mono text-xs tracking-[0.2em] transition-colors ${
            debugMode
              ? 'bg-amber-300 text-slate-950'
              : 'bg-white/10 text-slate-200 hover:bg-white/15'
          }`}
        >
          DEBUG
        </button>
      </div>
    </div>
  );
}

function Badge({ active, label, testId }: { active: boolean; label: string; testId: string }) {
  return (
    <span
      data-testid={testId}
      data-state={active ? 'ready' : 'pending'}
      className={`rounded-full border px-3 py-1 font-mono text-[11px] tracking-[0.18em] ${
        active
          ? 'border-emerald-300/40 bg-emerald-400/80 text-white'
          : 'border-rose-300/30 bg-rose-500/75 text-white'
      }`}
    >
      {label}
    </span>
  );
}
