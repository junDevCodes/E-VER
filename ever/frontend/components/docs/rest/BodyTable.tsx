"use client";

import { useRef } from "react";

export interface BodyTableRow {
  key: string;
  description: string;
  valueLabel?: string;
}

interface BodyTableProps {
  rows: BodyTableRow[];
  files?: Record<string, File | null>;
  onFileChange?: (key: string, file: File | null) => void;
  fileAccept?: string;
}

export default function BodyTable({ rows, files, onFileChange, fileAccept }: BodyTableProps) {
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const handleButtonClick = (key: string) => {
    inputRefs.current[key]?.click();
  };

  const handleFileSelect = (key: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    onFileChange?.(key, file);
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
            const selectedFile = files?.[row.key];
            return (
              <tr key={row.key}>
                <td className="border border-ink-black/15 px-4 py-4 text-center font-semibold">
                  {row.key}
                </td>
                <td className="border border-ink-black/15 px-4 py-4 text-center">
                  <input
                    ref={(el) => { inputRefs.current[row.key] = el; }}
                    type="file"
                    accept={fileAccept ?? "image/*"}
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
                      : row.valueLabel ?? "클릭하여 이미지 삽입"}
                  </button>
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
