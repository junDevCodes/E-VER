"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import {
  checkGpuHealth,
  createFitSession,
  getGeneratedImageUrl,
  getSessionAnalyses,
  listGarments,
  listGarmentImages,
  pollTaskStatus,
  requestGenerate,
  ImageFitApiError,
} from "@/lib/api/image-fit";
import type {
  FitOperation,
  GarmentListItem,
  GarmentImageItem,
  ImageFitAnalysis,
  ImageFitSessionResponse,
  GenerateTaskResponse,
} from "@/types/image-fit";

import { GarmentSelectStep } from "./GarmentSelectStep";
import { UploadStep } from "./UploadStep";
import { AnalyzingStep } from "./AnalyzingStep";
import { ResultStep } from "./ResultStep";

type Step = "garment" | "upload" | "analyzing" | "result" | "generating" | "complete";

export function ImageFitPage() {
  /* ── 상태 ── */
  const [step, setStep] = useState<Step>("garment");
  const [submitting, setSubmitting] = useState(false);
  const [gpuAvailable, setGpuAvailable] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gpuWarning, setGpuWarning] = useState<string | null>(null);

  // 의류 선택
  const [garments, setGarments] = useState<GarmentListItem[]>([]);
  const [selectedGarment, setSelectedGarment] = useState<GarmentListItem | null>(null);
  const [garmentImages, setGarmentImages] = useState<GarmentImageItem[]>([]);

  // 업로드
  const [personImage, setPersonImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [heightCm, setHeightCm] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [gender, setGender] = useState<"male" | "female">("male");
  const [operation, setOperation] = useState<FitOperation>("replace");

  // 결과
  const [session, setSession] = useState<ImageFitSessionResponse | null>(null);
  const [analyses, setAnalyses] = useState<ImageFitAnalysis[]>([]);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);

  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  /* ── 초기 로드 ── */
  useEffect(() => {
    checkGpuHealth()
      .then((health) => {
        setGpuAvailable(true);
        if (health.active_tasks >= 2) {
          setGpuWarning("GPU 사용량이 높습니다. 분석 시 대기 시간이 길어질 수 있습니다.");
        }
      })
      .catch((e) => {
        console.error("[ImageFitPage] GPU health check failed:", e);
        setGpuAvailable(false);
      });

    listGarments()
      .then((res) => setGarments(res.items))
      .catch((e) => {
        console.error("[ImageFitPage] Failed to load garments:", e);
      });
  }, []);

  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
      abortRef.current?.abort();
    };
  }, []);

  /* ── 이미지 프리뷰 ── */
  const handleImageChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0] ?? null;

      const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
      const ALLOWED_TYPES = ["image/jpeg", "image/png"];
      if (!file || file.size > MAX_IMAGE_SIZE) {
        setError("10MB 이하 이미지만 업로드 가능합니다.");
        return;
      }
      if (!ALLOWED_TYPES.includes(file.type)) {
        setError("JPG 또는 PNG 이미지만 업로드 가능합니다.");
        return;
      }

      setPersonImage(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(file ? URL.createObjectURL(file) : null);
      setError(null);
    },
    [previewUrl],
  );

  const handleRemoveImage = useCallback(() => {
    setPersonImage(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  }, [previewUrl]);

  /* ── 분석 요청 ── */
  const handleAnalyze = useCallback(async () => {
    if (!personImage || !selectedGarment) return;
    const h = parseFloat(heightCm);
    const w = parseFloat(weightKg);
    if (!h || h <= 0 || h > 250) {
      setError("키를 올바르게 입력해주세요. (1~250cm)");
      return;
    }
    if (!w || w <= 0 || w > 300) {
      setError("몸무게를 올바르게 입력해주세요. (1~300kg)");
      return;
    }

    setStep("analyzing");
    setError(null);
    abortRef.current = new AbortController();

    const form = new FormData();
    form.append("person_image", personImage);
    form.append("garment_id", selectedGarment.id);
    form.append("height_cm", String(h));
    form.append("weight_kg", String(w));
    form.append("gender", gender);
    form.append("operation", operation);

    try {
      const res = await createFitSession(form, abortRef.current.signal);
      setSession(res);
      try {
        const data = await getSessionAnalyses(res.id);
        setAnalyses(data);
        if (res.recommended_size) setSelectedSize(res.recommended_size);
      } catch (analyseErr) {
        console.error("[ImageFitPage] Failed to fetch analyses:", analyseErr);
        setError("분석 결과를 불러오는 데 실패했습니다. 다시 시도해주세요.");
      }
      setStep("result");
    } catch (e) {
      setError(
        e instanceof ImageFitApiError ? e.message : "분석 중 오류가 발생했습니다.",
      );
      setStep("upload");
    }
  }, [personImage, selectedGarment, heightCm, weightKg, gender, operation]);

  /* ── 이미지 생성 ── */
  const handleGenerate = useCallback(async () => {
    if (!session || !personImage || submitting) return;
    setSubmitting(true);
    setError(null);

    const form = new FormData();
    form.append("person_image", personImage);
    if (selectedSize) form.append("size", selectedSize);

    // Fetch garment's first image and include it for multi-reference generation
    if (garmentImages.length > 0) {
      try {
        const imgUrl = garmentImages[0].image_url;
        // Static files (/static/*) are served by Nginx directly, not via API
        const fullUrl = imgUrl.startsWith("http") || imgUrl.startsWith("/static")
          ? imgUrl
          : imgUrl.startsWith("/api/v1")
            ? imgUrl
            : `/api/v1${imgUrl.startsWith("/") ? "" : "/"}${imgUrl}`;
        const resp = await fetch(fullUrl, { credentials: "include" });
        if (resp.ok) {
          const blob = await resp.blob();
          form.append("garment_image", blob, "garment.jpg");
        }
      } catch (e) {
        console.error("[ImageFitPage] Failed to fetch garment image for generation:", e);
        // Continue without garment image — it's optional
      }
    }

    try {
      await requestGenerate(session.id, form);
      setStep("generating");
      pollingRef.current = setInterval(async () => {
        try {
          const task: GenerateTaskResponse = await pollTaskStatus(session.id);
          if (task.status === "completed") {
            if (pollingRef.current) clearInterval(pollingRef.current);
            setGeneratedImageUrl(getGeneratedImageUrl(session.id));
            setStep("complete");
          } else if (task.status === "failed") {
            if (pollingRef.current) clearInterval(pollingRef.current);
            setError(task.error ?? "이미지 생성에 실패했습니다.");
            setStep("result");
          }
        } catch (pollErr) {
          console.error("[ImageFitPage] Polling error:", pollErr);
          if (pollingRef.current) clearInterval(pollingRef.current);
          setError(
            pollErr instanceof ImageFitApiError
              ? pollErr.message
              : "이미지 생성 상태 확인 중 오류가 발생했습니다.",
          );
          setStep("result");
        }
      }, 3_000);
    } catch (e) {
      setError(
        e instanceof ImageFitApiError
          ? e.message
          : "이미지 생성 요청 중 오류가 발생했습니다.",
      );
      setStep("result");
      setSubmitting(false);
    }
  }, [session, personImage, selectedSize, garmentImages, submitting]);

  /* ── 탭 복귀 폴링 ── */
  useEffect(() => {
    function onVis() {
      if (document.visibilityState === "visible" && step === "generating" && session && pollingRef.current) {
        pollTaskStatus(session.id)
          .then((t) => {
            if (t.status === "completed") {
              if (pollingRef.current) clearInterval(pollingRef.current);
              setGeneratedImageUrl(getGeneratedImageUrl(session.id));
              setStep("complete");
            }
          })
          .catch((e) => {
            console.error("[ImageFitPage] Visibility poll error:", e);
          });
      }
    }
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [step, session]);

  /* ── 리셋 ── */
  const handleReset = useCallback(() => {
    if (pollingRef.current) clearInterval(pollingRef.current);
    setStep("garment");
    setSession(null);
    setAnalyses([]);
    setSelectedSize(null);
    setGeneratedImageUrl(null);
    setGarmentImages([]);
    setError(null);
  }, []);

  const handleSelectGarment = useCallback(async (g: GarmentListItem) => {
    setSelectedGarment(g);
    setStep("upload");
    try {
      const images = await listGarmentImages(g.id);
      setGarmentImages(images);
    } catch (e) {
      console.error("[ImageFitPage] Failed to fetch garment images:", e);
      setGarmentImages([]);
    }
  }, []);

  const handleCancelAnalyzing = useCallback(() => {
    abortRef.current?.abort();
    setStep("upload");
  }, []);

  /* ── 렌더 ── */
  return (
    <div className="min-h-screen bg-ink-black text-white">
      {/* 헤더 */}
      <header className="border-b border-neutral-800 px-6 py-4">
        <div className="mx-auto flex max-w-[1080px] items-center justify-between">
          <h1 className="text-[14px] font-semibold tracking-[0.08em]">가상 피팅</h1>
          <Link href="/" className="text-[12px] text-neutral-400 hover:text-white">
            홈으로
          </Link>
        </div>
      </header>

      {/* GPU 상태 */}
      {gpuAvailable === false && (
        <div
          role="alert"
          className="mx-auto mt-4 max-w-[1080px] rounded-lg border border-orange-500/20 bg-orange-500/10 px-4 py-3 text-[12px] text-orange-500"
        >
          현재 GPU 분석 서비스를 준비하고 있습니다. 잠시 후 다시 시도해주세요.
        </div>
      )}

      {/* GPU 경고 */}
      {gpuWarning && !error && (
        <div
          role="alert"
          className="mx-auto mt-4 max-w-[1080px] rounded-lg border border-yellow-500/20 bg-yellow-500/10 px-4 py-3 text-[12px] text-yellow-500"
        >
          {gpuWarning}
        </div>
      )}

      {/* 에러 */}
      {error && (
        <div
          role="alert"
          className="mx-auto mt-4 max-w-[1080px] rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-[12px] text-red-500"
        >
          {error}
        </div>
      )}

      <main className="mx-auto max-w-[1080px] px-6 py-8">
        {step === "garment" && (
          <GarmentSelectStep garments={garments} onSelect={handleSelectGarment} />
        )}

        {step === "upload" && selectedGarment && (
          <UploadStep
            selectedGarment={selectedGarment}
            garmentImages={garmentImages}
            previewUrl={previewUrl}
            heightCm={heightCm}
            weightKg={weightKg}
            gender={gender}
            operation={operation}
            gpuAvailable={gpuAvailable}
            personImage={personImage}
            onBack={() => setStep("garment")}
            onImageChange={handleImageChange}
            onRemoveImage={handleRemoveImage}
            onHeightChange={setHeightCm}
            onWeightChange={setWeightKg}
            onGenderChange={setGender}
            onOperationChange={setOperation}
            onAnalyze={handleAnalyze}
          />
        )}

        {step === "analyzing" && (
          <AnalyzingStep onCancel={handleCancelAnalyzing} />
        )}

        {(step === "result" || step === "generating" || step === "complete") &&
          session && (
            <ResultStep
              subStep={step}
              session={session}
              analyses={analyses}
              selectedSize={selectedSize}
              generatedImageUrl={generatedImageUrl}
              submitting={submitting}
              onSelectSize={setSelectedSize}
              onGenerate={handleGenerate}
              onReset={handleReset}
            />
          )}
      </main>
    </div>
  );
}
