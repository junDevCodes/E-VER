"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  createGarment,
  uploadGarmentImages,
  requestCatalogPipeline,
  GARMENT_CATEGORIES,
  GarmentApiError,
} from "@/lib/api/garment";

type Step = "info" | "images" | "done";

export default function GarmentUploadForm() {
  const router = useRouter();
  const { accessToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* ── 폼 상태 ─────────────────────────────────────────── */
  const [step, setStep] = useState<Step>("info");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: 기본 정보
  const [name, setName] = useState("");
  const [category, setCategory] = useState("top");
  const [description, setDescription] = useState("");

  // Step 2: 이미지
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [createdId, setCreatedId] = useState<string | null>(null);

  /* ── 파일 선택 ───────────────────────────────────────── */
  const handleFiles = useCallback((selected: FileList | null) => {
    if (!selected) return;
    const newFiles = Array.from(selected).filter((f) =>
      f.type.startsWith("image/"),
    );
    setFiles((prev) => [...prev, ...newFiles]);
    setPreviews((prev) => [
      ...prev,
      ...newFiles.map((f) => URL.createObjectURL(f)),
    ]);
  }, []);

  const removeFile = useCallback((idx: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
    setPreviews((prev) => {
      URL.revokeObjectURL(prev[idx]);
      return prev.filter((_, i) => i !== idx);
    });
  }, []);

  /* ── Step 1 → Step 2: 의류 생성 ──────────────────────── */
  const handleCreateGarment = useCallback(async () => {
    if (!accessToken || !name.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const garment = await createGarment(accessToken, {
        name: name.trim(),
        category,
        description: description.trim() || undefined,
      });
      setCreatedId(garment.id);
      setStep("images");
    } catch (e) {
      setError(
        e instanceof GarmentApiError
          ? e.message
          : "의류 생성에 실패했습니다.",
      );
    } finally {
      setSubmitting(false);
    }
  }, [accessToken, name, category, description]);

  /* ── Step 2 → done: 이미지 업로드 + 3D 생성 요청 ─────── */
  const handleUploadImages = useCallback(async () => {
    if (!accessToken || !createdId) return;
    setSubmitting(true);
    setError(null);
    try {
      if (files.length > 0) {
        await uploadGarmentImages(accessToken, createdId, files);
      }
      // 카탈로그 파이프라인 요청
      try {
        await requestCatalogPipeline(accessToken, createdId);
      } catch (pipelineErr) {
        const msg = pipelineErr instanceof GarmentApiError
          ? pipelineErr.message
          : "GPU 서비스가 응답하지 않습니다. 서비스 상태를 확인해주세요.";
        setError(`의류는 등록되었지만 3D 생성에 실패했습니다: ${msg}`);
      }
      setStep("done");
    } catch (e) {
      setError(
        e instanceof GarmentApiError
          ? e.message
          : "이미지 업로드에 실패했습니다.",
      );
    } finally {
      setSubmitting(false);
    }
  }, [accessToken, createdId, files]);

  /* ── 렌더링 ──────────────────────────────────────────── */
  return (
    <div className="flex flex-col gap-6 px-6 py-8 max-w-2xl mx-auto">
      {/* 헤더 */}
      <div>
        <p className="text-base font-semibold tracking-[0.28em] text-tertiary">
          NEW GARMENT
        </p>
        <h1 className="mt-1 text-2xl font-black text-ink-black">
          의류 등록
        </h1>
      </div>

      {/* 스텝 인디케이터 */}
      <div className="flex items-center gap-2 text-xs font-semibold">
        <StepDot active={step === "info"} done={step !== "info"} label="1. 기본 정보" />
        <div className="h-px flex-1 bg-secondary/40" />
        <StepDot active={step === "images"} done={step === "done"} label="2. 이미지" />
        <div className="h-px flex-1 bg-secondary/40" />
        <StepDot active={step === "done"} done={false} label="3. 완료" />
      </div>

      {/* 에러 */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-600">
          {error}
        </div>
      )}

      {/* Step 1: 기본 정보 */}
      {step === "info" && (
        <div className="flex flex-col gap-4 rounded-2xl border border-secondary/70 bg-white/90 p-6">
          <Field label="의류명" required>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="예: 오버핏 맨투맨"
              className="w-full rounded-lg border border-secondary/60 bg-white px-3 py-2.5 text-base text-ink-black placeholder:text-ink-black/30 focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </Field>

          <Field label="카테고리" required>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-secondary/60 bg-white px-3 py-2.5 text-base text-ink-black focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              {GARMENT_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="설명">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="의류에 대한 간단한 설명 (선택)"
              rows={3}
              className="w-full rounded-lg border border-secondary/60 bg-white px-3 py-2.5 text-base text-ink-black placeholder:text-ink-black/30 focus:outline-none focus:ring-2 focus:ring-primary/40 resize-none"
            />
          </Field>

          <button
            type="button"
            disabled={!name.trim() || submitting}
            onClick={handleCreateGarment}
            className="mt-2 rounded-2xl bg-primary px-6 py-3 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? "생성 중..." : "다음: 이미지 업로드"}
          </button>
        </div>
      )}

      {/* Step 2: 이미지 업로드 */}
      {step === "images" && (
        <div className="flex flex-col gap-4 rounded-2xl border border-secondary/70 bg-white/90 p-6">
          <p className="text-base text-ink-black/60">
            의류 이미지를 업로드하세요. 정면(front) 이미지는 필수입니다.
          </p>

          {/* 드래그 & 드롭 / 클릭 영역 */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-secondary/60 bg-eggshell-white/40 py-10 text-base text-ink-black/40 transition-colors hover:border-primary hover:text-ink-black/60"
          >
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" className="text-ink-black/30">
              <path d="M12 16V8m0 0l-3 3m3-3l3 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M20 16.7V19a2 2 0 01-2 2H6a2 2 0 01-2-2v-2.3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            클릭하여 이미지 선택
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />

          {/* 미리보기 */}
          {previews.length > 0 && (
            <div className="grid grid-cols-3 gap-3">
              {previews.map((src, idx) => (
                <div key={src} className="relative group">
                  <img
                    src={src}
                    alt={`미리보기 ${idx + 1}`}
                    className="w-full aspect-square object-cover rounded-xl border border-secondary/40"
                  />
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-red-500 text-white text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                  >
                    X
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-3 mt-2">
            <button
              type="button"
              onClick={handleUploadImages}
              disabled={submitting}
              className="flex-1 rounded-2xl bg-primary px-6 py-3 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {submitting
                ? "업로드 중..."
                : files.length > 0
                  ? `이미지 ${files.length}장 업로드 + 3D 생성`
                  : "이미지 없이 완료"}
            </button>
          </div>
        </div>
      )}

      {/* Step 3: 완료 */}
      {step === "done" && (
        <div className="flex flex-col items-center gap-6 rounded-2xl border border-secondary/70 bg-white/90 p-8 text-center">
          {error ? (
            <>
              <div className="flex items-center justify-center w-16 h-16 rounded-full bg-red-100">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" className="text-red-500">
                  <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div>
                <h2 className="text-xl font-black text-ink-black">
                  3D 생성 실패
                </h2>
                <p className="mt-2 text-base text-red-600">
                  {error}
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-center w-16 h-16 rounded-full bg-primary/20">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" className="text-tertiary">
                  <path d="M5 13l4 4L19 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div>
                <h2 className="text-xl font-black text-ink-black">
                  의류 등록 완료
                </h2>
                <p className="mt-2 text-base text-ink-black/55">
                  3D 모델 생성이 요청되었습니다. 파이프라인 진행 상태는 의류 목록에서 확인할 수 있습니다.
                </p>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => router.push("/team/garments")}
            className="rounded-2xl bg-primary px-8 py-3 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
          >
            의류 목록으로
          </button>
        </div>
      )}
    </div>
  );
}

/* ── 유틸 컴포넌트 ────────────────────────────────────────── */

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-base font-semibold text-ink-black">
        {label}
        {required && <span className="ml-0.5 text-red-400">*</span>}
      </span>
      {children}
    </label>
  );
}

function StepDot({
  active,
  done,
  label,
}: {
  active: boolean;
  done: boolean;
  label: string;
}) {
  return (
    <span
      className={`px-3 py-1.5 rounded-full transition-colors ${
        active
          ? "bg-primary text-white"
          : done
            ? "bg-tertiary/20 text-tertiary"
            : "bg-secondary/30 text-ink-black/40"
      }`}
    >
      {label}
    </span>
  );
}
