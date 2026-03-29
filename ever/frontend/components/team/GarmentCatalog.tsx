"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  ASSET_STATUS_LABELS,
  GARMENT_CATEGORIES,
  GarmentApiError,
  listGarments,
  deleteGarment,
  getCatalogPipelineStatus,
  type GarmentResponse,
  type CatalogPipelineStatus,
  type CatalogArtifact,
} from "@/lib/api/garment";

/* ── 상태 배지 ────────────────────────────────────────────── */

function StatusBadge({ status }: { status: string }) {
  const label = ASSET_STATUS_LABELS[status] ?? status;
  const isReady = status === "ready";
  const isFailed = status.includes("failed");

  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        isReady
          ? "bg-primary/20 text-tertiary"
          : isFailed
            ? "bg-red-100 text-red-600"
            : "bg-eggshell-white text-ink-black/50"
      }`}
    >
      {label}
    </span>
  );
}

/* ── 카테고리 필터 라벨 ───────────────────────────────────── */

const CATEGORY_LABEL_MAP: Record<string, string> = Object.fromEntries(
  GARMENT_CATEGORIES.map((c) => [c.value, c.label]),
);

/* ── 메인 카탈로그 ────────────────────────────────────────── */

export default function GarmentCatalog() {
  const { accessToken } = useAuth();
  const [items, setItems] = useState<GarmentResponse[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchList = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listGarments(accessToken, {
        page,
        size: 12,
        category: category || undefined,
        search: search || undefined,
      });
      setItems(res.items);
      setTotal(res.total);
      setPages(res.pages);
    } catch (e) {
      setError(
        e instanceof GarmentApiError
          ? e.message
          : "의류 목록을 불러올 수 없습니다.",
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, category, search]);

  useEffect(() => {
    void fetchList();
  }, [fetchList]);

  const handleDelete = useCallback(
    async (id: string, name: string) => {
      if (!accessToken) return;
      if (!confirm(`"${name}" 의류를 삭제하시겠습니까?`)) return;
      try {
        await deleteGarment(accessToken, id);
        void fetchList();
      } catch {
        alert("삭제에 실패했습니다.");
      }
    },
    [accessToken, fetchList],
  );

  return (
    <div className="flex flex-col gap-6 px-6 py-8 max-w-5xl mx-auto">
      {/* 헤더 */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <p className="text-base font-semibold tracking-[0.28em] text-tertiary">
            GARMENTS
          </p>
          <h1 className="mt-1 text-2xl font-black text-ink-black">
            의류 관리
          </h1>
        </div>
        <Link
          href="/team/garments/new"
          className="rounded-2xl bg-primary px-6 py-3 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
        >
          + 의류 등록
        </Link>
      </div>

      {/* 필터 */}
      <div className="flex gap-3 flex-wrap">
        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-secondary/60 bg-white px-3 py-2 text-base text-ink-black focus:outline-none focus:ring-2 focus:ring-primary/40"
        >
          <option value="">전체 카테고리</option>
          {GARMENT_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <input
          type="text"
          placeholder="의류명 검색..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-secondary/60 bg-white px-3 py-2 text-base text-ink-black placeholder:text-ink-black/30 focus:outline-none focus:ring-2 focus:ring-primary/40 flex-1 min-w-[180px]"
        />
      </div>

      {/* 에러 */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-600">
          {error}
        </div>
      )}

      {/* 로딩 */}
      {loading && (
        <div className="flex justify-center py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-secondary border-t-primary" />
        </div>
      )}

      {/* 빈 상태 */}
      {!loading && !error && items.length === 0 && (
        <div className="flex flex-col items-center gap-4 py-16 text-center">
          <div className="text-4xl">👗</div>
          <p className="text-ink-black/50 text-base">
            등록된 의류가 없습니다.
          </p>
          <Link
            href="/team/garments/new"
            className="rounded-xl bg-primary/20 px-5 py-2.5 text-base font-semibold text-tertiary transition-colors hover:bg-primary/30"
          >
            첫 의류 등록하기
          </Link>
        </div>
      )}

      {/* 의류 카드 그리드 */}
      {!loading && items.length > 0 && (
        <>
          <p className="text-xs text-ink-black/40">
            총 {total}개 의류
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((item) => (
              <GarmentCard
                key={item.id}
                item={item}
                onDelete={handleDelete}
              />
            ))}
          </div>

          {/* 페이지네이션 */}
          {pages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-secondary/60 px-3 py-1.5 text-base font-semibold text-ink-black/60 disabled:opacity-30 hover:bg-primary/10 transition-colors"
              >
                이전
              </button>
              <span className="text-base text-ink-black/60">
                {page} / {pages}
              </span>
              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-secondary/60 px-3 py-1.5 text-base font-semibold text-ink-black/60 disabled:opacity-30 hover:bg-primary/10 transition-colors"
              >
                다음
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ── 의류 카드 ────────────────────────────────────────────── */

const STAGE_PROGRESS: Record<string, number> = {
  vton: 25,
  trellis: 50,
  unirig: 75,
  masking: 90,
};

const STAGE_LABELS: Record<string, string> = {
  vton: "VTON 생성",
  trellis: "3D 변환",
  unirig: "리깅",
  masking: "마스킹",
};

const ASSET_STATUS_PROGRESS: Record<string, { progress: number; label: string }> = {
  uploaded: { progress: 5, label: "업로드됨" },
  trellis_pending: { progress: 20, label: "3D 변환 대기" },
  trellis_complete: { progress: 40, label: "3D 변환 완료" },
  rigging_pending: { progress: 50, label: "리깅 대기" },
  rigging_in_progress: { progress: 65, label: "리깅 진행 중..." },
  rigging_complete: { progress: 85, label: "리깅 완료" },
  rigging_failed: { progress: 0, label: "리깅 실패" },
  ready: { progress: 100, label: "준비 완료" },
};

function PipelineProgress({ garmentId, assetStatus, accessToken }: { garmentId: string; assetStatus: string; accessToken: string | null }) {
  const [status, setStatus] = useState<CatalogPipelineStatus | null>(null);

  const needsPolling = !["ready", "uploaded"].includes(assetStatus);

  // 1회 조회 + 처리 중이면 폴링
  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const fetchOnce = async () => {
      try {
        const s = await getCatalogPipelineStatus(accessToken, garmentId);
        if (!active) return;
        setStatus(s);
        // processing이면 폴링 시작
        if (s.public_status === "processing") {
          intervalId = setInterval(async () => {
            try {
              const s2 = await getCatalogPipelineStatus(accessToken, garmentId);
              if (!active) return;
              setStatus(s2);
              if (s2.public_status !== "processing" && intervalId) {
                clearInterval(intervalId);
                intervalId = null;
              }
            } catch { /* ignore */ }
          }, 5000);
        }
      } catch { /* ignore */ }
    };

    void fetchOnce();
    return () => { active = false; if (intervalId) clearInterval(intervalId); };
  }, [garmentId, accessToken]);

  const hasCatalog = status && status.public_status !== "none";
  const glbCount = hasCatalog ? status.artifacts.filter((a: CatalogArtifact) => a.artifact_type === "glb").length : 0;

  // catalog pipeline 완료
  if (hasCatalog && status.public_status === "completed") {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-xs">
          <span className="text-ink-black/50">완료 ({status.succeeded ?? 0}개 사이즈)</span>
          <span className="text-ink-black/40">100%</span>
        </div>
        <div className="h-1.5 rounded-full bg-secondary/30 overflow-hidden">
          <div className="h-full rounded-full bg-primary w-full" />
        </div>
        {glbCount > 0 && <p className="text-xs text-primary/70">{glbCount}개 GLB 생성됨</p>}
      </div>
    );
  }

  // catalog pipeline 처리 중
  if (hasCatalog && status.public_status === "processing") {
    const stage = status.current_stage ?? "";
    const progress = STAGE_PROGRESS[stage] ?? 10;
    const label = `${STAGE_LABELS[stage] ?? stage} ${status.current_stage_status === "running" ? "진행 중..." : "대기"}`;
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-xs">
          <span className="text-ink-black/50">{label}</span>
          <span className="text-ink-black/40">{progress}%</span>
        </div>
        <div className="h-1.5 rounded-full bg-secondary/30 overflow-hidden">
          <div className="h-full rounded-full bg-tertiary transition-all duration-500" style={{ width: `${progress}%` }} />
        </div>
      </div>
    );
  }

  // catalog pipeline 실패
  if (hasCatalog && status.public_status === "failed") {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-xs text-red-500 font-semibold">파이프라인 실패</span>
        <div className="h-1.5 rounded-full bg-red-200 overflow-hidden" />
      </div>
    );
  }

  // catalog pipeline 없고 asset_status가 처리 중
  if (!hasCatalog && needsPolling) {
    const info = ASSET_STATUS_PROGRESS[assetStatus] ?? { progress: 0, label: assetStatus };
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-xs">
          <span className="text-ink-black/50">{info.label}</span>
          <span className="text-ink-black/40">{info.progress}%</span>
        </div>
        <div className="h-1.5 rounded-full bg-secondary/30 overflow-hidden">
          <div className="h-full rounded-full bg-tertiary" style={{ width: `${info.progress}%` }} />
        </div>
      </div>
    );
  }

  // ready/uploaded + catalog 없음 → 아무것도 안 보임
  return null;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className={isFailed ? "text-red-500 font-semibold" : "text-ink-black/50"}>
          {stageLabel}
        </span>
        {!isFailed && <span className="text-ink-black/40">{progress}%</span>}
      </div>
      <div className="h-1.5 rounded-full bg-secondary/30 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            isCompleted ? "bg-primary" : isFailed ? "bg-red-400" : "bg-tertiary"
          }`}
          style={{ width: `${progress}%` }}
        />
      </div>
      {isCompleted && glbCount > 0 && (
        <p className="text-xs text-primary/70 mt-0.5">
          {glbCount}개 GLB 생성됨
        </p>
      )}
    </div>
  );
}

function GarmentCard({
  item,
  onDelete,
}: {
  item: GarmentResponse;
  onDelete: (id: string, name: string) => void;
}) {
  const { accessToken } = useAuth();
  const categoryLabel = CATEGORY_LABEL_MAP[item.category] ?? item.category;
  const isProcessing = !["ready", "uploaded"].includes(item.asset_status) || item.asset_status === "uploaded";

  return (
    <div className="rounded-2xl border border-secondary/70 bg-white/90 p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-bold text-ink-black truncate">
            {item.name}
          </h3>
          <p className="text-xs text-ink-black/50 mt-0.5">{categoryLabel}</p>
        </div>
        <StatusBadge status={item.asset_status} />
      </div>

      {item.description && (
        <p className="text-base text-ink-black/55 line-clamp-2">
          {item.description}
        </p>
      )}

      <PipelineProgress garmentId={item.id} assetStatus={item.asset_status} accessToken={accessToken} />

      <div className="flex items-center gap-2 mt-auto pt-2 border-t border-secondary/30">
        <span className="text-xs text-ink-black/35">
          {new Date(item.created_at).toLocaleDateString("ko-KR")}
        </span>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => onDelete(item.id, item.name)}
          className="text-xs text-red-400 hover:text-red-600 font-semibold transition-colors"
        >
          삭제
        </button>
      </div>
    </div>
  );
}
