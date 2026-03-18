interface HeaderSectionProps {
  headers: string[];
}

export default function HeaderSection({ headers }: HeaderSectionProps) {
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-2xl font-bold text-ink-black font-sans">Header</h3>
      <div className="flex flex-col gap-2">
        {headers.map((header) => (
          <span
            key={header}
            className="inline-block w-fit bg-eggshell-white px-3 py-1 rounded text-ink-black font-d2coding font-semibold text-sm"
          >
            {header}
          </span>
        ))}
      </div>
    </div>
  );
}
