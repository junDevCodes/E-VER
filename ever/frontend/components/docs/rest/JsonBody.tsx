"use client";

import React, { useState, useRef } from "react";
import type { JsonValue } from "@/hooks/useApiTester";

const isPrimitive = (v: JsonValue): v is string | number | boolean =>
  typeof v !== "object" || v === null;

const deepClone = (v: JsonValue): JsonValue => JSON.parse(JSON.stringify(v));

/* ── IME-safe 숫자 입력 ── */
function NumberInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: JsonValue) => void;
}) {
  const [display, setDisplay] = useState<string | null>(null);
  const composingRef = useRef(false);
  const inputValue = display ?? String(value);

  return (
    <input
      type="text"
      inputMode="numeric"
      value={inputValue}
      onBeforeInput={(e) => {
        if (!composingRef.current && e.data && !/^[0-9-]$/.test(e.data))
          e.preventDefault();
      }}
      onCompositionStart={() => (composingRef.current = true)}
      onCompositionEnd={() => {
        composingRef.current = false;
        setDisplay(null);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        if (composingRef.current) {
          setDisplay(raw);
          return;
        }
        const cleaned = raw.replace(/[^0-9-]/g, "");
        setDisplay(cleaned);
        if (cleaned && cleaned !== "-") {
          const num = parseInt(cleaned);
          if (!isNaN(num)) onChange(num);
        }
      }}
      onBlur={() => setDisplay(null)}
      className="bg-primary text-eggshell-white px-4 py-1.5 rounded text-base font-semibold leading-4 outline-none border border-transparent focus:border-primary transition-colors w-auto min-w-[88px]"
      style={{ width: `${Math.max(inputValue.length + 3, 6)}ch` }}
    />
  );
}

/* ── Primitive 에디터 ── */
function PrimitiveEditor({
  value,
  onChange,
}: {
  value: string | number | boolean;
  onChange: (v: JsonValue) => void;
}) {
  if (typeof value === "string") {
    return (
      <span>
        &quot;
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="bg-tertiary text-eggshell-white px-4 py-1.5 rounded text-base font-semibold leading-4 outline-none border border-transparent focus:border-primary transition-colors w-auto min-w-[88px]"
          style={{ width: `${Math.max(value.length + 3, 6)}ch` }}
        />
        &quot;
      </span>
    );
  }

  if (typeof value === "number") {
    return <NumberInput value={value} onChange={onChange} />;
  }

  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      className={`px-3 py-1 rounded text-base font-semibold leading-4 transition-colors cursor-pointer ${
        value
          ? "bg-emerald-500 hover:bg-emerald-600 text-white"
          : "bg-red-400 hover:bg-red-500 text-white"
      }`}
    >
      {String(value)}
    </button>
  );
}

/* ── 재귀 디스패처 ── */
function ValueRenderer({
  value,
  onChange,
  suffix,
  prefix,
}: {
  value: JsonValue;
  onChange: (v: JsonValue) => void;
  suffix?: React.ReactNode;
  prefix?: React.ReactNode;
}) {
  if (isPrimitive(value)) {
    return (
      <div className="flex items-center py-1 leading-4">
        {prefix}
        <PrimitiveEditor value={value} onChange={onChange} />
        <span className="text-ink-black dark:text-[var(--text-primary)] font-bold leading-4">,</span>
        {suffix}
      </div>
    );
  }

  if (Array.isArray(value))
    return (
      <ArrayBlock
        value={value}
        onChange={onChange}
        suffix={suffix}
        prefix={prefix}
      />
    );

  return (
    <ObjectBlock
      value={value as Record<string, JsonValue>}
      onChange={onChange}
      suffix={suffix}
      prefix={prefix}
    />
  );
}

/* ── Object: { key: val, ... } ── */
function ObjectBlock({
  value,
  onChange,
  suffix,
  prefix,
}: {
  value: Record<string, JsonValue>;
  onChange: (v: JsonValue) => void;
  suffix?: React.ReactNode;
  prefix?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <span className="text-ink-black dark:text-[var(--text-primary)] font-bold leading-4">
        {prefix}
        {"{"}
      </span>
      {Object.entries(value).map(([key, val]) => (
        <div key={key} className="pl-5">
          <ValueRenderer
            value={val}
            onChange={(v) => onChange({ ...value, [key]: v })}
            prefix={
              <span className="text-ink-black dark:text-[var(--text-primary)] font-bold leading-4">{`"${key}": `}</span>
            }
          />
        </div>
      ))}
      <div className="flex items-center leading-4">
        <span className="text-ink-black dark:text-[var(--text-primary)] font-bold leading-4">{"}"}</span>
        {suffix}
      </div>
    </div>
  );
}

/* ── Array: [ item, ... ] with +/− ── */
function ArrayBlock({
  value,
  onChange,
  suffix,
  prefix,
}: {
  value: JsonValue[];
  onChange: (v: JsonValue) => void;
  suffix?: React.ReactNode;
  prefix?: React.ReactNode;
}) {
  const update = (i: number, v: JsonValue) => {
    const next = [...value];
    next[i] = v;
    onChange(next);
  };

  const add = (i: number) => {
    const next = [...value];
    next.splice(i + 1, 0, deepClone(value[i]));
    onChange(next);
  };

  const remove = (i: number) => {
    if (value.length > 1) onChange(value.filter((_, j) => j !== i));
  };

  const itemSuffix = (i: number) => (
    <span className="inline-flex items-center">
      {i < value.length - 1 && (
        <span className="text-ink-black dark:text-[var(--text-primary)] font-bold leading-4">,</span>
      )}
      <button
        type="button"
        onClick={() => add(i)}
        className="w-6 h-6 ml-2 bg-ink-black/60 hover:bg-ink-black text-eggshell-white rounded flex items-center justify-center transition-colors text-base font-bold leading-none"
        title="아이템 추가"
        aria-label="아이템 추가"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="h-3.5 w-3.5"
          fill="none"
        >
          <path
            d="M8 3.25v9.5M3.25 8h9.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {value.length > 1 && (
        <button
          type="button"
          onClick={() => remove(i)}
          className="w-6 h-6 ml-2 bg-red-400/60 hover:bg-red-500 text-white rounded flex items-center justify-center transition-colors text-base font-bold leading-none"
          title="아이템 삭제"
          aria-label="아이템 삭제"
        >
          -
        </button>
      )}
    </span>
  );

  return (
    <div className="flex flex-col">
      <span className="text-ink-black dark:text-[var(--text-primary)] font-bold leading-4">
        {prefix}
        {"["}
      </span>
      {value.map((item, i) => (
        <div key={i} className="pl-5">
          <ValueRenderer
            value={item}
            onChange={(v) => update(i, v)}
            suffix={itemSuffix(i)}
          />
        </div>
      ))}
      <div className="flex items-center gap-2 leading-4">
        <span className="text-ink-black dark:text-[var(--text-primary)] font-bold leading-4">{"]"}</span>
        {suffix}
      </div>
    </div>
  );
}

/* ── Main ── */
export default function JsonBody({
  value,
  onChange,
}: {
  value: JsonValue;
  onChange: (v: JsonValue) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-2xl font-bold text-ink-black dark:text-[var(--text-primary)] font-sans">Body</h3>
      <div className="w-full bg-eggshell-white/50 dark:bg-[var(--bg-secondary)] border border-ink-black/15 dark:border-[var(--border-primary)] rounded-lg p-6 flex flex-col font-d2coding text-base leading-4 overflow-x-auto">
        <ValueRenderer value={value} onChange={onChange} />
      </div>
    </div>
  );
}
