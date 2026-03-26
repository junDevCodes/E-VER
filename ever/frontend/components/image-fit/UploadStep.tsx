"use client";

import type { GarmentListItem, GarmentImageItem, FitOperation } from "@/types/image-fit";

const OPERATION_OPTIONS: { value: FitOperation; label: string }[] = [
  { value: "replace", label: "교체" },
  { value: "layer_outside", label: "겹쳐입기" },
  { value: "add_base", label: "이너추가" },
];

interface UploadStepProps {
  selectedGarment: GarmentListItem;
  garmentImages: GarmentImageItem[];
  previewUrl: string | null;
  heightCm: string;
  weightKg: string;
  gender: "male" | "female";
  operation: FitOperation;
  gpuAvailable: boolean | null;
  personImage: File | null;
  onBack: () => void;
  onImageChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveImage: () => void;
  onHeightChange: (value: string) => void;
  onWeightChange: (value: string) => void;
  onGenderChange: (value: "male" | "female") => void;
  onOperationChange: (value: FitOperation) => void;
  onAnalyze: () => void;
}

export function UploadStep({
  selectedGarment,
  garmentImages,
  previewUrl,
  heightCm,
  weightKg,
  gender,
  operation,
  gpuAvailable,
  personImage,
  onBack,
  onImageChange,
  onRemoveImage,
  onHeightChange,
  onWeightChange,
  onGenderChange,
  onOperationChange,
  onAnalyze,
}: UploadStepProps) {
  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="text-[11px] text-neutral-400 hover:text-white"
      >
        &larr; 의류 다시 선택
      </button>

      {/* 선택된 의류 요약 */}
      <div className="flex items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900 p-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-neutral-800 text-[16px] text-neutral-600">
          {selectedGarment.thumbnail_url ? (
            <img
              src={selectedGarment.thumbnail_url}
              alt=""
              className="h-full w-full rounded-lg object-cover"
            />
          ) : garmentImages.length > 0 ? (
            <img
              src={garmentImages[0].image_url}
              alt=""
              className="h-full w-full rounded-lg object-cover"
            />
          ) : (
            "+"
          )}
        </div>
        <div>
          <p className="text-[13px] font-medium">{selectedGarment.name}</p>
          <p className="text-[10px] text-neutral-400">{selectedGarment.category}</p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* 사진 업로드 */}
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
            2. 전신 사진
          </p>
          <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-neutral-700 bg-neutral-950 hover:border-neutral-500">
            {previewUrl ? (
              <div className="relative">
                <img
                  src={previewUrl}
                  alt="업로드된 전신 사진"
                  className="h-[320px] w-full object-contain"
                />
                <button
                  type="button"
                  onClick={onRemoveImage}
                  className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-1 text-[10px] hover:bg-black/80"
                >
                  삭제
                </button>
              </div>
            ) : (
              <label className="flex h-[320px] cursor-pointer flex-col items-center justify-center gap-2">
                <div className="text-[28px] text-neutral-600">+</div>
                <p className="text-[11px] text-neutral-400">발끝부터 머리까지 전신</p>
                <p className="text-[10px] text-neutral-600">JPG, PNG</p>
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={onImageChange}
                  className="hidden"
                />
              </label>
            )}
          </div>
        </div>

        {/* 신체 정보 + 옵션 */}
        <div className="space-y-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
            3. 신체 정보
          </p>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] text-neutral-400">키 (cm)</label>
              <input
                type="number"
                value={heightCm}
                onChange={(e) => onHeightChange(e.target.value)}
                placeholder="173"
                className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-[13px] text-white outline-none placeholder:text-neutral-600 focus:border-neutral-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-neutral-400">몸무게 (kg)</label>
              <input
                type="number"
                value={weightKg}
                onChange={(e) => onWeightChange(e.target.value)}
                placeholder="68"
                className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-[13px] text-white outline-none placeholder:text-neutral-600 focus:border-neutral-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-neutral-400">성별</label>
              <div className="flex gap-3">
                {(["male", "female"] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onGenderChange(g)}
                    className={`rounded-lg border px-4 py-2 text-[12px] ${
                      gender === g
                        ? "border-white bg-white text-ink-black"
                        : "border-neutral-700 bg-neutral-800 text-neutral-300 hover:border-neutral-500"
                    }`}
                  >
                    {g === "male" ? "남성" : "여성"}
                  </button>
                ))}
              </div>
            </div>

            {/* 피팅 방식 선택 */}
            <div>
              <label className="mb-1 block text-[11px] text-neutral-400">피팅 방식</label>
              <div className="flex gap-3">
                {OPERATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onOperationChange(opt.value)}
                    className={`rounded-lg border px-4 py-2 text-[12px] ${
                      operation === opt.value
                        ? "border-white bg-white text-ink-black"
                        : "border-neutral-700 bg-neutral-800 text-neutral-300 hover:border-neutral-500"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onAnalyze}
            disabled={gpuAvailable !== true || !personImage || !heightCm || !weightKg}
            className="mt-4 w-full rounded-xl bg-white py-3 text-[13px] font-semibold text-ink-black disabled:opacity-30"
          >
            핏 분석 시작
          </button>
        </div>
      </div>
    </div>
  );
}
