"use client";

interface EndpointHeaderProps {
  method: string;
  path: string;
  resolvedPath: string;
  pathParamKeys?: string[];
  pathParamValues?: Record<string, string>;
  onPathParamChange?: (key: string, value: string) => void;
  loading?: boolean;
  onExecute?: () => void;
}

export default function EndpointHeader({
  method,
  path,
  resolvedPath,
  pathParamKeys = [],
  pathParamValues = {},
  onPathParamChange,
  loading,
  onExecute,
}: EndpointHeaderProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-ink-black/15 pb-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-5">
          <div className="bg-ink-black text-eggshell-white px-4 py-1.5 text-2xl font-bold rounded-sm">
            {method}
          </div>
          <div className="text-ink-black/70 text-3xl font-bold font-sans break-all">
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

      {pathParamKeys.length > 0 && (
        <div className="flex flex-col items-start gap-2">
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink-black/50">
            Params
          </span>
          <div className="flex flex-wrap gap-2">
            {pathParamKeys.map((key) => (
              <label
                key={key}
                className="flex items-center gap-2 rounded-lg border border-ink-black/10 bg-eggshell-white/60 px-3 py-1.5"
              >
                <span className="text-xs font-bold text-ink-black/45">
                  {key}
                </span>
                <input
                  type="text"
                  value={pathParamValues[key] ?? ""}
                  placeholder="value"
                  onChange={(e) => onPathParamChange?.(key, e.target.value)}
                  className="min-w-[88px] border-0 bg-transparent p-0 text-sm font-semibold text-ink-black outline-none placeholder:text-ink-black/25"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {pathParamKeys.length > 0 && resolvedPath !== path && (
        <div className="text-xs font-medium text-ink-black/50 break-all">
          {resolvedPath}
        </div>
      )}
    </div>
  );
}
