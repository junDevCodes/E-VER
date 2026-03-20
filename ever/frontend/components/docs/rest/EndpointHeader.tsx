"use client";

interface EndpointHeaderProps {
  method: string;
  path: string;
  loading?: boolean;
  onExecute?: () => void;
}

export default function EndpointHeader({
  method,
  path,
  loading,
  onExecute,
}: EndpointHeaderProps) {
  return (
    <div className="flex items-center justify-between border-b border-ink-black/15 pb-4">
      <div className="flex items-center gap-5">
        <div className="bg-ink-black text-eggshell-white px-4 py-1.5 text-2xl font-bold rounded-sm">
          {method}
        </div>
        <div className="text-ink-black/70 text-3xl font-bold font-sans">
          {path}
        </div>
      </div>
      <button
        onClick={onExecute}
        disabled={loading}
        className="w-[58px] h-[58px] bg-ink-black text-eggshell-white rounded-full flex items-center justify-center hover:bg-ink-black/80 transition-colors shrink-0 outline-none disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {loading ? (
          <div className="w-6 h-6 border-2 border-eggshell-white border-t-transparent rounded-full animate-spin" />
        ) : (
          <svg
            className="w-[34px] h-[34px]"
            fill="currentColor"
            viewBox="0 0 24 24"
          >
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
      </button>
    </div>
  );
}
