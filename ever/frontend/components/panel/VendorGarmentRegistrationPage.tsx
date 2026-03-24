"use client";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  AuthApiError,
  onboardVendorAccount,
  persistAuthSession,
} from "@/lib/api/auth";
import {
  createGarment,
  type GarmentRecord,
  GarmentManagementApiError,
  updateGarment,
  uploadGarmentImages,
  upsertGarmentSizes,
} from "@/lib/api/garment-management";
import {
  pollPipelineUntilReady,
  resolveApiAssetUrl,
  type PipelineStage,
  type PipelineStatus,
} from "@/lib/ar/api";
import { getRoleLabel } from "@/lib/auth/rbac";
import {
  buildGarmentSizePayload,
  buildMaterialComposition,
  createEmptyMaterialComponent,
  createEmptySizeRow,
  GARMENT_CATEGORY_OPTIONS,
  GARMENT_FIT_TYPE_OPTIONS,
  GARMENT_IMAGE_ACCEPT,
  GARMENT_SIZE_OPTIONS,
  getDefaultOcclusionHintForCategory,
  getMaterialOption,
  getMaterialPercentageTotal,
  getRecommendedMeasurementFields,
  hasPhysicsRecognizedMaterial,
  MATERIAL_OPTIONS,
  MAX_MATERIAL_COMPONENTS,
  MAX_SIZE_ROWS,
  MEASUREMENT_FIELD_OPTIONS,
  OCCLUSION_HINT_OPTIONS,
  validateGarmentImageFile,
  validateMaterialComposition,
  validateSizeRows,
  type GarmentCategory,
  type GarmentSizeRowDraft,
  type MaterialComponentDraft,
  type OcclusionHint,
} from "@/lib/garment/registration";

type SubmissionStep =
  | "idle"
  | "creating"
  | "uploading-front"
  | "uploading-back"
  | "saving-sizes"
  | "finalizing"
  | "done";

interface GarmentRegistrationFormState {
  name: string;
  category: GarmentCategory;
  occlusionHint: OcclusionHint;
  description: string;
  price: string;
  externalUrl: string;
  materialComponents: MaterialComponentDraft[];
  sizeRows: GarmentSizeRowDraft[];
}

const PIPELINE_STAGE_LABELS: Record<PipelineStage, string> = {
  UPLOADED: "업로드 완료",
  TRELLIS_PENDING: "3D 생성 대기",
  TRELLIS_COMPLETE: "기본 메쉬 준비",
  RIGGING_PENDING: "리깅 대기",
  RIGGING_IN_PROGRESS: "리깅 진행 중",
  RIGGING_COMPLETE: "리깅 완료",
  RIGGING_FAILED: "리깅 실패",
  RIGGING_FALLBACK: "폴백 메쉬 사용",
  READY: "미리보기 가능",
};

function createInitialFormState(): GarmentRegistrationFormState {
  return {
    name: "",
    category: "top",
    occlusionHint: getDefaultOcclusionHintForCategory("top"),
    description: "",
    price: "",
    externalUrl: "",
    materialComponents: [createEmptyMaterialComponent()],
    sizeRows: [createEmptySizeRow()],
  };
}

function resolveSubmissionStepLabel(step: SubmissionStep): string {
  switch (step) {
    case "idle":
      return "등록 준비";
    case "creating":
      return "의류 기본 정보 생성 중";
    case "uploading-front":
      return "전면 이미지 업로드 중";
    case "uploading-back":
      return "후면 이미지 업로드 중";
    case "saving-sizes":
      return "사이즈 차트 저장 중";
    case "finalizing":
      return "대표 이미지 및 상태 동기화 중";
    case "done":
      return "등록 완료";
  }
}

function resolveCategoryLabel(category: GarmentCategory | string): string {
  return (
    GARMENT_CATEGORY_OPTIONS.find((option) => option.value === category)?.label ??
    category
  );
}

function formatDateTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function buildPartialFailureMessage(
  baseMessage: string,
  garment: GarmentRecord | null,
): string {
  if (!garment) {
    return baseMessage;
  }

  return `${baseMessage} 기본 의류는 생성되어 ` +
    `garment_id ${garment.id} 상태로 남아 있습니다.`;
}

function PreviewCard({
  title,
  helper,
  previewUrl,
  required,
  selectedName,
}: {
  title: string;
  helper: string;
  previewUrl: string | null;
  required?: boolean;
  selectedName: string;
}) {
  return (
    <div className="rounded-[1.5rem] border border-dashed border-ink-black/18 bg-eggshell-white/70 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink-black">
            {title}
          </p>
          <p className="mt-1 text-xs leading-5 text-ink-black/60">
            {helper}
          </p>
        </div>
        {required ? (
          <span className="rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-ink-black">
            필수
          </span>
        ) : (
          <span className="rounded-full border border-ink-black/12 px-3 py-1 text-[11px] font-semibold text-ink-black/60">
            선택
          </span>
        )}
      </div>

      <div className="mt-4 overflow-hidden rounded-[1.25rem] border border-gray-200 bg-white">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt={title}
            className="h-48 w-full object-cover"
          />
        ) : (
          <div className="flex h-48 items-center justify-center bg-gray-50 text-sm font-medium text-ink-black/55">
            아직 선택된 이미지가 없습니다
          </div>
        )}
      </div>

      <p className="mt-3 truncate text-xs text-ink-black/55">
        {selectedName}
      </p>
    </div>
  );
}

export default function VendorGarmentRegistrationPage() {
  const { accessToken, isAuthenticated, isReady, refresh, session, user } = useAuth();
  const [form, setForm] = useState<GarmentRegistrationFormState>(
    createInitialFormState,
  );
  const [brandName, setBrandName] = useState("");
  const [isOnboarding, setIsOnboarding] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [onboardingSuccess, setOnboardingSuccess] = useState<string | null>(null);
  const [resolvedBrandName, setResolvedBrandName] = useState<string | null>(null);
  const [frontImage, setFrontImage] = useState<File | null>(null);
  const [backImage, setBackImage] = useState<File | null>(null);
  const [frontPreviewUrl, setFrontPreviewUrl] = useState<string | null>(null);
  const [backPreviewUrl, setBackPreviewUrl] = useState<string | null>(null);
  const [fileErrors, setFileErrors] = useState<{
    front: string | null;
    back: string | null;
  }>({
    front: null,
    back: null,
  });
  const [submissionStep, setSubmissionStep] = useState<SubmissionStep>("idle");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [thumbnailWarning, setThumbnailWarning] = useState<string | null>(null);
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [pipelineStatus, setPipelineStatus] = useState<PipelineStatus | null>(
    null,
  );
  const [submittedGarment, setSubmittedGarment] = useState<GarmentRecord | null>(
    null,
  );
  const [submittedMaterial, setSubmittedMaterial] = useState<string | null>(null);
  const [submittedSizeCount, setSubmittedSizeCount] = useState(0);
  const [submittedBackImage, setSubmittedBackImage] = useState(false);
  const pipelineAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!frontImage) {
      setFrontPreviewUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(frontImage);
    setFrontPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [frontImage]);

  useEffect(() => {
    if (!backImage) {
      setBackPreviewUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(backImage);
    setBackPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [backImage]);

  useEffect(() => {
    return () => {
      pipelineAbortRef.current?.abort();
    };
  }, []);

  const materialPreview = buildMaterialComposition(form.materialComponents);
  const materialTotal = getMaterialPercentageTotal(form.materialComponents);
  const recommendedFieldSet = new Set(
    getRecommendedMeasurementFields(form.category),
  );
  const recognizedMaterial = hasPhysicsRecognizedMaterial(
    form.materialComponents,
  );
  const recommendedOcclusionHint =
    getDefaultOcclusionHintForCategory(form.category);
  const recommendedOcclusionLabel =
    OCCLUSION_HINT_OPTIONS.find(
      (option) => option.value === recommendedOcclusionHint,
    )?.label ?? recommendedOcclusionHint;
  const canStartVendorOnboarding = user?.role === "user";
  const canRegisterGarmentDirectly =
    user?.role === "vendor" && user.brand_id !== null;
  const brandScopeLabel = user?.brand_id ?? "미연결";

  function startPipelineTracking(garmentId: string): void {
    pipelineAbortRef.current?.abort();
    const controller = new AbortController();
    pipelineAbortRef.current = controller;

    setPipelineError(null);
    setPipelineStatus({
      garmentId,
      stage: "UPLOADED",
      progress: 0.1,
      message: "이미지 업로드 후 파이프라인 상태를 확인하는 중입니다.",
    });

    void pollPipelineUntilReady(garmentId, 2500, {
      signal: controller.signal,
      onUpdate: (status) => {
        setPipelineStatus(status);
      },
    }).catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }

      setPipelineError("파이프라인 상태를 자동으로 갱신하지 못했습니다.");
    });
  }

  function updateMaterialComponent(
    componentId: string,
    field: "materialKey" | "percent",
    value: string,
  ): void {
    setForm((current) => ({
      ...current,
      materialComponents: current.materialComponents.map((component) =>
        component.id === componentId
          ? {
              ...component,
              [field]: value,
            }
          : component,
      ),
    }));
  }

  function addMaterialComponent(): void {
    setForm((current) => {
      if (current.materialComponents.length >= MAX_MATERIAL_COMPONENTS) {
        return current;
      }

      return {
        ...current,
        materialComponents: [
          ...current.materialComponents,
          createEmptyMaterialComponent(),
        ],
      };
    });
  }

  function removeMaterialComponent(componentId: string): void {
    setForm((current) => {
      const nextComponents = current.materialComponents.filter(
        (component) => component.id !== componentId,
      );

      return {
        ...current,
        materialComponents:
          nextComponents.length > 0
            ? nextComponents
            : [createEmptyMaterialComponent()],
      };
    });
  }

  function updateSizeRow(
    rowId: string,
    field: keyof GarmentSizeRowDraft,
    value: string,
  ): void {
    setForm((current) => ({
      ...current,
      sizeRows: current.sizeRows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              [field]: value,
            }
          : row,
      ),
    }));
  }

  function addSizeRow(): void {
    setForm((current) => {
      if (current.sizeRows.length >= MAX_SIZE_ROWS) {
        return current;
      }

      return {
        ...current,
        sizeRows: [...current.sizeRows, createEmptySizeRow()],
      };
    });
  }

  function removeSizeRow(rowId: string): void {
    setForm((current) => {
      const nextRows = current.sizeRows.filter((row) => row.id !== rowId);
      return {
        ...current,
        sizeRows: nextRows.length > 0 ? nextRows : [createEmptySizeRow()],
      };
    });
  }

  function handleFrontImageChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";

    if (!file) {
      setFrontImage(null);
      setFileErrors((current) => ({ ...current, front: null }));
      return;
    }

    const error = validateGarmentImageFile(file);
    if (error) {
      setFrontImage(null);
      setFileErrors((current) => ({ ...current, front: error }));
      return;
    }

    setFrontImage(file);
    setFileErrors((current) => ({ ...current, front: null }));
  }

  function handleBackImageChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";

    if (!file) {
      setBackImage(null);
      setFileErrors((current) => ({ ...current, back: null }));
      return;
    }

    const error = validateGarmentImageFile(file);
    if (error) {
      setBackImage(null);
      setFileErrors((current) => ({ ...current, back: error }));
      return;
    }

    setBackImage(file);
    setFileErrors((current) => ({ ...current, back: null }));
  }

  async function handleVendorOnboarding(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();

    if (!accessToken) {
      setOnboardingError("인증 토큰이 없습니다. 다시 로그인해 주세요.");
      return;
    }

    if (brandName.trim() === "") {
      setOnboardingError("업체명을 입력해 주세요.");
      return;
    }

    setIsOnboarding(true);
    setOnboardingError(null);
    setOnboardingSuccess(null);

    try {
      const onboardingResult = await onboardVendorAccount(
        {
          brand_name: brandName.trim(),
        },
        accessToken,
      );

      setBrandName("");
      setResolvedBrandName(onboardingResult.brand.name);
      setOnboardingSuccess(
        `${onboardingResult.brand.name} 브랜드가 생성되었습니다. 이제 바로 의류를 등록할 수 있습니다.`,
      );

      let refreshedSession = null;
      try {
        refreshedSession = await refresh();
      } catch {
        refreshedSession = null;
      }

      if (!refreshedSession && session) {
        persistAuthSession({
          ...session,
          user: onboardingResult.user,
        });
      }
    } catch (error) {
      const message =
        error instanceof AuthApiError
          ? error.message
          : "업체 등록 중 알 수 없는 오류가 발생했습니다.";
      setOnboardingError(message);
    } finally {
      setIsOnboarding(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (!accessToken) {
      setSubmissionError("인증 토큰이 없습니다. 다시 로그인해 주세요.");
      return;
    }

    if (!frontImage) {
      setSubmissionError("전면 이미지는 필수입니다.");
      return;
    }

    if (fileErrors.front || fileErrors.back) {
      setSubmissionError("이미지 파일 오류를 먼저 해결해 주세요.");
      return;
    }

    if (form.name.trim() === "") {
      setSubmissionError("의류명을 입력해 주세요.");
      return;
    }

    if (
      form.externalUrl.trim() !== "" &&
      !isValidHttpUrl(form.externalUrl.trim())
    ) {
      setSubmissionError("상품 URL은 http 또는 https 주소여야 합니다.");
      return;
    }

    const materialError = validateMaterialComposition(form.materialComponents);
    if (materialError) {
      setSubmissionError(materialError);
      return;
    }

    const sizeError = validateSizeRows(form.sizeRows);
    if (sizeError) {
      setSubmissionError(sizeError);
      return;
    }

    const material = buildMaterialComposition(form.materialComponents);
    const sizePayload = buildGarmentSizePayload(form.sizeRows);
    const price =
      form.price.trim() === ""
        ? null
        : Number.parseFloat(form.price.trim());

    if (price !== null && (!Number.isFinite(price) || price < 0)) {
      setSubmissionError("가격은 0 이상 숫자로 입력해 주세요.");
      return;
    }

    setIsSubmitting(true);
    setSubmissionStep("creating");
    setSubmissionError(null);
    setThumbnailWarning(null);

    let createdGarment: GarmentRecord | null = null;

    try {
      createdGarment = await createGarment(
        {
          name: form.name.trim(),
          category: form.category,
          occlusion_hint: form.occlusionHint,
          description:
            form.description.trim() === "" ? null : form.description.trim(),
          material,
          price,
          external_url:
            form.externalUrl.trim() === "" ? null : form.externalUrl.trim(),
        },
        accessToken,
      );
      setSubmittedGarment(createdGarment);
      setSubmittedMaterial(material);

      setSubmissionStep("uploading-front");
      const frontImages = await uploadGarmentImages(
        createdGarment.id,
        {
          imageType: "front",
          files: [frontImage],
        },
        accessToken,
      );

      const primaryFrontImage = frontImages[0] ?? null;
      if (primaryFrontImage) {
        try {
          setSubmissionStep("finalizing");
          createdGarment = await updateGarment(
            createdGarment.id,
            { thumbnail_url: primaryFrontImage.image_url },
            accessToken,
          );
          setSubmittedGarment(createdGarment);
        } catch {
          setThumbnailWarning(
            "대표 이미지 동기화는 실패했지만 의류 등록과 이미지 업로드는 완료되었습니다.",
          );
        }
      }

      startPipelineTracking(createdGarment.id);

      if (backImage) {
        setSubmissionStep("uploading-back");
        await uploadGarmentImages(
          createdGarment.id,
          {
            imageType: "back",
            files: [backImage],
          },
          accessToken,
        );
      }

      setSubmissionStep("saving-sizes");
      const savedSizes = await upsertGarmentSizes(
        createdGarment.id,
        sizePayload,
        accessToken,
      );

      setSubmittedSizeCount(savedSizes.length);
      setSubmittedBackImage(Boolean(backImage));
      setSubmissionStep("done");

      setForm(createInitialFormState());
      setFrontImage(null);
      setBackImage(null);
      setFileErrors({ front: null, back: null });
    } catch (error) {
      const message =
        error instanceof GarmentManagementApiError
          ? error.message
          : "의류 등록 중 알 수 없는 오류가 발생했습니다.";

      setSubmissionError(buildPartialFailureMessage(message, createdGarment));
      if (createdGarment) {
        setSubmittedGarment(createdGarment);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!isReady) {
    return (
      <div className="flex h-full items-center justify-center bg-white px-10 py-10">
        <section className="w-full max-w-4xl rounded-2xl border border-gray-200 bg-white p-10 text-center shadow-sm">
          <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
            등록 준비 중
          </p>
          <h1 className="mt-4 text-3xl font-black text-ink-black">
            세션과 권한을 확인하고 있습니다
          </h1>
          <p className="mt-4 text-base leading-7 text-ink-black/70">
            업체 등록 페이지는 로그인 세션과 브랜드 스코프를 확인한 뒤 열립니다.
          </p>
        </section>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <div className="flex h-full items-center justify-center bg-white px-10 py-10">
        <section className="w-full max-w-4xl rounded-2xl border border-gray-200 bg-white p-10 shadow-sm">
          <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
            로그인 필요
          </p>
          <h1 className="mt-4 text-3xl font-black text-ink-black">
            의류 등록은 로그인 후 사용할 수 있습니다
          </h1>
          <p className="mt-4 text-base leading-7 text-ink-black/72">
            로그인한 뒤 업체명을 등록하거나, 이미 업체 운영 권한이 연결된
            계정으로 다시 진입해 주세요.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/login?next=/panel/garments/new"
              className="inline-flex rounded-2xl bg-primary px-6 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
            >
              로그인 후 등록 페이지 열기
            </Link>
            <Link
              href="/panel/garments"
              className="inline-flex rounded-2xl border border-ink-black/12 bg-white px-6 py-4 text-base font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white"
            >
              등록 허브로 돌아가기
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (canStartVendorOnboarding) {
    return (
      <div className="flex h-full items-center justify-center bg-white px-10 py-10">
        <div className="w-full max-w-6xl rounded-2xl border border-gray-200 bg-white p-8 shadow-sm md:p-10">
          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <section>
              <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
                업체 권한 연결
              </p>
              <h1 className="mt-4 text-3xl font-black text-ink-black md:text-4xl">
                업체명을 등록하면 바로 운영 권한이 연결됩니다
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-ink-black/72">
                현재 계정은 아직 일반 사용자 역할입니다. 고유 업체명을 한 번만
                등록하면 새 브랜드가 생성되고, 현재 로그인 계정이 해당 브랜드의
                운영 계정으로 즉시 전환됩니다.
              </p>

              <form
                onSubmit={(event) => void handleVendorOnboarding(event)}
                className="mt-8 rounded-2xl border border-gray-200 bg-gray-50 p-6"
              >
                <label className="flex flex-col gap-2">
                  <span className="text-sm font-semibold text-ink-black">
                    업체명
                  </span>
                  <input
                    value={brandName}
                    onChange={(event) => {
                      setBrandName(event.target.value);
                      setOnboardingError(null);
                    }}
                    placeholder="예: Ever Atelier"
                    autoComplete="organization"
                    className="rounded-2xl border border-ink-black/12 bg-white px-4 py-3 text-sm text-ink-black outline-none transition focus:border-tertiary"
                  />
                  <p className="text-xs leading-5 text-ink-black/55">
                    다른 업체와 겹치지 않는 이름을 입력해 주세요. 실제 쇼핑몰이나
                    브랜드에서 사용하는 표기를 권장합니다.
                  </p>
                </label>

                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="submit"
                    disabled={isOnboarding}
                    className="inline-flex rounded-2xl bg-primary px-6 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isOnboarding ? "업체 권한 연결 중..." : "업체 등록하고 계속하기"}
                  </button>
                  <Link
                    href="/panel/garments"
                    className="inline-flex rounded-2xl border border-ink-black/12 bg-white px-6 py-4 text-base font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white"
                  >
                    등록 허브로 돌아가기
                  </Link>
                </div>

                {onboardingError ? (
                  <div className="mt-4 rounded-[1.25rem] border border-rose-300/65 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-700">
                    {onboardingError}
                  </div>
                ) : null}
              </form>
            </section>

            <aside className="rounded-2xl border border-gray-200 bg-ink-black p-6 text-white shadow-sm">
              <p className="text-xs font-semibold tracking-[0.28em] text-white/55">
                현재 계정 상태
              </p>
              <h2 className="mt-3 text-2xl font-semibold">{user.nickname}</h2>
              <p className="mt-2 text-sm text-white/72">{user.email}</p>
              <dl className="mt-6 grid gap-3 text-sm text-white/78">
                <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
                  <dt>현재 역할</dt>
                  <dd>{getRoleLabel(user.role)}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
                  <dt>브랜드 스코프</dt>
                  <dd className="font-mono text-xs text-white">{brandScopeLabel}</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt>다음 단계</dt>
                  <dd>업체명 등록 후 의류 등록</dd>
                </div>
              </dl>

              <div className="mt-6 rounded-[1.5rem] border border-white/10 bg-white/5 p-4">
                <p className="text-sm font-semibold text-white">등록 후 달라지는 점</p>
                <p className="mt-2 text-sm leading-6 text-white/72">
                  업체명 등록이 완료되면 현재 계정이 운영 권한으로 바뀌고, 이
                  브랜드 기준으로 의류 이미지와 실측 정보를 바로 등록할 수
                  있습니다.
                </p>
              </div>
            </aside>
          </div>
        </div>
      </div>
    );
  }

  if (!canRegisterGarmentDirectly) {
    return (
      <div className="flex h-full items-center justify-center bg-white px-10 py-10">
        <section className="w-full max-w-4xl rounded-2xl border border-gray-200 bg-white p-10 shadow-sm">
          <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
            브랜드 연결 필요
          </p>
          <h1 className="mt-4 text-3xl font-black text-ink-black">
            이 화면은 브랜드가 연결된 업체 계정 전용입니다
          </h1>
          <p className="mt-4 text-base leading-7 text-ink-black/72">
            현재 계정 역할은 `{getRoleLabel(user.role)}`이며 연결된 브랜드
            식별자가 없습니다. 의류 등록은 브랜드가 연결된 업체 계정에서만
            진행할 수 있으므로, 먼저 업체 등록을 완료한 뒤 다시 진입해 주세요.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/panel/garments"
              className="inline-flex rounded-2xl bg-primary px-6 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
            >
              등록 허브로 돌아가기
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-white px-10 py-10">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
          <div className="grid gap-8 xl:grid-cols-[1.15fr_0.85fr]">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/panel/garments"
                  className="inline-flex rounded-full border border-tertiary/28 bg-eggshell-white px-4 py-2 text-sm font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-primary"
                >
                  등록 허브로 돌아가기
                </Link>
                <span className="rounded-full border border-ink-black/12 bg-white px-4 py-2 text-xs font-semibold tracking-[0.22em] text-ink-black/55">
                  연결 브랜드 ID {brandScopeLabel}
                </span>
                {resolvedBrandName ? (
                  <span className="rounded-full border border-tertiary/30 bg-primary/45 px-4 py-2 text-xs font-semibold tracking-[0.18em] text-ink-black">
                    브랜드 {resolvedBrandName}
                  </span>
                ) : null}
              </div>
              <p className="mt-6 text-sm font-semibold tracking-[0.28em] text-tertiary">
                의류 등록
              </p>
              <h1 className="mt-4 text-3xl font-black text-ink-black md:text-4xl">
                이미지와 실측 정보를 한 번에 등록합니다
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-ink-black/72">
                필수 항목만 순서대로 입력하면 상품 생성, 이미지 업로드, 사이즈
                저장, 3D 처리 상태 확인까지 한 화면에서 이어집니다. 재질은
                선택형으로 입력해 오타를 막고, 서버 규칙에 맞는 재질 표기로
                자동 정리해 저장합니다.
              </p>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-ink-black p-6 text-white shadow-sm">
              <p className="text-xs font-semibold tracking-[0.28em] text-white/55">
                현재 진행 상태
              </p>
              <h2 className="mt-3 text-2xl font-semibold">
                {resolveSubmissionStepLabel(submissionStep)}
              </h2>
              <p className="mt-3 text-sm leading-6 text-white/76">
                전면 이미지는 필수입니다. 등록이 시작되면 대표 이미지 반영과 3D
                처리 진행 상황을 같은 화면에서 확인할 수 있습니다.
              </p>

              <dl className="mt-6 grid gap-3 text-sm text-white/78">
                <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
                  <dt>로그인 사용자</dt>
                  <dd>{user.nickname}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
                  <dt>브랜드 범위</dt>
                  <dd className="font-mono text-xs text-white">{brandScopeLabel}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
                  <dt>재질 비율 합계</dt>
                  <dd
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      materialTotal === 100
                        ? "bg-lime-300/18 text-lime-100"
                        : "bg-amber-300/18 text-amber-100"
                    }`}
                  >
                    {materialTotal}%
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt>사이즈 표 행 수</dt>
                  <dd>{form.sizeRows.length}</dd>
                </div>
              </dl>

              <div className="mt-6 rounded-[1.5rem] border border-white/10 bg-white/5 p-4">
                <p className="text-sm font-semibold text-white">등록 전에 확인</p>
                <p className="mt-2 text-sm leading-6 text-white/72">
                  전면 이미지 선택, 재질 합계 100%, 필요한 사이즈 행 입력 여부를
                  먼저 확인하면 제출 오류를 줄일 수 있습니다.
                </p>
              </div>
            </div>
          </div>
        </section>

        {onboardingSuccess ? (
          <section className="rounded-[1.75rem] border border-lime-300/65 bg-lime-50/92 px-6 py-5 text-sm leading-6 text-lime-900 shadow-[0_18px_45px_rgba(13,19,33,0.08)]">
            {onboardingSuccess}
          </section>
        ) : null}

        <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <form
            onSubmit={(event) => void handleSubmit(event)}
            className="rounded-2xl border border-gray-200 bg-white p-8 shadow-sm"
          >
            <div className="space-y-10">
              <section>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold tracking-[0.24em] text-tertiary">
                      1단계
                    </p>
                    <h2 className="mt-2 text-2xl font-semibold text-ink-black">
                      상품 기본 정보
                    </h2>
                  </div>
                  <span className="rounded-full border border-ink-black/12 bg-eggshell-white px-4 py-2 text-xs font-semibold text-ink-black/60">
                    먼저 저장되는 정보
                  </span>
                </div>

                <div className="mt-6 grid gap-5 md:grid-cols-2">
                  <label className="flex flex-col gap-2">
                    <span className="text-sm font-semibold text-ink-black">
                      의류명
                    </span>
                    <input
                      value={form.name}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          name: event.target.value,
                        }))
                      }
                      placeholder="예: 에버 시그니처 오버핏 셔츠"
                      className="rounded-2xl border border-ink-black/12 bg-white px-4 py-3 text-sm text-ink-black outline-none transition focus:border-tertiary"
                    />
                  </label>

                  <label className="flex flex-col gap-2">
                    <span className="text-sm font-semibold text-ink-black">
                      카테고리
                    </span>
                    <select
                      value={form.category}
                      onChange={(event) => {
                        const nextCategory = event.target.value as GarmentCategory;
                        setForm((current) => ({
                          ...current,
                          category: nextCategory,
                          occlusionHint:
                            getDefaultOcclusionHintForCategory(nextCategory),
                        }));
                      }}
                      className="rounded-2xl border border-ink-black/12 bg-white px-4 py-3 text-sm text-ink-black outline-none transition focus:border-tertiary"
                    >
                      {GARMENT_CATEGORY_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-2">
                    <span className="text-sm font-semibold text-ink-black">
                      가려짐 보정 방식
                    </span>
                    <select
                      value={form.occlusionHint}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          occlusionHint: event.target.value as OcclusionHint,
                        }))
                      }
                      className="rounded-2xl border border-ink-black/12 bg-white px-4 py-3 text-sm text-ink-black outline-none transition focus:border-tertiary"
                    >
                      {OCCLUSION_HINT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-ink-black/55">
                      현재 카테고리 권장값: {recommendedOcclusionLabel}
                    </p>
                  </label>

                  <label className="flex flex-col gap-2">
                    <span className="text-sm font-semibold text-ink-black">
                      판매가
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.price}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          price: event.target.value,
                        }))
                      }
                      placeholder="예: 69000"
                      className="rounded-2xl border border-ink-black/12 bg-white px-4 py-3 text-sm text-ink-black outline-none transition focus:border-tertiary"
                    />
                  </label>

                  <label className="md:col-span-2 flex flex-col gap-2">
                    <span className="text-sm font-semibold text-ink-black">
                      상품 URL
                    </span>
                    <input
                      type="url"
                      value={form.externalUrl}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          externalUrl: event.target.value,
                        }))
                      }
                      placeholder="https://brand.example.com/products/..."
                      className="rounded-2xl border border-ink-black/12 bg-white px-4 py-3 text-sm text-ink-black outline-none transition focus:border-tertiary"
                    />
                  </label>

                  <label className="md:col-span-2 flex flex-col gap-2">
                    <span className="text-sm font-semibold text-ink-black">
                      상품 설명
                    </span>
                    <textarea
                      value={form.description}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          description: event.target.value,
                        }))
                      }
                      rows={4}
                      placeholder="핏, 실루엣, 특징 등을 입력해 주세요."
                      className="rounded-[1.5rem] border border-ink-black/12 bg-white px-4 py-3 text-sm text-ink-black outline-none transition focus:border-tertiary"
                    />
                  </label>
                </div>

                <div className="mt-4 grid gap-3 rounded-[1.5rem] border border-secondary/60 bg-eggshell-white p-4 md:grid-cols-2">
                  {GARMENT_CATEGORY_OPTIONS.map((option) => (
                    <div key={option.value} className="rounded-2xl bg-white px-4 py-3">
                      <p className="text-sm font-semibold text-ink-black">
                        {option.label}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-ink-black/60">
                        {option.description}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold tracking-[0.24em] text-tertiary">
                      2단계
                    </p>
                    <h2 className="mt-2 text-2xl font-semibold text-ink-black">
                      재질 구성
                    </h2>
                  </div>
                  <span className="rounded-full border border-ink-black/12 bg-eggshell-white px-4 py-2 text-xs font-semibold text-ink-black/60">
                    오타 없는 선택형 입력
                  </span>
                </div>

                <div className="mt-4 rounded-[1.5rem] border border-secondary/60 bg-eggshell-white p-5">
                  <p className="text-sm leading-6 text-ink-black/72">
                    재질은 목록에서 선택하고 혼용률만 입력하면 됩니다. 입력값은
                    서버가 이해하는 재질 표기로 자동 정리되며, 혼용률 합계는
                    100%로 맞춰 주세요.
                  </p>
                  {!recognizedMaterial ? (
                    <p className="mt-3 rounded-2xl border border-amber-300/60 bg-amber-100/70 px-4 py-3 text-sm text-amber-900">
                      현재 선택에는 물성 계산에 직접 반영되지 않는 보조 소재만
                      포함되어 있어 기본 재질로 처리될 수 있습니다.
                    </p>
                  ) : null}
                </div>

                <div className="mt-5 space-y-4">
                  {form.materialComponents.map((component, index) => {
                    const selectedOption = getMaterialOption(component.materialKey);

                    return (
                      <div
                        key={component.id}
                        className="grid gap-4 rounded-[1.5rem] border border-ink-black/10 bg-eggshell-white/55 p-4 md:grid-cols-[1.4fr_0.6fr_auto]"
                      >
                        <label className="flex flex-col gap-2">
                          <span className="text-sm font-semibold text-ink-black">
                            재질 {index + 1}
                          </span>
                          <select
                            value={component.materialKey}
                            onChange={(event) =>
                              updateMaterialComponent(
                                component.id,
                                "materialKey",
                                event.target.value,
                              )
                            }
                            className="rounded-2xl border border-ink-black/12 bg-white px-4 py-3 text-sm text-ink-black outline-none transition focus:border-tertiary"
                          >
                            <option value="">재질 선택</option>
                            {MATERIAL_OPTIONS.map((option) => (
                              <option key={option.key} value={option.key}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                          <p className="text-xs leading-5 text-ink-black/55">
                            {selectedOption?.description ??
                              "서버가 인식하는 재질만 선택할 수 있도록 제한했습니다."}
                          </p>
                        </label>

                        <label className="flex flex-col gap-2">
                          <span className="text-sm font-semibold text-ink-black">
                            혼용률
                          </span>
                          <div className="relative">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="1"
                              value={component.percent}
                              onChange={(event) =>
                                updateMaterialComponent(
                                  component.id,
                                  "percent",
                                  event.target.value,
                                )
                              }
                              className="w-full rounded-2xl border border-ink-black/12 bg-white px-4 py-3 pr-10 text-sm text-ink-black outline-none transition focus:border-tertiary"
                            />
                            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-ink-black/45">
                              %
                            </span>
                          </div>
                        </label>

                        <div className="flex items-end justify-end">
                          <button
                            type="button"
                            onClick={() => removeMaterialComponent(component.id)}
                            className="rounded-2xl border border-ink-black/12 bg-white px-4 py-3 text-sm font-semibold text-ink-black transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                          >
                            삭제
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={addMaterialComponent}
                    disabled={form.materialComponents.length >= MAX_MATERIAL_COMPONENTS}
                    className="inline-flex rounded-2xl border border-tertiary/30 bg-eggshell-white px-5 py-3 text-sm font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-primary disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    재질 항목 추가
                  </button>
                  <span
                    className={`rounded-full px-4 py-2 text-xs font-bold ${
                      materialTotal === 100
                        ? "bg-lime-100 text-lime-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    혼용률 합계 {materialTotal}%
                  </span>
                </div>
              </section>

              <section>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold tracking-[0.24em] text-tertiary">
                      3단계
                    </p>
                    <h2 className="mt-2 text-2xl font-semibold text-ink-black">
                      이미지 업로드
                    </h2>
                  </div>
                  <span className="rounded-full border border-ink-black/12 bg-eggshell-white px-4 py-2 text-xs font-semibold text-ink-black/60">
                    이미지 등록
                  </span>
                </div>

                <div className="mt-5 grid gap-5 lg:grid-cols-2">
                  <div className="space-y-3">
                    <label className="inline-flex rounded-2xl bg-primary px-5 py-3 text-sm font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white">
                      전면 이미지 선택
                      <input
                        type="file"
                        accept={GARMENT_IMAGE_ACCEPT}
                        onChange={handleFrontImageChange}
                        className="sr-only"
                      />
                    </label>
                    {fileErrors.front ? (
                      <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                        {fileErrors.front}
                      </p>
                    ) : null}
                    <PreviewCard
                      title="전면 이미지"
                      helper="3D 생성과 대표 이미지 반영의 기준이 되는 사진입니다."
                      previewUrl={frontPreviewUrl}
                      required
                      selectedName={frontImage?.name ?? "선택된 파일 없음"}
                    />
                  </div>

                  <div className="space-y-3">
                    <label className="inline-flex rounded-2xl border border-tertiary/30 bg-eggshell-white px-5 py-3 text-sm font-bold text-ink-black transition-colors hover:border-tertiary hover:bg-primary">
                      후면 이미지 선택
                      <input
                        type="file"
                        accept={GARMENT_IMAGE_ACCEPT}
                        onChange={handleBackImageChange}
                        className="sr-only"
                      />
                    </label>
                    {fileErrors.back ? (
                      <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                        {fileErrors.back}
                      </p>
                    ) : null}
                    <PreviewCard
                      title="후면 이미지"
                      helper="선택 사항이지만 실루엣 보정과 품질 향상에 도움이 됩니다."
                      previewUrl={backPreviewUrl}
                      selectedName={backImage?.name ?? "선택된 파일 없음"}
                    />
                  </div>
                </div>
              </section>

              <section>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold tracking-[0.24em] text-tertiary">
                      4단계
                    </p>
                    <h2 className="mt-2 text-2xl font-semibold text-ink-black">
                      사이즈 차트
                    </h2>
                  </div>
                  <span className="rounded-full border border-ink-black/12 bg-eggshell-white px-4 py-2 text-xs font-semibold text-ink-black/60">
                    실측 정보 저장
                  </span>
                </div>

                <div className="mt-4 rounded-[1.5rem] border border-secondary/60 bg-eggshell-white p-5">
                  <p className="text-sm leading-6 text-ink-black/72">
                    현재 카테고리에서 자주 쓰는 권장 측정 항목:
                    {" "}
                    {MEASUREMENT_FIELD_OPTIONS.filter((field) =>
                      recommendedFieldSet.has(field.key),
                    )
                      .map((field) => field.label)
                      .join(", ")}
                  </p>
                </div>

                <div className="mt-5 space-y-4">
                  {form.sizeRows.map((row, index) => (
                    <div
                      key={row.id}
                      className="rounded-[1.75rem] border border-ink-black/10 bg-white shadow-[0_16px_35px_rgba(13,19,33,0.05)]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-black/8 px-5 py-4">
                        <div>
                          <p className="text-sm font-semibold text-ink-black">
                            사이즈 행 {index + 1}
                          </p>
                          <p className="mt-1 text-xs text-ink-black/55">
                            같은 사이즈와 핏 타입 조합은 한 번만 등록할 수 있습니다.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeSizeRow(row.id)}
                          className="rounded-full border border-ink-black/12 px-4 py-2 text-xs font-semibold text-ink-black/65 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                        >
                          행 삭제
                        </button>
                      </div>

                      <div className="space-y-5 px-5 py-5">
                        <div className="grid gap-4 md:grid-cols-2">
                          <label className="flex flex-col gap-2">
                            <span className="text-sm font-semibold text-ink-black">
                              사이즈
                            </span>
                            <select
                              value={row.size}
                              onChange={(event) =>
                                updateSizeRow(row.id, "size", event.target.value)
                              }
                              className="rounded-2xl border border-ink-black/12 bg-eggshell-white/55 px-4 py-3 text-sm text-ink-black outline-none transition focus:border-tertiary"
                            >
                              <option value="">사이즈 선택</option>
                              {GARMENT_SIZE_OPTIONS.map((sizeOption) => (
                                <option key={sizeOption} value={sizeOption}>
                                  {sizeOption}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="flex flex-col gap-2">
                            <span className="text-sm font-semibold text-ink-black">
                              핏 타입
                            </span>
                            <select
                              value={row.fitType}
                              onChange={(event) =>
                                updateSizeRow(
                                  row.id,
                                  "fitType",
                                  event.target.value,
                                )
                              }
                              className="rounded-2xl border border-ink-black/12 bg-eggshell-white/55 px-4 py-3 text-sm text-ink-black outline-none transition focus:border-tertiary"
                            >
                              {GARMENT_FIT_TYPE_OPTIONS.map((fitType) => (
                                <option key={fitType.value} value={fitType.value}>
                                  {fitType.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                          {MEASUREMENT_FIELD_OPTIONS.map((field) => (
                            <label
                              key={field.key}
                              className={`flex flex-col gap-2 rounded-[1.25rem] border px-4 py-4 ${
                                recommendedFieldSet.has(field.key)
                                  ? "border-tertiary/35 bg-eggshell-white"
                                  : "border-ink-black/8 bg-white"
                              }`}
                            >
                              <span className="flex items-center justify-between gap-3 text-sm font-semibold text-ink-black">
                                {field.label}
                                {recommendedFieldSet.has(field.key) ? (
                                  <span className="rounded-full bg-primary px-2 py-1 text-[10px] font-bold text-ink-black">
                                    권장
                                  </span>
                                ) : null}
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="0.1"
                                value={row[field.key]}
                                onChange={(event) =>
                                  updateSizeRow(
                                    row.id,
                                    field.key,
                                    event.target.value,
                                  )
                                }
                                placeholder="0.0"
                                className="rounded-2xl border border-ink-black/12 bg-white px-4 py-3 text-sm text-ink-black outline-none transition focus:border-tertiary"
                              />
                              <span className="text-xs leading-5 text-ink-black/55">
                                {field.description}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-5">
                  <button
                    type="button"
                    onClick={addSizeRow}
                    disabled={form.sizeRows.length >= MAX_SIZE_ROWS}
                    className="inline-flex rounded-2xl border border-tertiary/30 bg-eggshell-white px-5 py-3 text-sm font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-primary disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    사이즈 행 추가
                  </button>
                </div>
              </section>

              {materialPreview ? (
                <section className="rounded-[1.5rem] border border-secondary/60 bg-eggshell-white p-5">
                  <p className="text-xs font-semibold tracking-[0.24em] text-tertiary">
                    전송 전 확인
                  </p>
                  <p className="mt-3 text-sm leading-6 text-ink-black/72">
                    서버에 저장될 재질 표기:
                  </p>
                  <div className="mt-3 rounded-2xl border border-white/70 bg-white px-4 py-3 font-mono text-sm text-ink-black">
                    {materialPreview}
                  </div>
                </section>
              ) : null}

              {submissionError ? (
                <div className="rounded-[1.5rem] border border-red-200 bg-red-50 px-5 py-4 text-sm leading-6 text-red-700">
                  {submissionError}
                </div>
              ) : null}

              {thumbnailWarning ? (
                <div className="rounded-[1.5rem] border border-amber-300/60 bg-amber-100/75 px-5 py-4 text-sm leading-6 text-amber-900">
                  {thumbnailWarning}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex rounded-2xl bg-primary px-6 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {isSubmitting
                    ? `${resolveSubmissionStepLabel(submissionStep)}...`
                    : "의류 등록하기"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForm(createInitialFormState());
                    setFrontImage(null);
                    setBackImage(null);
                    setFileErrors({ front: null, back: null });
                    setSubmissionError(null);
                  }}
                  className="inline-flex rounded-2xl border border-ink-black/12 bg-white px-6 py-4 text-base font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white"
                >
                  폼 초기화
                </button>
              </div>
            </div>
          </form>

          <aside className="space-y-6 xl:sticky xl:top-6 xl:self-start">
            <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-semibold tracking-[0.24em] text-tertiary">
                최근 등록 결과
              </p>
              {submittedGarment ? (
                <>
                  <h2 className="mt-3 text-2xl font-semibold text-ink-black">
                    {submittedGarment.name}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-ink-black/70">
                    생성 시각 {formatDateTime(submittedGarment.created_at)}
                  </p>

                  {submittedGarment.thumbnail_url ? (
                    <div className="mt-5 overflow-hidden rounded-[1.5rem] border border-ink-black/10 bg-eggshell-white">
                      <img
                        src={resolveApiAssetUrl(submittedGarment.thumbnail_url)}
                        alt={submittedGarment.name}
                        className="h-56 w-full object-cover"
                      />
                    </div>
                  ) : null}

                  <dl className="mt-5 grid gap-3 text-sm text-ink-black/75">
                    <div className="flex items-center justify-between gap-4 border-b border-ink-black/8 pb-3">
                      <dt>상품 ID</dt>
                      <dd className="font-mono text-xs text-ink-black">
                        {submittedGarment.id}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 border-b border-ink-black/8 pb-3">
                      <dt>카테고리</dt>
                      <dd>{resolveCategoryLabel(submittedGarment.category)}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 border-b border-ink-black/8 pb-3">
                      <dt>후면 이미지</dt>
                      <dd>{submittedBackImage ? "등록됨" : "미등록"}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <dt>사이즈 행</dt>
                      <dd>{submittedSizeCount}</dd>
                    </div>
                  </dl>

                  {submittedMaterial ? (
                    <div className="mt-5 rounded-[1.5rem] border border-secondary/60 bg-eggshell-white px-4 py-4">
                      <p className="text-xs font-semibold tracking-[0.22em] text-tertiary">
                        저장된 재질 표기
                      </p>
                      <p className="mt-3 text-sm leading-6 text-ink-black/72">
                        {submittedMaterial}
                      </p>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="mt-3 text-sm leading-6 text-ink-black/68">
                  아직 등록한 의류가 없습니다. 등록이 완료되면 상품 ID, 대표
                  이미지, 사이즈 저장 결과가 여기에 표시됩니다.
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-semibold tracking-[0.24em] text-tertiary">
                3D 처리 진행 상황
              </p>
              {pipelineStatus ? (
                <>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <h2 className="text-2xl font-semibold text-ink-black">
                      {PIPELINE_STAGE_LABELS[pipelineStatus.stage]}
                    </h2>
                    <span className="rounded-full bg-eggshell-white px-3 py-1 text-xs font-semibold text-ink-black/70">
                      {Math.round(pipelineStatus.progress * 100)}%
                    </span>
                  </div>
                  <div className="mt-4 h-3 overflow-hidden rounded-full bg-eggshell-white">
                    <div
                      className="h-full rounded-full bg-[linear-gradient(90deg,#87A330_0%,#A1C349_100%)] transition-[width]"
                      style={{
                        width: `${Math.max(
                          8,
                          Math.round(pipelineStatus.progress * 100),
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="mt-4 text-sm leading-6 text-ink-black/72">
                    {pipelineStatus.message}
                  </p>
                  <p className="mt-3 font-mono text-xs text-ink-black/55">
                    상품 ID {pipelineStatus.garmentId}
                  </p>
                </>
              ) : (
                <p className="mt-3 text-sm leading-6 text-ink-black/68">
                  전면 이미지가 업로드되면 이곳에서 처리 상태가 자동으로
                  업데이트됩니다.
                </p>
              )}

              {pipelineError ? (
                <div className="mt-4 rounded-[1.25rem] border border-amber-300/60 bg-amber-100/75 px-4 py-3 text-sm text-amber-900">
                  {pipelineError}
                </div>
              ) : null}
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
