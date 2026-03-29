interface HeaderSectionProps {
  headers: Record<string, string | number | boolean>;
}

export default function HeaderSection({ headers }: HeaderSectionProps) {
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-2xl font-bold text-ink-black dark:text-[var(--text-primary)] font-sans">Header</h3>
      <div className="flex flex-col gap-2">
        {Object.entries(headers).map(([key, value]) => (
          <span
            key={key}
            className="inline-block w-fit bg-eggshell-white dark:bg-[var(--bg-secondary)] px-3 py-1 rounded text-ink-black dark:text-[var(--text-primary)] font-d2coding font-semibold text-base"
          >
            {key}: {String(value)}
          </span>
        ))}
      </div>
    </div>
  );
}
