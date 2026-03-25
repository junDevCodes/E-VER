"use client";
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "@/lib/ar/store";

type GarmentItem = {
  id: string;
  name: string;
  category: string;
  material: string | null;
  price: number | string | null;
  thumbnail_url: string | null;
  model_url: string | null;
  asset_status: string;
  is_active: boolean;
};

type GarmentListResponse = {
  items: GarmentItem[];
  total: number;
  page: number;
  size: number;
};

const FALLBACK_THUMBNAILS = [
  "/images/cloth1.png",
  "/images/cloth2.png",
  "/images/cloth3.png",
];

const STATUS_LABELS: Record<string, string> = {
  uploaded: "업로드 완료",
  trellis_pending: "3D 생성 대기",
  trellis_complete: "기본 메쉬 준비",
  rigging_pending: "리깅 대기",
  rigging_in_progress: "리깅 진행 중",
  rigging_complete: "리깅 완료",
  rigging_failed: "리깅 실패",
  rigging_fallback: "폴백 메쉬 사용",
  ready: "미리보기 가능",
};

function normalizeAssetUrl(assetUrl: string | null): string | null {
  if (!assetUrl) {
    return null;
  }

  if (
    assetUrl.startsWith("/") ||
    assetUrl.startsWith("http://") ||
    assetUrl.startsWith("https://")
  ) {
    return assetUrl;
  }

  return `/${assetUrl}`;
}

function formatPrice(price: number | string | null): string {
  if (price === null || price === undefined || price === "") {
    return "가격 미정";
  }

  const numericPrice =
    typeof price === "number" ? price : Number.parseFloat(String(price));
  if (Number.isNaN(numericPrice)) {
    return "가격 미정";
  }

  return `${new Intl.NumberFormat("ko-KR").format(numericPrice)}원`;
}

export default function ClothingList() {
  const [items, setItems] = useState<GarmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewMessage, setPreviewMessage] = useState<string | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [activeGarmentUrl, setActiveGarmentUrl] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const setGarmentUrl = useAppStore((state) => state.setGarmentUrl);

  const selectedItem = items.find((item) => item.id === selectedId) ?? null;

  const activateGarment = useCallback(
    async (item: GarmentItem, options?: { silent?: boolean }) => {
      const requestId = ++requestIdRef.current;
      const normalizedModelUrl = normalizeAssetUrl(item.model_url);

      setSelectedId(item.id);
      setPreviewMessage(null);

      if (!normalizedModelUrl) {
        setActiveGarmentUrl(null);
        if (!options?.silent) {
          setPreviewMessage("이 의류는 아직 연결된 3D 모델이 없습니다.");
        }
        return;
      }

      setCheckingId(item.id);

      try {
        if (normalizedModelUrl.startsWith("/")) {
          const response = await fetch(normalizedModelUrl, {
            method: "HEAD",
            cache: "no-store",
          });

          if (!response.ok) {
            throw new Error("3d asset not found");
          }
        }

        if (requestId !== requestIdRef.current) {
          return;
        }

        setActiveGarmentUrl(normalizedModelUrl);
        setGarmentUrl(normalizedModelUrl);

        if (!options?.silent && item.asset_status !== "ready") {
          setPreviewMessage(
            `현재 파이프라인 상태: ${STATUS_LABELS[item.asset_status] ?? item.asset_status}`,
          );
        }
      } catch {
        if (requestId !== requestIdRef.current) {
          return;
        }

        setActiveGarmentUrl(null);
        setPreviewMessage(
          "선택한 3D 파일이 아직 배포 저장소에 없어 미리보기를 띄울 수 없습니다.",
        );
      } finally {
        if (requestId === requestIdRef.current) {
          setCheckingId(null);
        }
      }
    },
    [setGarmentUrl],
  );

  const loadGarments = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/v1/garment/?size=12", {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error("garment api error");
      }

      const payload = (await response.json()) as GarmentListResponse;
      const nextItems = payload.items.filter((item) => item.is_active);

      setItems(nextItems);

      if (nextItems.length === 0) {
        setSelectedId(null);
        setActiveGarmentUrl(null);
        setPreviewMessage("등록된 의류가 아직 없습니다.");
        return;
      }

      const initialItem =
        nextItems.find(
          (item) =>
            item.asset_status === "ready" &&
            Boolean(normalizeAssetUrl(item.model_url)),
        ) ??
        nextItems.find((item) => Boolean(normalizeAssetUrl(item.model_url))) ??
        nextItems[0];

      await activateGarment(initialItem, { silent: true });
    } catch {
      setItems([]);
      setSelectedId(null);
      setActiveGarmentUrl(null);
      setError("의류 목록을 불러오지 못했습니다. 백엔드 연결 상태를 확인해 주세요.");
    } finally {
      setLoading(false);
    }
  }, [activateGarment, setActiveGarmentUrl]);

  useEffect(() => {
    void loadGarments();
  }, [loadGarments]);

  return (
    <aside className="pointer-events-auto absolute left-4 right-4 bottom-24 z-20 mx-auto flex max-h-[42vh] w-full max-w-md flex-col overflow-hidden rounded-[28px] border border-white/15 bg-black/35 shadow-2xl shadow-black/30 backdrop-blur-xl lg:left-auto lg:right-8 lg:top-1/2 lg:bottom-auto lg:mx-0 lg:max-h-[calc(100vh-7rem)] lg:w-[24rem] lg:-translate-y-1/2">
      <div className="border-b border-white/10 px-5 py-4 text-white">
        <p className="font-d2coding text-xs uppercase tracking-[0.3em] text-white/55">
          Backend Garments
        </p>
        <h2 className="mt-2 text-xl font-semibold">실제 백엔드 의류 목록</h2>
        <p className="mt-1 text-sm text-white/65">
          선택한 항목의 `model_url`을 씬에 바로 연결합니다.
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {loading ? (
          <div className="flex min-h-52 items-center justify-center px-6 text-sm text-white/70">
            의류 목록을 불러오는 중입니다.
          </div>
        ) : error ? (
          <div className="flex min-h-52 flex-col items-center justify-center gap-4 px-6 text-center text-white/75">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void loadGarments()}
              className="rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium hover:bg-white/20"
            >
              다시 불러오기
            </button>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <div className="flex flex-col gap-3">
              {items.map((item, index) => {
                const thumbnailSrc =
                  normalizeAssetUrl(item.thumbnail_url) ??
                  FALLBACK_THUMBNAILS[index % FALLBACK_THUMBNAILS.length];
                const isSelected = item.id === selectedId;
                const isPreviewing =
                  isSelected &&
                  normalizeAssetUrl(item.model_url) === activeGarmentUrl;

                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => void activateGarment(item)}
                    className={`flex items-center gap-4 rounded-2xl border p-4 text-left transition ${
                      isSelected
                        ? "border-lime-300/70 bg-lime-300/15 text-white"
                        : "border-white/10 bg-white/5 text-white/90 hover:bg-white/10"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-base font-semibold">
                          {item.name}
                        </p>
                        {checkingId === item.id ? (
                          <span className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-medium text-white/70">
                            확인 중
                          </span>
                        ) : null}
                        {isPreviewing ? (
                          <span className="rounded-full bg-lime-300/20 px-2 py-1 text-[10px] font-medium text-lime-100">
                            씬 반영됨
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm text-white/60">
                        {item.category} · {item.material ?? "소재 정보 없음"}
                      </p>
                      <p className="mt-1 text-sm text-white/75">
                        {formatPrice(item.price)}
                      </p>
                      <p className="mt-2 text-xs text-white/50">
                        {STATUS_LABELS[item.asset_status] ?? item.asset_status}
                      </p>
                    </div>

                    <div className="h-20 w-20 overflow-hidden rounded-2xl border border-white/10 bg-white/90 shadow-inner shadow-black/10">
                      <img
                        src={thumbnailSrc}
                        alt={item.name}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-white/10 px-5 py-4 text-sm text-white/70">
        {selectedItem ? (
          <p>
            선택 중: <span className="font-medium text-white">{selectedItem.name}</span>
          </p>
        ) : (
          <p>선택된 의류가 없습니다.</p>
        )}
        {previewMessage ? (
          <p className="mt-1 text-xs leading-5 text-amber-100/80">
            {previewMessage}
          </p>
        ) : (
          <p className="mt-1 text-xs leading-5 text-white/45">
            준비된 GLB가 있으면 카드 선택만으로 3D 씬에 연결됩니다.
          </p>
        )}
      </div>
    </aside>
  );
}
