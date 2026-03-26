"use client";

import { useCallback, useState } from "react";

import {
  fetchGarmentSizes,
  upsertGarmentSizes,
  uploadGarmentImages,
  ImageFitApiError,
} from "@/lib/api/image-fit";
import type { GarmentListItem, GarmentSizeItem } from "@/types/image-fit";

/** DB field name to display label */
const SIZE_FIELD_LABELS: Record<string, string> = {
  shoulder_width_cm: "shoulder",
  chest_cm: "chest",
  total_length_cm: "length",
  waist_cm: "waist",
  hip_cm: "hip",
  sleeve_length_cm: "sleeve",
  inseam_cm: "inseam",
  rise_cm: "rise",
  thigh_cm: "thigh",
  hem_cm: "hem",
};

/** All numeric size fields in display order */
const SIZE_FIELDS = Object.keys(SIZE_FIELD_LABELS) as (keyof GarmentSizeItem)[];

/** Convert GarmentSizeItem[] from API to editable Record<size, Record<field, number>> */
function sizesToEditable(
  items: GarmentSizeItem[],
): Record<string, Record<string, number>> {
  const result: Record<string, Record<string, number>> = {};
  for (const item of items) {
    const dims: Record<string, number> = {};
    for (const field of SIZE_FIELDS) {
      const val = item[field];
      if (typeof val === "number" && val > 0) {
        dims[field as string] = val;
      }
    }
    if (Object.keys(dims).length > 0) {
      result[item.size] = dims;
    }
  }
  return result;
}

interface GarmentListProps {
  garments: GarmentListItem[];
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

export function GarmentList({ garments, onError, onSuccess }: GarmentListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSizes, setEditSizes] = useState<
    Record<string, Record<string, number>>
  >({});
  const [sizeLoading, setSizeLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  /** Load actual sizes from API when user clicks edit */
  const startEditSizes = useCallback(
    async (garmentId: string) => {
      if (editingId === garmentId) {
        setEditingId(null);
        return;
      }

      setSizeLoading(true);
      try {
        const sizes = await fetchGarmentSizes(garmentId);
        const editable = sizesToEditable(sizes);
        setEditSizes(editable);
        setEditingId(garmentId);
      } catch (e) {
        console.error("Failed to fetch garment sizes:", e);
        onError(
          e instanceof ImageFitApiError
            ? e.message
            : "사이즈 정보를 불러오는 중 오류가 발생했습니다.",
        );
      } finally {
        setSizeLoading(false);
      }
    },
    [editingId, onError],
  );

  /** Save edited sizes via API */
  const handleSaveSizes = useCallback(async () => {
    if (!editingId) return;
    setSaving(true);
    try {
      const sizes = Object.entries(editSizes).map(([size, dims]) => ({
        size,
        ...dims,
      }));
      await upsertGarmentSizes(editingId, sizes);
      onSuccess("사이즈 수정 완료");
      setEditingId(null);
    } catch (e) {
      console.error("Failed to save garment sizes:", e);
      onError(
        e instanceof ImageFitApiError
          ? e.message
          : "사이즈 수정 중 오류가 발생했습니다.",
      );
    } finally {
      setSaving(false);
    }
  }, [editingId, editSizes, onError, onSuccess]);

  const updateSizeDim = (size: string, key: string, value: number) => {
    setEditSizes((prev) => ({
      ...prev,
      [size]: { ...prev[size], [key]: value },
    }));
  };

  /** Upload images for an existing garment */
  const handleUploadImages = async (
    garmentId: string,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    try {
      await uploadGarmentImages(garmentId, files, "front");
      onSuccess("이미지 업로드 완료");
    } catch (err) {
      console.error("Failed to upload garment images:", err);
      onError(
        err instanceof ImageFitApiError
          ? err.message
          : "이미지 업로드에 실패했습니다.",
      );
    }
    e.target.value = ""; // Reset file input
  };

  return (
    <div className="space-y-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-600">
        등록된 의류 ({garments.length})
      </p>

      {garments.length === 0 ? (
        <p className="text-[12px] text-neutral-600">
          아직 등록된 의류가 없습니다.
        </p>
      ) : (
        <div className="max-h-[700px] space-y-2 overflow-y-auto">
          {garments.map((g) => (
            <div
              key={g.id}
              className="rounded-lg border border-neutral-800 bg-neutral-900"
            >
              <div className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-3">
                  {/* Garment thumbnail */}
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-neutral-800">
                    {g.thumbnail_url ? (
                      <img
                        src={g.thumbnail_url}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[12px] text-neutral-600">
                        ?
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-[12px] font-medium">{g.name}</p>
                    <p className="text-[10px] text-neutral-600">
                      {g.category} &middot; {g.id.slice(0, 8)}
                    </p>
                    {g.description && (
                      <p className="mt-0.5 text-[9px] text-neutral-500">
                        {g.description}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex gap-2">
                  <label className="cursor-pointer rounded-lg border border-neutral-700 px-3 py-1 text-[10px] text-neutral-400 hover:border-neutral-500">
                    이미지 추가
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      multiple
                      onChange={(e) => handleUploadImages(g.id, e)}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => startEditSizes(g.id)}
                    disabled={sizeLoading}
                    className={`rounded-lg border px-3 py-1 text-[10px] ${
                      editingId === g.id
                        ? "border-white bg-white text-ink-black"
                        : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
                    } disabled:opacity-30`}
                  >
                    {sizeLoading && editingId !== g.id
                      ? "로딩..."
                      : editingId === g.id
                        ? "닫기"
                        : "사이즈 수정"}
                  </button>
                </div>
              </div>

              {/* 사이즈 수정 패널 */}
              {editingId === g.id && (
                <div className="border-t border-neutral-800 px-4 py-3">
                  {Object.keys(editSizes).length === 0 ? (
                    <p className="text-[11px] text-neutral-500">
                      등록된 사이즈 정보가 없습니다.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {Object.entries(editSizes).map(([size, dims]) => (
                        <div key={size} className="space-y-1">
                          <p className="text-[10px] font-medium text-neutral-400">
                            {size}
                          </p>
                          <div className="grid grid-cols-3 gap-1.5">
                            {Object.entries(dims).map(([key, val]) => (
                              <div key={key}>
                                <label className="block text-[8px] text-neutral-600">
                                  {SIZE_FIELD_LABELS[key] ?? key}
                                </label>
                                <input
                                  type="number"
                                  value={val}
                                  onChange={(e) =>
                                    updateSizeDim(
                                      size,
                                      key,
                                      parseFloat(e.target.value) || 0,
                                    )
                                  }
                                  className="w-full rounded border border-neutral-700 bg-ink-black px-2 py-1 text-[10px] text-white outline-none focus:border-neutral-500"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveSizes}
                    disabled={saving || Object.keys(editSizes).length === 0}
                    className="mt-3 w-full rounded-lg bg-white py-2 text-[11px] font-semibold text-ink-black disabled:opacity-30"
                  >
                    {saving ? "저장 중..." : "사이즈 저장"}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
