"use client";

import { useRef } from "react";
import type { MultipartValue } from "@/hooks/useApiTester";

export interface BodyTableRow {
  key: string;
  description: string;
  valueLabel?: string;
  valueType?: "file" | "text" | "number";
}

interface BodyTableProps {
  rows: BodyTableRow[];
  values?: Record<string, MultipartValue>;
  onValueChange?: (key: string, value: MultipartValue) => void;
}

export default function BodyTable({ rows, values, onValueChange }: BodyTableProps) {
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const handleButtonClick = (key: string) => {
    inputRefs.current[key]?.click();
  };

  const handleFileSelect = (key: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    onValueChange?.(key, file);
  };

  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-2xl font-bold text-ink-black font-sans">Body</h3>

      <table className="w-full border-collapse border border-ink-black/15 text-base text-ink-black">
        <thead>
          <tr className="bg-eggshell-white/50">
            <th className="border border-ink-black/15 px-4 py-4 text-center font-bold">Key</th>
            <th className="border border-ink-black/15 px-4 py-4 text-center font-bold">Value</th>
            <th className="border border-ink-black/15 px-4 py-4 text-center font-bold w-[30%]">Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const valueType = row.valueType ?? "file";
            const currentValue = values?.[row.key] ?? null;
            const selectedFile = currentValue instanceof File ? currentValue : null;
            return (
              <tr key={row.key}>
                <td className="border border-ink-black/15 px-4 py-4 text-center font-semibold">
                  {row.key}
                </td>
                <td className="border border-ink-black/15 px-4 py-4 text-center">
                  {valueType === "file" ? (
                    <>
                      <input
                        ref={(el) => { inputRefs.current[row.key] = el; }}
                        type="file"
                        className="hidden"
                        onChange={(e) => handleFileSelect(row.key, e)}
                      />
                      <button
                        onClick={() => handleButtonClick(row.key)}
                        className={`text-xs px-4 py-2.5 rounded transition-colors outline-none font-semibold ${
                          selectedFile
                            ? "bg-primary text-white"
                            : "bg-ink-black text-eggshell-white hover:bg-ink-black/80"
                        }`}
                      >
                        {selectedFile
                          ? `📎 ${selectedFile.name}`
                          : row.valueLabel ?? "클릭하여 파일 삽입"}
                      </button>
                    </>
                  ) : (
                    <input
                      type={valueType}
                      value={typeof currentValue === "number" || typeof currentValue === "string" ? currentValue : ""}
                      placeholder={row.valueLabel}
                      onChange={(e) =>
                        onValueChange?.(
                          row.key,
                          valueType === "number"
                            ? (e.target.value === "" ? null : Number(e.target.value))
                            : e.target.value,
                        )
                      }
                      className="w-full rounded border border-ink-black/15 bg-white px-3 py-2 text-sm font-medium text-ink-black outline-none transition-colors focus:border-primary"
                    />
                  )}
                </td>
                <td className="border border-ink-black/15 px-4 py-4 text-center font-semibold w-[30%]">
                  {row.description}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
