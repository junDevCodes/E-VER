"use client";

import Image from "next/image";
import Link from "next/link";
import {
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Camera,
  CameraOff,
  ChevronRight,
  Heart,
  PanelRightClose,
  PanelRightOpen,
  ScanLine,
  Search,
  Share2,
  Shirt,
  ShoppingBag,
  UserRound,
  ZoomIn,
} from "lucide-react";

import {
  getShowcaseColorVariants,
  getShowcaseProduct,
  hasShowcaseProduct,
  recommendedProducts,
  resolveShowcaseGarmentModelUrl,
  sizeOptions,
  showcaseProducts,
  type ShowcaseProduct,
} from "@/components/showcase/data";
import VirtualFittingScene from "@/components/home/VirtualFittingScene";
import { ProductArtwork } from "@/components/showcase/ShowcasePrimitives";
import { useLiveFitRecommendation } from "@/hooks/showcase/useLiveFitRecommendation";
import {
  formatAccuracyGrade,
  formatConfidenceScore,
  formatFitDescription,
  formatMeasuredAt,
  formatMeasurementMethod,
} from "@/lib/ar/measurement/measurementMetadata";
import { useAppStore } from "@/lib/ar/store";
import {
  clampRecommendationSize,
  compareSelectedSizeToRecommendation,
  DEFAULT_SHOWCASE_REFERENCE_HEIGHT_CM,
  formatMeasurementValue,
  isShowcaseSupportedSize,
  SHOWCASE_FIT_SUMMARY,
  type ShowcaseSupportedSize,
} from "@/lib/showcase/fitRecommendation";
import { buildShowcaseFitHref } from "@/lib/showcase/fitHref";

type FitTool = "profile" | "garment" | "zoom";

function ProductThumb({
  product,
  className,
}: {
  product: ShowcaseProduct;
  className?: string;
}) {
  if (product.imageSrc) {
    return (
      <Image
        src={product.imageSrc}
        alt={product.name}
        fill
        sizes="(min-width: 1280px) 140px, 35vw"
        className={`object-contain ${className ?? ""}`}
      />
    );
  }

  return (
    <ProductArtwork
      type={product.imageType}
      color={product.color}
      className={`h-full w-full bg-[#f3f4f6] ${className ?? ""}`}
    />
  );
}

function StyledCard({ product }: { product: ShowcaseProduct }) {
  const href = hasShowcaseProduct(product.slug) ? `/showcase/${product.slug}` : null;
  const content = (
    <div className="space-y-3">
      <div className="relative aspect-[4/5] overflow-hidden bg-[#f3f4f6]">
        {product.imageSrc ? (
          <Image
            src={product.imageSrc}
            alt={product.name}
            fill
            sizes="(min-width: 1024px) 18vw, 45vw"
            className="object-contain p-4 transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <ProductArtwork
            type={product.imageType}
            color={product.color}
            className="h-full w-full bg-[#f3f4f6]"
          />
        )}
      </div>
      <div className="space-y-1">
        <p className="text-[10px] font-medium tracking-[0.12em] text-[#9ca3af]">
          {product.brand}
        </p>
        <p className="text-[12px] font-semibold tracking-[-0.03em] text-[#16181c]">
          {product.name}
        </p>
        <p className="text-[11px] font-semibold text-[#111]">{product.price}</p>
      </div>
    </div>
  );

  if (!href) {
    return <div className="block opacity-85">{content}</div>;
  }

  return (
    <Link href={href} className="group block">
      {content}
    </Link>
  );
}

function FitRecommendationPanel({
  product,
  selectedSize,
  referenceHeightCm,
  onReferenceHeightChange,
  weightKg,
  onWeightChange,
  measurements,
  sizeRecommendation,
  updatedAt,
  stableProgress,
  status,
  statusLabel,
  onApplyRecommendedSize,
  compact = false,
  onToggle,
}: {
  product: ShowcaseProduct;
  selectedSize: ShowcaseSupportedSize;
  referenceHeightCm: number;
  onReferenceHeightChange: (heightCm: number) => void;
  weightKg: number | null;
  onWeightChange: (weightKg: number | null) => void;
  measurements: ReturnType<typeof useLiveFitRecommendation>["measurements"];
  sizeRecommendation: ReturnType<typeof useLiveFitRecommendation>["sizeRecommendation"];
  updatedAt: string | null;
  stableProgress: number;
  status: ReturnType<typeof useLiveFitRecommendation>["status"];
  statusLabel: string;
  onApplyRecommendedSize?: () => void;
  compact?: boolean;
  onToggle?: () => void;
}) {
  const summary = SHOWCASE_FIT_SUMMARY[selectedSize];
  const recommendationDisplaySize = sizeRecommendation
    ? clampRecommendationSize(sizeRecommendation.size)
    : null;
  const sizeComparison = recommendationDisplaySize
    ? compareSelectedSizeToRecommendation(selectedSize, recommendationDisplaySize)
    : null;
  const isRecommendationClamped =
    sizeRecommendation !== null &&
    recommendationDisplaySize !== null &&
    sizeRecommendation.size !== recommendationDisplaySize;
  const canApplyRecommendation =
    recommendationDisplaySize !== null &&
    recommendationDisplaySize !== selectedSize &&
    onApplyRecommendedSize;

  return (
    <aside
      className={`space-y-7 ${
        compact
          ? "border-t border-[#e5e7eb] pt-8"
          : "relative xl:min-h-[760px] xl:border-l xl:border-[#ededed] xl:pl-8"
      }`}
    >
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[12px] font-semibold tracking-[0.16em] text-[#6b7280]">
            핏 추천
          </h2>
          {onToggle ? (
            <button
              type="button"
              onClick={onToggle}
              className="flex h-7 w-7 items-center justify-center border border-[#d7dce2] text-[#7e8794] transition hover:border-[#b8c0cb] hover:text-[#111]"
              aria-label="핏 추천 숨기기"
            >
              <PanelRightClose size={14} strokeWidth={1.8} />
            </button>
          ) : (
            <div className="h-4 w-4 rounded-sm border border-[#d7dce2]" />
          )}
        </div>
        <div className="border border-[#eceff3] bg-[#f7f8fa] px-6 py-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] tracking-[0.12em] text-[#a1a8b3]">
                LIVE RECOMMENDATION
              </p>
              <div className="mt-3 flex items-end gap-3">
                <span className="text-[48px] font-semibold tracking-[-0.08em] text-[#171a1f]">
                  {recommendationDisplaySize ?? "--"}
                </span>
                <div className="pb-2 text-[11px] leading-5 text-[#8b93a0]">
                  <p>
                    {sizeRecommendation
                      ? formatFitDescription(sizeRecommendation.fitDescription)
                      : "대기 중"}
                  </p>
                  <p>추천 핏</p>
                </div>
              </div>
            </div>
            <div className="rounded-full border border-[#d7dde3] px-3 py-1 text-[10px] font-semibold tracking-[0.1em] text-[#6f7985]">
              {formatConfidenceScore(sizeRecommendation?.confidence)}
            </div>
          </div>
          <p className="mt-4 text-[12px] leading-6 text-[#6b7280]">{statusLabel}</p>
          {status === "stabilizing" || status === "evaluating" ? (
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between text-[10px] tracking-[0.12em] text-[#9aa2ad]">
                <span>안정화 진행</span>
                <span>{Math.round(stableProgress * 100)}%</span>
              </div>
              <div className="h-[3px] bg-[#e4e8ed]">
                <div
                  className="h-full bg-[#6d7683] transition-[width] duration-300"
                  style={{ width: `${Math.round(stableProgress * 100)}%` }}
                />
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section className="space-y-5 text-[12px] text-[#4b5563]">
        <div className="border-b border-[#eceff3] pb-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[10px] tracking-[0.12em] text-[#a0a7b2]">입력 정보</p>
            <span className="text-[10px] tracking-[0.12em] text-[#9aa2ad]">
              실시간 측정 기준
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-[11px] text-[#7b8592]">
              키 (cm)
              <input
                type="number"
                inputMode="decimal"
                min={100}
                max={250}
                value={referenceHeightCm}
                onChange={(event) => {
                  const nextValue = event.currentTarget.valueAsNumber;
                  if (Number.isFinite(nextValue)) {
                    onReferenceHeightChange(Math.max(100, Math.min(250, nextValue)));
                  }
                }}
                className="mt-2 h-10 w-full border border-[#d7dde3] bg-white px-3 text-[12px] text-[#111827] outline-none transition focus:border-[#111]"
              />
            </label>
            <label className="text-[11px] text-[#7b8592]">
              체중 (kg)
              <input
                type="number"
                inputMode="decimal"
                min={20}
                max={300}
                value={weightKg ?? ""}
                onChange={(event) => {
                  const nextValue = event.currentTarget.valueAsNumber;
                  onWeightChange(Number.isFinite(nextValue) ? nextValue : null);
                }}
                placeholder="선택 입력"
                className="mt-2 h-10 w-full border border-[#d7dde3] bg-white px-3 text-[12px] text-[#111827] outline-none transition placeholder:text-[#b1b7c0] focus:border-[#111]"
              />
            </label>
          </div>
        </div>
        <div className="border-b border-[#eceff3] pb-4">
          <p className="mb-3 text-[10px] tracking-[0.12em] text-[#a0a7b2]">
            라이브 신체 측정
          </p>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span>어깨 너비</span>
              <span className="text-[#111827]">
                {formatMeasurementValue(measurements?.shoulderWidthCm ?? null)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>가슴 둘레</span>
              <span className="text-[#111827]">
                {formatMeasurementValue(measurements?.chestCircumferenceCm ?? null)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>허리 둘레</span>
              <span className="text-[#111827]">
                {formatMeasurementValue(measurements?.waistCircumferenceCm ?? null)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>팔 길이</span>
              <span className="text-[#111827]">
                {formatMeasurementValue(measurements?.armLengthCm ?? null)}
              </span>
            </div>
          </div>
        </div>
        <div className="border-b border-[#eceff3] pb-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[10px] tracking-[0.12em] text-[#a0a7b2]">
              현재 선택 비교
            </p>
            {sizeComparison ? (
              <span className="text-[10px] tracking-[0.12em] text-[#8f98a3]">
                {sizeComparison.badge}
              </span>
            ) : null}
          </div>
          {sizeComparison ? (
            <>
              <p className="leading-6 text-[#6b7280]">{sizeComparison.description}</p>
              {canApplyRecommendation ? (
                <button
                  type="button"
                  onClick={onApplyRecommendedSize}
                  className="mt-4 inline-flex h-10 items-center justify-center border border-[#111] px-4 text-[11px] font-semibold tracking-[0.08em] text-[#111]"
                >
                  추천 사이즈 적용
                </button>
              ) : null}
            </>
          ) : (
            <p className="leading-6 text-[#6b7280]">
              카메라가 안정되면 현재 선택과 추천 사이즈를 바로 비교해 드립니다.
            </p>
          )}
          {isRecommendationClamped ? (
            <p className="mt-3 text-[11px] leading-6 text-[#8d96a3]">
              실측 추천은 2XL이지만 현재 쇼케이스 옵션에는 XL까지만 제공되어 XL로
              안내합니다.
            </p>
          ) : null}
        </div>
        <div className="border-b border-[#eceff3] pb-4">
          <p className="mb-3 text-[10px] tracking-[0.12em] text-[#a0a7b2]">
            현재 선택 사이즈 정보
          </p>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span>{summary.fitTone}</span>
              <span className="text-[#111827]">{summary.shoulderWidthCm.toFixed(1)} cm</span>
            </div>
            <div className="flex items-center justify-between">
              <span>{summary.silhouette}</span>
              <span className="text-[#111827]">{summary.chestWidthCm.toFixed(1)} cm</span>
            </div>
          </div>
          <p className="mt-3 leading-6 text-[#6b7280]">{summary.recommendation}</p>
        </div>
        <div>
          <p className="mb-3 text-[10px] tracking-[0.12em] text-[#a0a7b2]">
            측정 메타데이터
          </p>
          <div className="space-y-3 text-[11px] text-[#7b8592]">
            <div className="flex items-center justify-between">
              <span>정확도</span>
              <span className="text-[#111827]">
                {formatAccuracyGrade(measurements?.accuracyGrade)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>측정 방식</span>
              <span className="text-[#111827]">
                {formatMeasurementMethod(measurements?.measurementMethod)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>최근 갱신</span>
              <span className="text-[#111827]">
                {formatMeasuredAt(updatedAt ?? measurements?.measuredAt)}
              </span>
            </div>
          </div>
        </div>
      </section>

      <Link
        href={`/showcase/${product.slug}`}
        className="flex items-center justify-between border-t border-[#eceff3] pt-5 text-[12px] font-medium text-[#7c8795]"
      >
        <span>상품 상세 보기</span>
        <ChevronRight size={14} />
      </Link>
    </aside>
  );
}

function FitCameraStage({
  product,
  selectedColor,
  isCameraOn,
  onToggleCamera,
  onCameraFailure,
}: {
  product: ShowcaseProduct;
  selectedColor: string;
  isCameraOn: boolean;
  onToggleCamera: () => void;
  onCameraFailure: () => void;
}) {
  const [activeTool, setActiveTool] = useState<FitTool>("profile");
  const cameraError = useAppStore((state) => state.webcamError);
  const garmentUrl = resolveShowcaseGarmentModelUrl(product);

  // 새로운 카메라 에러 발생 시 스토어 구독 콜백으로 카메라 비활성화
  useEffect(() => {
    return useAppStore.subscribe((state, prevState) => {
      if (state.webcamError && state.webcamError !== prevState.webcamError) {
        onCameraFailure();
      }
    });
  }, [onCameraFailure]);

  const stageTools = [
    { id: "profile", icon: UserRound, label: "profile" },
    { id: "garment", icon: Shirt, label: "garment" },
    { id: "zoom", icon: ZoomIn, label: "zoom" },
  ] as const;

  return (
    <div className="relative mx-auto aspect-[3/5] w-full max-w-[560px] overflow-hidden border border-[#dadddf] bg-[#d9d9d7]">
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.38)_0%,rgba(221,221,221,0.24)_100%)]" />
      <div
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
          isCameraOn ? "opacity-100" : "opacity-0"
        }`}
      >
        <VirtualFittingScene
          garmentUrlOverride={garmentUrl}
          enabled={isCameraOn}
          enableBackgroundMeasurement
          className="absolute inset-0"
        />
      </div>

      <div className="absolute inset-x-[14%] top-[7%] bottom-[7%] border border-white/45" />
      <div className="absolute left-[50%] top-[10%] h-[80%] w-px -translate-x-1/2 bg-white/40" />
      <div className="absolute left-[50%] top-[10%] h-[80%] w-[48%] -translate-x-1/2 rounded-[48%] border border-white/16" />

      <div className="absolute left-5 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-3">
        {stageTools.map((tool) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;

          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => setActiveTool(tool.id)}
              className={`flex h-11 w-11 items-center justify-center border text-[#616874] transition ${
                isActive
                  ? "border-[#111] bg-white text-[#111]"
                  : "border-[#d7dce2] bg-white/88 hover:bg-white"
              }`}
              aria-label={tool.label}
            >
              <Icon size={17} strokeWidth={1.8} />
            </button>
          );
        })}
      </div>

      <div className="absolute left-5 top-5 z-20 flex items-center gap-3 rounded-full bg-white/78 px-4 py-2 backdrop-blur-sm">
        <div className="relative h-11 w-11 overflow-hidden rounded-full bg-[#eff1f3]">
          <ProductThumb product={product} className="p-2" />
        </div>
        <div>
          <p className="text-[10px] tracking-[0.12em] text-[#98a1ac]">selected item</p>
          <p className="text-[13px] font-semibold tracking-[-0.03em] text-[#16181d]">
            {product.name}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onToggleCamera}
        className="absolute right-5 top-5 z-20 inline-flex h-11 items-center gap-2 bg-[#111] px-4 text-[11px] font-semibold tracking-[0.08em] text-white"
      >
        {isCameraOn ? <Camera size={15} /> : <CameraOff size={15} />}
        {isCameraOn ? "CAMERA ON" : "CAMERA OFF"}
      </button>

      <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between bg-[linear-gradient(180deg,rgba(16,18,22,0)_0%,rgba(16,18,22,0.38)_100%)] px-6 py-6 text-white/90">
        <div>
          <p className="text-[10px] tracking-[0.14em] text-white/60">LIVE FIT PREVIEW</p>
          <p className="mt-2 text-[12px] leading-6 text-white/80">
            Live fitting preview is synced with the selected color {selectedColor}.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full bg-white/14 px-4 py-2 text-[11px] backdrop-blur-sm">
          <ScanLine size={14} />
          <span>body alignment active</span>
        </div>
      </div>

      {!isCameraOn ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#cfd2d6]/85 px-8 text-center">
          <div className="max-w-[360px] space-y-3">
            <p className="text-[22px] font-semibold tracking-[-0.04em] text-[#171a1f]">
              Camera preview is off
            </p>
            <p className="text-[13px] leading-6 text-[#5e6672]">
              {cameraError ??
                "Turn the camera back on to continue the live fitting preview."}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ShowcaseFitPage({
  product,
  compactSidebar = false,
}: {
  product: ShowcaseProduct;
  compactSidebar?: boolean;
}) {
  const searchParams = useSearchParams();
  const initialSize = searchParams.get("size");
  const defaultSize =
    initialSize && isShowcaseSupportedSize(initialSize) ? initialSize : "M";
  const pathname = usePathname();
  const fitRouteSuffix = pathname.endsWith("/side-hide") ? "/fit/side-hide" : "/fit";

  return (
    <ShowcaseFitPageContent
      product={product}
      compactSidebar={compactSidebar}
      defaultSize={defaultSize}
      fitRouteSuffix={fitRouteSuffix}
    />
  );
}

function ShowcaseFitPageContent({
  product,
  compactSidebar,
  defaultSize,
  fitRouteSuffix,
}: {
  product: ShowcaseProduct;
  compactSidebar: boolean;
  defaultSize: ShowcaseSupportedSize;
  fitRouteSuffix: string;
}) {
  const router = useRouter();
  const [activeProduct, setActiveProduct] = useState(product);
  const [selectedSize, setSelectedSize] = useState<ShowcaseSupportedSize>(defaultSize);
  const [isAnalysisHidden, setIsAnalysisHidden] = useState(compactSidebar);
  const [referenceHeightCm, setReferenceHeightCm] = useState(
    DEFAULT_SHOWCASE_REFERENCE_HEIGHT_CM,
  );
  const [weightKg, setWeightKg] = useState<number | null>(null);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const variantProducts = useMemo(
    () => getShowcaseColorVariants(activeProduct),
    [activeProduct],
  );
  const selectedColor = activeProduct.color;

  const {
    measurements,
    sizeRecommendation,
    updatedAt,
    stableProgress,
    status,
    statusLabel,
  } = useLiveFitRecommendation({
    enabled: isCameraOn,
    referenceHeightCm,
    weightKg,
  });
  const liveRecommendedSize = sizeRecommendation
    ? clampRecommendationSize(sizeRecommendation.size)
    : null;

  const fitHref = useMemo(
    () =>
      buildShowcaseFitHref({
        slug: activeProduct.slug,
        fitRouteSuffix,
        size: selectedSize,
        color: selectedColor,
      }),
    [activeProduct.slug, fitRouteSuffix, selectedColor, selectedSize],
  );

  const recommendationSet = recommendedProducts.slice(0, 3);
  const layoutClassName = isAnalysisHidden
    ? "grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
    : "grid gap-8 xl:grid-cols-[minmax(360px,0.92fr)_minmax(420px,1fr)_290px]";

  useEffect(() => {
    setActiveProduct(product);
  }, [product]);

  useEffect(() => {
    setSelectedSize(defaultSize);
  }, [defaultSize, product.slug]);

  useEffect(() => {
    setIsAnalysisHidden(compactSidebar);
  }, [compactSidebar]);

  useEffect(() => {
    const handlePopState = () => {
      const pathnameMatch = window.location.pathname.match(
        /^\/showcase\/([^/]+)\/fit(?:\/side-hide)?$/,
      );
      const nextSlug = pathnameMatch?.[1];
      const nextProduct = nextSlug ? getShowcaseProduct(nextSlug) : null;
      const nextSize = new URLSearchParams(window.location.search).get("size");

      if (nextProduct) {
        setActiveProduct(nextProduct);
      }

      if (nextSize && isShowcaseSupportedSize(nextSize)) {
        setSelectedSize(nextSize);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  useEffect(() => {
    showcaseProducts.forEach((showcaseProduct) => {
      router.prefetch(
        buildShowcaseFitHref({
          slug: showcaseProduct.slug,
          fitRouteSuffix,
          size: selectedSize,
        }),
      );
    });
  }, [fitRouteSuffix, router, selectedSize]);

  const updateActiveProduct = (
    nextProduct: ShowcaseProduct,
    historyMode: "push" | "replace",
  ) => {
    setActiveProduct(nextProduct);

    const nextHref = buildShowcaseFitHref({
      slug: nextProduct.slug,
      fitRouteSuffix,
      size: selectedSize,
      color: nextProduct.color,
    });

    if (historyMode === "push") {
      window.history.pushState(window.history.state, "", nextHref);
      return;
    }

    window.history.replaceState(window.history.state, "", nextHref);
  };

  return (
    <div className="min-h-screen bg-white text-[#111]">
      <header className="bg-[#1c1c1c] text-white">
        <div className="mx-auto flex h-[58px] max-w-[1720px] items-center justify-between px-4 md:px-8">
          <Link href="/showcase" className="flex items-end">
            <span className="text-[22px] font-extrabold uppercase leading-none tracking-[-0.08em]">
              SSASINSA
            </span>
          </Link>
          <div className="flex items-center gap-3 text-white/90">
            <Link
              href="/"
              className="flex items-center gap-1.5 rounded-full bg-white/12 px-4 py-1.5 text-[11px] font-semibold tracking-[0.06em] text-white transition hover:bg-white/20"
            >
              E-VER
              <span className="text-[9px] text-white/60">→</span>
            </Link>
            <Search size={14} strokeWidth={1.8} />
            <Heart size={14} strokeWidth={1.8} />
            <ShoppingBag size={14} strokeWidth={1.8} />
            <Share2 size={14} strokeWidth={1.8} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1720px] px-4 pb-14 pt-6 md:px-8 md:pb-20 md:pt-8">
        <div className={layoutClassName}>
          <aside className="space-y-8 xl:pr-4">
            <div className="grid items-start gap-6 md:grid-cols-[160px_minmax(0,1fr)]">
              <div className="relative aspect-[3/4.6] w-full overflow-hidden bg-[#f5f6f7]">
                <ProductThumb product={activeProduct} className="p-4" />
              </div>

              <div className="space-y-6">
                <div className="space-y-2">
                  <p className="text-[10px] font-medium tracking-[0.16em] text-[#96a0ab]">
                    {activeProduct.brand}
                  </p>
                  <h1 className="text-[32px] font-semibold uppercase leading-[0.96] tracking-[-0.08em] text-[#111317]">
                    {activeProduct.name}
                  </h1>
                  <p className="text-[28px] font-semibold tracking-[-0.05em] text-[#171a1f]">
                    {activeProduct.price}
                  </p>
                </div>

                <div className="space-y-3">
                  <p className="text-[11px] font-semibold tracking-[0.12em] text-[#8b95a1]">
                    COLOR
                  </p>
                  <div className="flex gap-2">
                    {variantProducts.map((variant, index) => (
                      <button
                        key={variant.slug}
                        type="button"
                        onClick={() => {
                          if (variant.slug === activeProduct.slug) {
                            return;
                          }

                          updateActiveProduct(variant, "replace");
                        }}
                        className={`h-7 w-7 border transition ${
                          variant.slug === activeProduct.slug
                            ? "border-[#111] ring-2 ring-[#111]/10"
                            : "border-[#d7dde3]"
                        }`}
                        style={{ backgroundColor: variant.color }}
                        aria-label={`color-${index + 1}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold tracking-[0.12em] text-[#8b95a1]">
                      SIZE
                    </p>
                    <span className="text-[10px] tracking-[0.12em] text-[#a1a8b3]">
                      {liveRecommendedSize
                        ? `AI recommend ${liveRecommendedSize}`
                        : `selected ${selectedSize}`}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {sizeOptions.map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setSelectedSize(size as ShowcaseSupportedSize)}
                        className={`h-11 border text-[12px] font-semibold transition ${
                          size === selectedSize
                            ? "border-[#111] bg-[#111] text-white"
                            : "border-[#d9dfe6] text-[#67707c]"
                        }`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <button className="h-12 w-full bg-[#111] text-[12px] font-semibold tracking-[0.08em] text-white">
                    Add to cart
                  </button>
                  <Link
                    href={fitHref}
                    className="flex h-12 items-center justify-center border border-[#d9dfe6] text-[12px] font-semibold text-[#171a1f]"
                  >
                    Start fitting
                  </Link>
                </div>
              </div>
            </div>

            <section className="border-t border-[#eceff3] pt-7">
              <div className="mb-6">
                <h2 className="text-[15px] font-semibold tracking-[0.12em] text-[#8f98a3]">
                  OTHER FITTINGS
                </h2>
                <p className="mt-2 text-[11px] leading-6 text-[#9ba3ad]">
                  다른 의류도 피팅해 보세요.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {[
                  { slug: "oversized-logo-hoodie", name: "Oversized logo hoodie", price: "$89.00", image: "/product/oversized-logo-hoodie/front.webp" },
                  { slug: "extreme-sweatshirt-brown", name: "Extreme sweat shirt", price: "$88.00", image: "/product/extreme-sweatshirt-brown/front.webp" },
                  { slug: "extreme-sweatshirt-cream", name: "Extreme sweat shirt", price: "$88.00", image: "/product/extreme-sweatshirt-cream/front.webp" },
                  { slug: "extreme-sweatshirt-lavender", name: "Extreme sweat shirt", price: "$88.00", image: "/product/extreme-sweatshirt-lavender/front.webp" },
                ]
                  .filter((item) => item.slug !== activeProduct.slug)
                  .slice(0, 3)
                  .map((item) => (
                    <Link
                      key={item.slug}
                      href={buildShowcaseFitHref({
                        slug: item.slug,
                        fitRouteSuffix,
                        size: selectedSize,
                      })}
                      className="group block"
                      onClick={(event) => {
                        if (
                          event.defaultPrevented ||
                          event.button !== 0 ||
                          event.metaKey ||
                          event.ctrlKey ||
                          event.shiftKey ||
                          event.altKey
                        ) {
                          return;
                        }

                        const nextProduct = getShowcaseProduct(item.slug);
                        if (!nextProduct) {
                          return;
                        }

                        event.preventDefault();
                        updateActiveProduct(nextProduct, "push");
                      }}
                    >
                      <div className="space-y-3">
                        <div className="relative aspect-[4/5] overflow-hidden bg-[#f3f4f6]">
                          <Image
                            src={item.image}
                            alt={item.name}
                            fill
                            sizes="(min-width: 1024px) 18vw, 45vw"
                            className="object-contain p-4 transition duration-300 group-hover:scale-[1.02]"
                          />
                        </div>
                        <div className="space-y-1">
                          <p className="text-[10px] font-medium tracking-[0.12em] text-[#9ca3af]">ZAVANAS</p>
                          <p className="text-[12px] font-semibold tracking-[-0.03em] text-[#16181c]">{item.name}</p>
                          <p className="text-[11px] font-semibold text-[#111]">{item.price}</p>
                        </div>
                      </div>
                    </Link>
                  ))}
              </div>
            </section>

            <section className="border-t border-[#eceff3] pt-7">
              <div className="mb-6">
                <h2 className="text-[15px] font-semibold tracking-[0.12em] text-[#8f98a3]">
                  STYLE WITH
                </h2>
                <p className="mt-2 text-[11px] leading-6 text-[#9ba3ad]">
                  Recommended items that pair naturally with the current fitting item.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {recommendationSet.map((item) => (
                  <StyledCard key={item.slug} product={item} />
                ))}
              </div>
            </section>
          </aside>

          <section className="space-y-8">
            {isAnalysisHidden ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setIsAnalysisHidden(false)}
                  className="flex h-10 w-10 items-center justify-center border border-[#d6dce3] bg-white text-[#3b4450] transition hover:border-[#b8c0cb] hover:text-[#111]"
                  aria-label="Show fit recommendation"
                >
                  <PanelRightOpen size={15} strokeWidth={1.8} />
                </button>
              </div>
            ) : null}

            <div className="flex justify-center xl:justify-start">
              <FitCameraStage
                product={activeProduct}
                selectedColor={selectedColor}
                isCameraOn={isCameraOn}
                onToggleCamera={() => setIsCameraOn((current) => !current)}
                onCameraFailure={() => setIsCameraOn(false)}
              />
            </div>
          </section>

          {!isAnalysisHidden ? (
            <FitRecommendationPanel
              product={activeProduct}
              selectedSize={selectedSize}
              referenceHeightCm={referenceHeightCm}
              onReferenceHeightChange={setReferenceHeightCm}
              weightKg={weightKg}
              onWeightChange={setWeightKg}
              measurements={measurements}
              sizeRecommendation={sizeRecommendation}
              updatedAt={updatedAt}
              stableProgress={stableProgress}
              status={status}
              statusLabel={statusLabel}
              onApplyRecommendedSize={
                liveRecommendedSize && liveRecommendedSize !== selectedSize
                  ? () => setSelectedSize(liveRecommendedSize)
                  : undefined
              }
              onToggle={() => setIsAnalysisHidden(true)}
            />
          ) : null}
        </div>
      </main>
    </div>
  );
}
