"use client";

import { useRef } from "react";

export interface BodyTableRow {
  key: string;
  type: "file" | "text" | "select";
  description: string;
  valueLabel?: string;
  options?: string[];
}

interface BodyTableProps {
  rows: BodyTableRow[];
  files?: Record<string, File | null>;
  onFileChange?: (key: string, file: File | null) => void;
  texts?: Record<string, string>;
  onTextChange?: (key: string, value: string) => void;
}

export default function BodyTable({ rows, files, onFileChange, texts, onTextChange }: BodyTableProps) {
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
      <h3 className="text-2xl font-bold text-ink-black dark:text-[var(--text-primary)] font-sans">Body</h3>

      <table className="w-full border-collapse border border-ink-black/15 dark:border-[var(--border-primary)] text-base text-ink-black dark:text-[var(--text-primary)]">
        <thead>
          <tr className="bg-eggshell-white/50 dark:bg-[var(--bg-secondary)]">
            <th className="border border-ink-black/15 dark:border-[var(--border-primary)] px-4 py-4 text-center font-bold">Key</th>
            <th className="border border-ink-black/15 dark:border-[var(--border-primary)] px-4 py-4 text-center font-bold">Value</th>
            <th className="border border-ink-black/15 dark:border-[var(--border-primary)] px-4 py-4 text-center font-bold w-[30%]">Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const selectedFile = files?.[row.key];
            return (
              <tr key={row.key}>
                <td className="border border-ink-black/15 dark:border-[var(--border-primary)] px-4 py-4 text-center font-semibold">
                  {row.key}
                </td>
                <td className="border border-ink-black/15 dark:border-[var(--border-primary)] px-4 py-4 text-center">
                  {row.type === "file" && (
                    <>
                      <input
                        ref={(el) => { inputRefs.current[row.key] = el; }}
                        type="file"
                        accept="image/*"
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
                    </>
                  )}
                  {row.type === "select" && row.options && (
                    <select
                      value={texts?.[row.key] ?? row.options[0] ?? ""}
                      onChange={(e) => onTextChange?.(row.key, e.target.value)}
                      className="border border-ink-black/15 dark:border-[var(--border-primary)] rounded px-3 py-2 text-sm outline-none bg-white dark:bg-[var(--bg-secondary)] dark:text-[var(--text-primary)]"
                    >
                      {row.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  )}
                  {row.type === "text" && (
                    <input
                      type="text"
                      value={texts?.[row.key] ?? row.valueLabel ?? ""}
                      onChange={(e) => onTextChange?.(row.key, e.target.value)}
                      className="border border-ink-black/15 dark:border-[var(--border-primary)] rounded px-3 py-2 text-sm outline-none w-full dark:bg-[var(--bg-secondary)] dark:text-[var(--text-primary)]"
                    />
                  )}
                </td>
                <td className="border border-ink-black/15 dark:border-[var(--border-primary)] px-4 py-4 text-center font-semibold w-[30%]">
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
