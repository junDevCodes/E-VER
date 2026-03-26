"use client";

import { useCallback, useEffect, useState } from "react";

import {
  createGarment,
  listGarments,
  upsertGarmentSizes,
  uploadGarmentImages,
  ImageFitApiError,
} from "@/lib/api/image-fit";
import {
  MOCK_SIZE_CHART,
  SEED_GARMENTS,
  catToDbCategory,
  chartToDbFields,
} from "@/lib/image-fit-data";
import type { GarmentListItem } from "@/types/image-fit";

import { GarmentForm } from "./GarmentForm";
import { GarmentList } from "./GarmentList";

export function GarmentAdminPage() {
  const [garments, setGarments] = useState<GarmentListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadGarments = useCallback(() => {
    listGarments()
      .then((r) => setGarments(r.items))
      .catch((e) => {
        console.error("Failed to load garments:", e);
      });
  }, []);

  useEffect(() => {
    loadGarments();
  }, [loadGarments]);

  /* ── 의류 등록 ── */
  const handleSubmit = useCallback(
    async (payload: {
      name: string;
      category: string;
      brand_id: string;
      description: string;
      sizes: { size: string; [k: string]: string | number }[] | null;
      imageFiles: File[];
    }) => {
      if (!payload.name) {
        setError("의류 이름을 입력해주세요.");
        return;
      }
      setLoading(true);
      setError(null);
      setSuccess(null);
      try {
        const garment = await createGarment({
          name: payload.name,
          category: payload.category,
          brand_id: payload.brand_id,
          description: payload.description || undefined,
        });
        if (payload.sizes) {
          await upsertGarmentSizes(garment.id, payload.sizes);
        }
        if (payload.imageFiles.length > 0) {
          await uploadGarmentImages(garment.id, payload.imageFiles, "front");
        }
        setSuccess(`"${payload.name}" 등록 완료`);
        loadGarments();
      } catch (e) {
        console.error("Failed to create garment:", e);
        setError(
          e instanceof ImageFitApiError
            ? e.message
            : "등록 중 오류가 발생했습니다.",
        );
      } finally {
        setLoading(false);
      }
    },
    [loadGarments],
  );

  /* ── 데모 일괄 등록 ── */
  const handleSeedAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    let count = 0;
    for (const seed of SEED_GARMENTS) {
      try {
        const descParts: string[] = [];
        if (seed.nickname) descParts.push(seed.nickname);
        if (seed.neckline) descParts.push(seed.neckline);
        if (seed.pattern) descParts.push(seed.pattern);
        if (seed.silhouette) descParts.push(seed.silhouette);
        if (seed.color) descParts.push(seed.color);

        const g = await createGarment({
          name: seed.name,
          category: catToDbCategory(seed.catId),
          brand_id: "00000000-0000-0000-0000-000000000000",
          description: descParts.length > 0 ? descParts.join(", ") : undefined,
          thumbnail_url: seed.thumbnail,
        });
        const chart = MOCK_SIZE_CHART[seed.gender]?.[seed.chartKey];
        if (chart) {
          await upsertGarmentSizes(
            g.id,
            Object.entries(chart).map(([size, dims]) => ({
              size,
              ...chartToDbFields(dims),
            })),
          );
        }
        count++;
      } catch (e) {
        console.error(`Failed to seed garment "${seed.name}":`, e);
        /* skip duplicates or other per-item errors */
      }
    }
    setSuccess(`데모 의류 ${count}벌 등록 완료`);
    setLoading(false);
    loadGarments();
  }, [loadGarments]);

  return (
    <div className="min-h-screen bg-ink-black text-white">
      <header className="border-b border-neutral-800 px-6 py-4">
        <div className="mx-auto flex max-w-[1080px] items-center justify-between">
          <h1 className="text-[14px] font-semibold tracking-[0.08em]">
            의류 관리 (관리자)
          </h1>
          <a
            href="/image-fit"
            className="text-[12px] text-neutral-400 hover:text-white"
          >
            &larr; 가상 피팅
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-[1080px] px-6 py-8">
        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-[12px] text-red-500"
          >
            {error}
          </div>
        )}
        {success && (
          <div className="mb-4 rounded-lg border border-green-500/20 bg-green-500/10 px-4 py-3 text-[12px] text-green-500">
            {success}
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
          <GarmentForm
            loading={loading}
            onSubmit={handleSubmit}
            onSeedAll={handleSeedAll}
            seedCount={SEED_GARMENTS.length}
          />

          <GarmentList
            garments={garments}
            onError={setError}
            onSuccess={setSuccess}
          />
        </div>
      </main>
    </div>
  );
}
