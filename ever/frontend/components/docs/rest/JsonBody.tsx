"use client";

import React from "react";
import type { JsonValue } from "@/hooks/useApiTester";

function isPrimitive(v: JsonValue): v is string | number | boolean {
  return typeof v !== "object" || v === null;
}

function deepClone(v: JsonValue): JsonValue {
  return JSON.parse(JSON.stringify(v));
}

/* ── Primitive: editable <input> ── */
function PrimitiveEditor({
  value,
  onChange,
}: {
  value: string | number | boolean;
  onChange: (v: JsonValue) => void;
}) {
  const s = String(value);
  return (
    <input
      type="text"
      value={s}
      onChange={(e) => onChange(e.target.value)}
      className="bg-ink-black text-eggshell-white px-3 py-1 rounded text-sm font-semibold leading-4 outline-none border border-transparent focus:border-primary transition-colors w-auto min-w-[60px]"
      style={{ width: `${Math.max(s.length + 1, 4)}ch` }}
    />
  );
}

/* ── Recursive dispatcher ── */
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
        <span className="text-ink-black font-bold leading-4">,</span>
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
  const handleChange = (key: string, v: JsonValue) =>
    onChange({ ...value, [key]: v });

  return (
    <div className="flex flex-col">
      <span className="text-ink-black font-bold leading-4">
        {prefix}
        {"{"}
      </span>
      {Object.entries(value).map(([key, val]) => (
        <div key={key} className="pl-5">
          <ValueRenderer
            value={val}
            onChange={(v) => handleChange(key, v)}
            prefix={
              <span className="text-ink-black font-bold leading-4">{`"${key}": `}</span>
            }
          />
        </div>
      ))}
      <div className="flex items-center leading-4">
        <span className="text-ink-black font-bold leading-4">{"}"}</span>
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
    const a = [...value];
    a[i] = v;
    onChange(a);
  };
  const add = (i: number) => {
    const a = [...value];
    a.splice(i + 1, 0, deepClone(value[i]));
    onChange(a);
  };
  const remove = (i: number) => {
    if (value.length > 1) onChange(value.filter((_, j) => j !== i));
  };

  const itemSuffix = (i: number) => (
    <span className="inline-flex items-center">
      {i < value.length - 1 && (
        <span className="text-ink-black font-bold leading-4">,</span>
      )}
      <button
        onClick={() => add(i)}
        className="w-6 h-6 ml-2 bg-ink-black/60 hover:bg-ink-black text-eggshell-white rounded flex items-center justify-center transition-colors text-sm font-bold leading-none"
        title="아이템 추가"
      >
        +
      </button>
      {value.length > 1 && (
        <button
          onClick={() => remove(i)}
          className="w-6 h-6 ml-2 bg-red-400/60 hover:bg-red-500 text-white rounded flex items-center justify-center transition-colors text-sm font-bold leading-none"
          title="아이템 삭제"
        >
          -
        </button>
      )}
    </span>
  );

  return (
    <div className="flex flex-col">
      <span className="text-ink-black font-bold leading-4">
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
        <span className="text-ink-black font-bold leading-4">{"]"}</span>
        {suffix}
      </div>
    </div>
  );
}

/* ── Main Component ── */
interface JsonBodyProps {
  value: JsonValue;
  onChange: (v: JsonValue) => void;
}

export default function JsonBody({ value, onChange }: JsonBodyProps) {
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-2xl font-bold text-ink-black font-sans">Body</h3>
      <div className="w-full bg-eggshell-white/50 border border-ink-black/15 rounded-lg p-6 flex flex-col font-d2coding text-sm leading-4 overflow-x-auto">
        <ValueRenderer value={value} onChange={onChange} />
      </div>
    </div>
  );
}
