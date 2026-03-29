import type { ApiResponse } from "@/hooks/useApiTester";

interface ResponsePanelProps {
  loading: boolean;
  response: ApiResponse | null;
  error: string | null;
}

export default function ResponsePanel({
  loading,
  response,
  error,
}: ResponsePanelProps) {
  return (
    <div className="w-full lg:w-[350px] xl:w-[450px] bg-eggshell-white/30 dark:bg-[var(--bg-secondary)] rounded-lg shrink-0 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-ink-black/10 dark:border-[var(--border-primary)]">
        <h4 className="text-base font-bold text-ink-black/60 dark:text-[var(--text-secondary)] font-sans uppercase tracking-wider">
          Response
        </h4>
      </div>

      {/* Body */}
      <div className="flex-1 p-6 overflow-auto">
        {/* Empty State */}
        {!loading && !response && !error && (
          <div className="flex items-center justify-center h-full min-h-[120px]">
            <p className="text-ink-black/30 dark:text-[var(--text-secondary)] text-base font-sans font-semibold text-center">
              ▶ 버튼을 눌러 API를 테스트하세요
            </p>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center h-full min-h-[120px]">
            <div className="flex items-center gap-3">
              <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              <span className="text-ink-black/50 dark:text-[var(--text-secondary)] text-base font-sans font-semibold">
                요청 중...
              </span>
            </div>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
            <p className="text-red-600 dark:text-red-400 text-base font-sans font-semibold">
              ⚠ {error}
            </p>
          </div>
        )}

        {/* Response */}
        {!loading && response && (
          <div className="flex flex-col gap-4">
            {/* Status Badge */}
            <div className="flex items-center gap-2">
              <span
                className={`inline-block px-3 py-1 rounded text-xs font-bold font-sans ${
                  response.status >= 200 && response.status < 300
                    ? "bg-primary/20 text-tertiary"
                    : response.status >= 400
                      ? "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400"
                      : "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400"
                }`}
              >
                {response.status}
              </span>
              <span className="text-ink-black/40 dark:text-[var(--text-secondary)] text-xs font-sans">
                {response.type.toUpperCase()}
              </span>
            </div>

            {/* Image Response */}
            {response.type === "image" && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={response.data as string}
                alt="API Response"
                width={1200}
                height={1200}
                className="h-auto max-h-[400px] w-full rounded-lg border border-ink-black/10 object-contain"
              />
            )}

            {/* JSON Response */}
            {response.type === "json" && (
              <pre className="bg-ink-black text-eggshell-white text-xs p-4 rounded-lg overflow-auto max-h-[400px] font-d2coding leading-relaxed">
                {JSON.stringify(response.data, null, 2)}
              </pre>
            )}

            {/* Text Response */}
            {response.type === "text" && (
              <pre className="bg-eggshell-white dark:bg-[var(--bg-primary)] text-ink-black dark:text-[var(--text-primary)] text-xs p-4 rounded-lg overflow-auto max-h-[400px] font-d2coding leading-relaxed border border-ink-black/10 dark:border-[var(--border-primary)]">
                {response.data}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
