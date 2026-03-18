export interface BodyTableRow {
  key: string;
  description: string;
  valueLabel?: string;
}

interface BodyTableProps {
  rows: BodyTableRow[];
}

export default function BodyTable({ rows }: BodyTableProps) {
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-2xl font-bold text-ink-black font-sans">Body</h3>

      <table className="w-full border-collapse border border-ink-black/15 text-sm text-ink-black">
        <thead>
          <tr className="bg-eggshell-white/50">
            <th className="border border-ink-black/15 px-4 py-4 text-center font-bold">Key</th>
            <th className="border border-ink-black/15 px-4 py-4 text-center font-bold">Value</th>
            <th className="border border-ink-black/15 px-4 py-4 text-center font-bold w-[30%]">Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td className="border border-ink-black/15 px-4 py-4 text-center font-semibold">
                {row.key}
              </td>
              <td className="border border-ink-black/15 px-4 py-4 text-center">
                <button className="bg-ink-black text-eggshell-white text-xs px-4 py-2.5 rounded hover:bg-ink-black/80 transition-colors outline-none font-semibold">
                  {row.valueLabel ?? "클릭하여 이미지 삽입"}
                </button>
              </td>
              <td className="border border-ink-black/15 px-4 py-4 text-center font-semibold w-[30%]">
                {row.description}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
