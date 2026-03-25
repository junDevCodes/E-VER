"use client";

import { useEffect, useMemo, useState } from "react";
import {
  EverClient,
  type GarmentDetail,
  type GarmentSummary,
  useEverStore,
} from "@ssafy-mhk/e-ver";

type PanelState = "loading" | "ready" | "error";

const FALLBACK_THUMBNAILS = [
  "/images/cloth1.png",
  "/images/cloth2.png",
  "/images/cloth3.png",
];

const STATUS_LABELS: Record<string, string> = {
  uploaded: "이미지 업로드 완료",
  trellis_pending: "3D 메쉬 생성 대기",
  trellis_complete: "기본 메쉬 준비됨",
  rigging_pending: "리깅 대기",
  rigging_in_progress: "리깅 진행 중",
  rigging_complete: "리깅 완료",
  rigging_failed: "리깅 실패",
  rigging_fallback: "폴백 메쉬 사용 가능",
  ready: "3D 모델 준비 완료",
};

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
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

function pickPreviewUrl(
  client: EverClient,
  garment: GarmentSummary | GarmentDetail,
): string | null {
  const variants = "variants" in garment ? garment.variants : [];
  return client.pickGarmentModelUrl({
    model_url: garment.model_url,
    variants,
  });
}

export default function ClothingList() {
  const client = useMemo(
    () => new EverClient(process.env.NEXT_PUBLIC_EVER_API_BASE_URL ?? "/api/v1"),
    [],
  );
  const { activeGarmentUrl, setActiveGarmentUrl } = useEverStore();

  const [status, setStatus] = useState<PanelState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<GarmentSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [previewMessage, setPreviewMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadGarments() {
      setStatus("loading");
      setError(null);

      try {
        const response = await client.listGarments({ size: 24 });
        const activeItems = response.items.filter((item) => item.is_active);

        if (cancelled) {
          return;
        }

        setItems(activeItems);
        setStatus("ready");

        const firstPreviewable = activeItems.find((item) =>
          Boolean(pickPreviewUrl(client, item)),
        );
        if (firstPreviewable) {
          const initialUrl = pickPreviewUrl(client, firstPreviewable);
          setSelectedId(firstPreviewable.id);
          setActiveGarmentUrl(initialUrl);
        }
      } catch (error) {
        if (cancelled) {
          return;
        }

        setError(getErrorMessage(error, "의류 목록을 불러오지 못했습니다."));
        setStatus("error");
      }
    }

    void loadGarments();

    return () => {
      cancelled = true;
    };
  }, [client, setActiveGarmentUrl]);

  async function activateGarment(item: GarmentSummary) {
    setSelectedId(item.id);
    setCheckingId(item.id);
    setPreviewMessage(null);

    try {
      let previewUrl = pickPreviewUrl(client, item);

      if (!previewUrl) {
        const detail = await client.getGarment(item.id);
        previewUrl = pickPreviewUrl(client, detail);
      }

      if (!previewUrl) {
        setActiveGarmentUrl(null);
        setPreviewMessage(
          STATUS_LABELS[item.asset_status]
            ? `${STATUS_LABELS[item.asset_status]} 상태라 아직 GLB를 표시할 수 없습니다.`
            : "백엔드에 표시 가능한 GLB가 아직 없습니다.",
        );
        return;
      }

      setActiveGarmentUrl(previewUrl);
      setPreviewMessage("백엔드에서 받은 GLB를 3D 씬에 연결했습니다.");
    } catch (error) {
      setPreviewMessage(
        getErrorMessage(error, "의류 상세 정보를 확인하지 못했습니다."),
      );
    } finally {
      setCheckingId(null);
    }
  }

  const selectedItem = items.find((item) => item.id === selectedId) ?? null;

  return (
    <aside className="absolute right-6 top-6 z-30 flex h-[min(720px,calc(100vh-3rem))] w-[min(380px,calc(100vw-3rem))] flex-col overflow-hidden rounded-[28px] border border-white/12 bg-slate-950/78 text-white shadow-2xl shadow-black/40 backdrop-blur-xl">
      <div className="border-b border-white/10 px-5 py-4">
        <p className="text-xs uppercase tracking-[0.3em] text-cyan-200/70">
          Garment Catalog
        </p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight">
          백엔드 의류 3D 모델
        </h2>
        <p className="mt-2 text-sm leading-6 text-white/65">
          공개 상품 목록 API에서 모델 정보를 받아오고, 준비된 GLB를 즉시 씬에 반영합니다.
        </p>
      </div>

      {status === "loading" ? (
        <div className="px-5 py-5 text-sm text-white/70">
          의류 카탈로그를 불러오는 중입니다.
        </div>
      ) : null}

      {status === "error" ? (
        <div className="px-5 py-5 text-sm text-rose-100">{error}</div>
      ) : null}

      {status === "ready" ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <div className="flex flex-col gap-3">
            {items.map((item, index) => {
              const thumbnailSrc =
                item.thumbnail_url ??
                FALLBACK_THUMBNAILS[index % FALLBACK_THUMBNAILS.length];
              const isSelected = item.id === selectedId;
              const isPreviewing =
                pickPreviewUrl(client, item) === activeGarmentUrl;

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => void activateGarment(item)}
                  className={`flex items-center gap-4 rounded-[22px] border p-4 text-left transition ${
                    isSelected
                      ? "border-cyan-300/60 bg-cyan-300/12"
                      : "border-white/10 bg-white/5 hover:bg-white/10"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-base font-semibold text-white">
                        {item.name}
                      </p>
                      {checkingId === item.id ? (
                        <span className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-medium text-white/70">
                          확인 중
                        </span>
                      ) : null}
                      {isPreviewing ? (
                        <span className="rounded-full bg-cyan-300/20 px-2 py-1 text-[10px] font-medium text-cyan-100">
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
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={thumbnailSrc}
                      alt={item.name}
                      width={80}
                      height={80}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="border-t border-white/10 px-5 py-4 text-sm text-white/70">
        {selectedItem ? (
          <p>
            선택 중:{" "}
            <span className="font-medium text-white">{selectedItem.name}</span>
          </p>
        ) : (
          <p>선택된 의류가 없습니다.</p>
        )}

        {previewMessage ? (
          <p className="mt-1 text-xs leading-5 text-cyan-100/80">
            {previewMessage}
          </p>
        ) : (
          <p className="mt-1 text-xs leading-5 text-white/45">
            준비된 GLB가 있는 의류를 선택하면 씬에 바로 연결됩니다.
          </p>
        )}
      </div>
    </aside>
  );
}
