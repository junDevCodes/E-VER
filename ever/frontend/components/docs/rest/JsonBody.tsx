export interface JsonField {
  key: string;
  value: string;
}

interface JsonBodyProps {
  fields: JsonField[];
}

export default function JsonBody({ fields }: JsonBodyProps) {
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-2xl font-bold text-ink-black font-sans">Body</h3>

      <div className="w-full bg-eggshell-white/50 border border-ink-black/15 rounded-lg p-6 flex flex-col font-d2coding text-sm leading-4 overflow-x-auto">
        <span className="text-ink-black font-bold leading-4">{"["}</span>
        <span className="text-ink-black font-bold leading-4 pl-5">{"{"}</span>

        {fields.map((field) => (
          <div key={field.key} className="flex items-center pl-10 py-1 leading-4">
            <span className="text-ink-black font-bold leading-4">
              {`"${field.key}": `}
            </span>
            <span className="bg-ink-black text-eggshell-white px-3 py-1 rounded text-sm font-semibold leading-4">
              {field.value}
            </span>
            <span className="text-ink-black font-bold leading-4">,</span>
          </div>
        ))}

        <span className="text-ink-black font-bold leading-4 pl-5">{"}"}</span>
        <span className="text-ink-black font-bold leading-4">{"]"}</span>
      </div>
    </div>
  );
}
