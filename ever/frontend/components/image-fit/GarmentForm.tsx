"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { recognizeGarment } from "@/lib/api/image-fit";
import {
  FASHIONPEDIA_CATEGORIES,
  NICKNAMES_BY_CATEGORY,
  ATTRIBUTE_OPTIONS,
  MOCK_SIZE_CHART,
  catToDbCategory,
  getChartKey,
  chartToDbFields,
} from "@/lib/image-fit-data";

/** Colab /recognize 응답 attributes → 폼 속성 키 매핑 */
const RECOGNIZE_ATTR_MAP: Record<string, string> = {
  neckline: "neckline",
  opening: "opening_type",
  pattern: "textile_pattern",
  silhouette: "silhouette",
  color: "primary_color",
};

const selectClass =
  "w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-[12px] text-white outline-none focus:border-neutral-500 appearance-none";
const inputClass =
  "w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-[13px] text-white outline-none placeholder:text-neutral-600 focus:border-neutral-500";

interface GarmentFormProps {
  loading: boolean;
  onSubmit: (payload: {
    name: string;
    category: string;
    brand_id: string;
    description: string;
    sizes: { size: string; [k: string]: string | number }[] | null;
    imageFiles: File[];
  }) => void;
  onSeedAll: () => void;
  seedCount: number;
}

export function GarmentForm({
  loading,
  onSubmit,
  onSeedAll,
  seedCount,
}: GarmentFormProps) {
  const [name, setName] = useState("");
  const [catId, setCatId] = useState(1);
  const [nickname, setNickname] = useState("");
  const [genderChart, setGenderChart] = useState<"men" | "women">("men");
  const [attrs, setAttrs] = useState<Record<string, string>>({});
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [recognizing, setRecognizing] = useState(false);
  const [recognizeMsg, setRecognizeMsg] = useState<string | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const recognizedRef = useRef(false);

  /* Revoke all object URLs on unmount */
  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  /* Keep preview URLs in sync with imageFiles */
  useEffect(() => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    const urls = imageFiles.map((file) => URL.createObjectURL(file));
    objectUrlsRef.current = urls;
    setImagePreviews(urls);
  }, [imageFiles]);

  /** 첫 번째 이미지 업로드 시 VLM 자동 인식 */
  const runRecognize = useCallback(async (file: File) => {
    setRecognizing(true);
    setRecognizeMsg(null);
    try {
      const r = await recognizeGarment(file);
      if (!r.passed) {
        setRecognizeMsg(r.warnings?.[0] ?? "인식 실패");
        return;
      }
      setCatId(r.category_id);
      if (r.nickname) setNickname(r.nickname);
      const mapped: Record<string, string> = {};
      for (const [rKey, formKey] of Object.entries(RECOGNIZE_ATTR_MAP)) {
        const val = r.attributes[rKey];
        if (val) mapped[formKey] = val;
      }
      setAttrs(mapped);
      setRecognizeMsg(
        `자동 인식: ${r.category_name} / ${r.nickname} (${(r.category_confidence * 100).toFixed(0)}%)`,
      );
    } catch (e) {
      console.error("Recognize failed:", e);
      setRecognizeMsg("GPU 서버에 연결할 수 없습니다. 수동으로 선택해주세요.");
    } finally {
      setRecognizing(false);
    }
  }, []);

  const handleImageFiles = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      if (files.length === 0) return;
      setImageFiles((prev) => {
        const next = [...prev, ...files];
        // 첫 이미지 업로드 시 자동 인식 트리거
        if (prev.length === 0 && !recognizedRef.current) {
          recognizedRef.current = true;
          runRecognize(files[0]);
        }
        return next;
      });
      e.target.value = "";
    },
    [runRecognize],
  );

  const removeImage = useCallback((index: number) => {
    setImageFiles((prev) => {
      const next = [...prev];
      next.splice(index, 1);
      if (next.length === 0) {
        recognizedRef.current = false;
        setRecognizeMsg(null);
      }
      return next;
    });
  }, []);

  const nicknames = NICKNAMES_BY_CATEGORY[catId] ?? [];
  const chartKey = getChartKey(catId);
  const sizeChart = MOCK_SIZE_CHART[genderChart]?.[chartKey];

  useEffect(() => {
    setNickname(nicknames[0] ?? "");
  }, [catId]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Build a description string from selected attributes */
  const descriptionFromAttrs = useMemo(() => {
    const parts: string[] = [];
    if (nickname) parts.push(nickname);
    for (const [, val] of Object.entries(attrs)) {
      if (val) parts.push(val);
    }
    return parts.length > 0 ? parts.join(", ") : undefined;
  }, [nickname, attrs]);

  const handleSubmit = useCallback(() => {
    if (!name.trim()) return;
    const sizes = sizeChart
      ? Object.entries(sizeChart).map(([size, dims]) => ({
          size,
          ...chartToDbFields(dims),
        }))
      : null;
    onSubmit({
      name: name.trim(),
      category: catToDbCategory(catId),
      brand_id: "00000000-0000-0000-0000-000000000000",
      description: descriptionFromAttrs ?? "",
      sizes,
      imageFiles,
    });
    setName("");
    setImageFiles([]);
    recognizedRef.current = false;
    setRecognizeMsg(null);
  }, [name, catId, sizeChart, descriptionFromAttrs, onSubmit, imageFiles]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-600">
          의류 등록
        </p>
        <button
          type="button"
          onClick={onSeedAll}
          disabled={loading}
          className="rounded-lg border border-neutral-700 px-3 py-1.5 text-[10px] text-neutral-400 hover:border-neutral-500 disabled:opacity-30"
        >
          데모 의류 일괄 등록 ({seedCount}벌)
        </button>
      </div>

      {/* 의류 이미지 */}
      <div className="space-y-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-600">
          의류 이미지
        </p>
        <div className="flex gap-3 flex-wrap">
          {imagePreviews.map((url, i) => (
            <div
              key={i}
              className="relative h-24 w-24 rounded-lg overflow-hidden border border-neutral-700"
            >
              <img
                src={url}
                alt=""
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => removeImage(i)}
                className="absolute right-1 top-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[9px] hover:bg-black/80"
              >
                &times;
              </button>
            </div>
          ))}
          <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-neutral-700 hover:border-neutral-500">
            <span className="text-[20px] text-neutral-600">+</span>
            <span className="text-[9px] text-neutral-600">JPG, PNG</span>
            <input
              type="file"
              accept="image/jpeg,image/png"
              multiple
              onChange={handleImageFiles}
              className="hidden"
            />
          </label>
        </div>
        {recognizing && (
          <p className="text-[10px] text-yellow-400">VLM 의류 인식 중...</p>
        )}
        {recognizeMsg && !recognizing && (
          <p className="text-[10px] text-blue-400">{recognizeMsg}</p>
        )}
      </div>

      {/* 이름 */}
      <div>
        <label className="mb-1 block text-[11px] text-neutral-400">
          의류 이름 *
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="오버핏 반팔 티셔츠"
          className={inputClass}
        />
      </div>

      {/* 사이즈 차트 성별 */}
      <div>
        <label className="mb-1 block text-[11px] text-neutral-400">
          사이즈 차트 기준
        </label>
        <div className="flex gap-2">
          {(["men", "women"] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGenderChart(g)}
              className={`rounded-lg border px-4 py-1.5 text-[11px] ${
                genderChart === g
                  ? "border-white bg-white text-ink-black"
                  : "border-neutral-700 bg-neutral-900 text-neutral-300 hover:border-neutral-500"
              }`}
            >
              {g === "men" ? "남성" : "여성"}
            </button>
          ))}
        </div>
      </div>

      {/* 카테고리 */}
      <div>
        <label className="mb-1 block text-[11px] text-neutral-400">
          카테고리 (Fashionpedia) *
        </label>
        <select
          value={catId}
          onChange={(e) => setCatId(Number(e.target.value))}
          className={selectClass}
        >
          {Object.entries(FASHIONPEDIA_CATEGORIES).map(([id, label]) => (
            <option key={id} value={id}>
              {id}. {label}
            </option>
          ))}
        </select>
      </div>

      {/* 닉네임 */}
      <div>
        <label className="mb-1 block text-[11px] text-neutral-400">
          닉네임 (세부 유형)
        </label>
        <select
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          className={selectClass}
        >
          {nicknames.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>

      {/* 속성 */}
      <div>
        <div className="mb-2 flex items-center gap-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-600">
            속성 (참고용)
          </p>
          <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[9px] text-neutral-400">
            이미지 업로드 시 자동 감지
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {Object.entries(ATTRIBUTE_OPTIONS).map(([attrKey, options]) => (
            <div key={attrKey}>
              <label className="mb-1 block text-[11px] text-neutral-400">
                {attrKey}
              </label>
              <select
                value={attrs[attrKey] ?? ""}
                onChange={(e) =>
                  setAttrs((p) => ({ ...p, [attrKey]: e.target.value }))
                }
                className={selectClass}
              >
                <option value="">선택 안 함</option>
                {options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>

      {/* 사이즈 차트 미리보기 */}
      {sizeChart && (
        <div>
          <label className="mb-1 block text-[11px] text-neutral-400">
            적용될 사이즈 차트 ({genderChart} / {chartKey})
          </label>
          <div className="overflow-x-auto rounded-lg border border-neutral-800">
            <table className="w-full text-[10px]">
              <thead>
                <tr className="bg-neutral-900 text-neutral-600">
                  <th className="px-3 py-2 text-left">사이즈</th>
                  {Object.keys(Object.values(sizeChart)[0]).map((k) => (
                    <th key={k} className="px-3 py-2 text-right">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries(sizeChart).map(([size, dims]) => (
                  <tr key={size} className="border-t border-neutral-800">
                    <td className="px-3 py-1.5 font-medium">{size}</td>
                    {Object.values(dims).map((v, i) => (
                      <td
                        key={i}
                        className="px-3 py-1.5 text-right text-neutral-400"
                      >
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={handleSubmit}
        disabled={loading || !name.trim()}
        className="w-full rounded-xl bg-white py-3 text-[13px] font-semibold text-ink-black disabled:opacity-30"
      >
        {loading ? "등록 중..." : "의류 등록"}
      </button>
    </div>
  );
}
