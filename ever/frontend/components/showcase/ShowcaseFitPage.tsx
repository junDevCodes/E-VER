"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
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
  colorOptions,
  recommendedProducts,
  sizeOptions,
  type ShowcaseProduct,
} from "@/components/showcase/data";
import { ProductArtwork } from "@/components/showcase/ShowcasePrimitives";

const FIT_SUMMARY = {
  S: {
    chestWidth: "56.0 cm",
    shoulderWidth: "45.0 cm",
    fitTone: "슬림 핏",
    silhouette: "가볍게 여유로운 실루엣",
    recommendation: "몸에 가깝게 떨어지는 깔끔한 정사이즈 핏입니다.",
  },
  M: {
    chestWidth: "62.0 cm",
    shoulderWidth: "48.5 cm",
    fitTone: "표준 핏",
    silhouette: "여유로운 실루엣",
    recommendation: "일상 착용에서 가장 안정적인 밸런스로 추천됩니다.",
  },
  L: {
    chestWidth: "65.0 cm",
    shoulderWidth: "51.0 cm",
    fitTone: "세미 오버핏",
    silhouette: "어깨선이 살짝 내려오는 실루엣",
    recommendation: "레이어드와 스트리트 스타일링에 편안한 핏입니다.",
  },
  XL: {
    chestWidth: "68.0 cm",
    shoulderWidth: "53.5 cm",
    fitTone: "오버핏",
    silhouette: "볼륨감이 강조되는 루즈한 실루엣",
    recommendation: "더 강한 오버핏 무드를 원할 때 적합합니다.",
  },
} as const;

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
  return (
    <Link href={`/showcase/${product.slug}`} className="group block">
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
    </Link>
  );
}

function FitAnalysisPanel({
  product,
  selectedSize,
  compact = false,
  onToggle,
}: {
  product: ShowcaseProduct;
  selectedSize: string;
  compact?: boolean;
  onToggle?: () => void;
}) {
  const summary = FIT_SUMMARY[selectedSize as keyof typeof FIT_SUMMARY] ?? FIT_SUMMARY.M;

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
            핏 분석
          </h2>
          {onToggle ? (
            <button
              type="button"
              onClick={onToggle}
              className="flex h-7 w-7 items-center justify-center border border-[#d7dce2] text-[#7e8794] transition hover:border-[#b8c0cb] hover:text-[#111]"
              aria-label="핏 분석 숨기기"
            >
              <PanelRightClose size={14} strokeWidth={1.8} />
            </button>
          ) : (
            <div className="h-4 w-4 rounded-sm border border-[#d7dce2]" />
          )}
        </div>
        <div className="border border-[#eceff3] bg-[#f7f8fa] px-6 py-6">
          <p className="text-[11px] tracking-[0.12em] text-[#a1a8b3]">사이즈</p>
          <div className="mt-3 flex items-end gap-3">
            <span className="text-[48px] font-semibold tracking-[-0.08em] text-[#171a1f]">
              {selectedSize}
            </span>
            <div className="pb-2 text-[11px] leading-5 text-[#8b93a0]">
              <p>최적화된</p>
              <p>핏</p>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-5 text-[12px] text-[#4b5563]">
        <div className="border-b border-[#eceff3] pb-4">
          <p className="mb-2 text-[10px] tracking-[0.12em] text-[#a0a7b2]">
            어깨 너비
          </p>
          <div className="flex items-center justify-between">
            <span>{summary.fitTone}</span>
            <span className="text-[#111827]">{summary.shoulderWidth}</span>
          </div>
        </div>
        <div className="border-b border-[#eceff3] pb-4">
          <p className="mb-2 text-[10px] tracking-[0.12em] text-[#a0a7b2]">
            가슴 단면
          </p>
          <div className="flex items-center justify-between">
            <span>{summary.silhouette}</span>
            <span className="text-[#111827]">{summary.chestWidth}</span>
          </div>
        </div>
        <div className="border-b border-[#eceff3] pb-4">
          <p className="mb-2 text-[10px] tracking-[0.12em] text-[#a0a7b2]">
            권장 코멘트
          </p>
          <p className="leading-6 text-[#6b7280]">{summary.recommendation}</p>
        </div>
      </section>

      <section className="space-y-5">
        <div>
          <h3 className="text-[12px] font-semibold tracking-[0.16em] text-[#6b7280]">
            소재 가이드
          </h3>
          <div className="mt-5 space-y-4 text-[11px] text-[#9098a5]">
            {[
              { label: "구조감", value: 78 },
              { label: "신축성", value: 22 },
            ].map((item) => (
              <div key={item.label} className="space-y-2">
                <div className="flex items-center justify-between">
                  <span>{item.label}</span>
                  <span>{item.value}%</span>
                </div>
                <div className="h-[2px] bg-[#e7ebf0]">
                  <div
                    className="h-full bg-[#6d7683]"
                    style={{ width: `${item.value}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="text-[11px] leading-6 text-[#8d96a3]">
          코튼 기반의 안정적인 조직감과 부드러운 표면감이 특징입니다. 실제 착용
          시 어깨선과 상체 볼륨이 가장 자연스럽게 표현됩니다.
        </p>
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

function FitCameraStage({ product }: { product: ShowcaseProduct }) {
  const searchParams = useSearchParams();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<FitTool>("profile");

  useEffect(() => {
    async function setupCamera() {
      if (!isCameraOn) {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = null;
        }
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera access is not supported in this browser.");
        setIsCameraOn(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });

        streamRef.current = stream;
        setCameraError(null);

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch {
        setCameraError("Camera permission was denied or the device is unavailable.");
        setIsCameraOn(false);
      }
    }

    setupCamera();

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [isCameraOn]);

  const selectedColor = searchParams.get("color") ?? product.color;
  const stageTools = [
    { id: "profile", icon: UserRound, label: "profile" },
    { id: "garment", icon: Shirt, label: "garment" },
    { id: "zoom", icon: ZoomIn, label: "zoom" },
  ] as const;

  return (
    <div className="relative mx-auto aspect-[3/5] w-full max-w-[560px] overflow-hidden border border-[#dadddf] bg-[#d9d9d7]">
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.38)_0%,rgba(221,221,221,0.24)_100%)]" />
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
          isCameraOn ? "opacity-100" : "opacity-0"
        }`}
      />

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
        onClick={() => setIsCameraOn((current) => !current)}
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
  const initialColor = searchParams.get("color");
  const defaultSize = initialSize && sizeOptions.includes(initialSize) ? initialSize : "M";
  const defaultColor = initialColor ?? product.color;
  const [selectedSize, setSelectedSize] = useState(defaultSize);
  const [selectedColor, setSelectedColor] = useState(defaultColor);
  const [isAnalysisHidden, setIsAnalysisHidden] = useState(compactSidebar);

  const fitHref = useMemo(
    () =>
      `/showcase/${product.slug}/fit?size=${encodeURIComponent(
        selectedSize
      )}&color=${encodeURIComponent(selectedColor)}`,
    [product.slug, selectedColor, selectedSize]
  );

  const recommendationSet = recommendedProducts.slice(0, 3);
  const layoutClassName = isAnalysisHidden
    ? "grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
    : "grid gap-8 xl:grid-cols-[minmax(360px,0.92fr)_minmax(420px,1fr)_290px]";

  return (
    <div className="min-h-screen bg-white text-[#111]">
      <header className="bg-[#1c1c1c] text-white">
        <div className="mx-auto flex h-[58px] max-w-[1720px] items-center justify-between px-4 md:px-8">
          <Link href="/showcase" className="flex items-end">
            <span className="text-[22px] font-extrabold uppercase leading-none tracking-[-0.08em]">
              MUSINSSA
            </span>
            <span className="ml-1 translate-y-[-1px] text-[6px] font-semibold uppercase text-white/75">
              FY
            </span>
          </Link>
          <div className="flex items-center gap-3 text-white/90">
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
                <ProductThumb product={product} className="p-4" />
              </div>

              <div className="space-y-6">
                <div className="space-y-2">
                  <p className="text-[10px] font-medium tracking-[0.16em] text-[#96a0ab]">
                    {product.brand}
                  </p>
                  <h1 className="text-[32px] font-semibold uppercase leading-[0.96] tracking-[-0.08em] text-[#111317]">
                    {product.name}
                  </h1>
                  <p className="text-[28px] font-semibold tracking-[-0.05em] text-[#171a1f]">
                    {product.price}
                  </p>
                </div>

                <div className="space-y-3">
                  <p className="text-[11px] font-semibold tracking-[0.12em] text-[#8b95a1]">
                    COLOR
                  </p>
                  <div className="flex gap-2">
                    {[selectedColor, ...colorOptions.map((option) => option.value).slice(0, 2)].map(
                      (color, index) => (
                        <button
                          key={`${color}-${index}`}
                          type="button"
                          onClick={() => setSelectedColor(color)}
                          className={`h-7 w-7 border transition ${
                            selectedColor === color
                              ? "border-[#111] ring-2 ring-[#111]/10"
                              : "border-[#d7dde3]"
                          }`}
                          style={{ backgroundColor: color }}
                          aria-label={`color-${index + 1}`}
                        />
                      )
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold tracking-[0.12em] text-[#8b95a1]">
                      SIZE
                    </p>
                    <span className="text-[10px] tracking-[0.12em] text-[#a1a8b3]">
                      recommended {selectedSize}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {sizeOptions.map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setSelectedSize(size)}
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
                  aria-label="Show fit analysis"
                >
                  <PanelRightOpen size={15} strokeWidth={1.8} />
                </button>
              </div>
            ) : null}

            <div className="flex justify-center xl:justify-start">
              <FitCameraStage product={product} />
            </div>
          </section>

          {!isAnalysisHidden ? (
            <FitAnalysisPanel
              product={product}
              selectedSize={selectedSize}
              onToggle={() => setIsAnalysisHidden(true)}
            />
          ) : null}
        </div>
      </main>
    </div>
  );
}
