import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'

import * as garmentsApi from '../api/garments'
import { GarmentImageManager } from '../components/GarmentImageManager'
import { GarmentModelPreview } from '../components/GarmentModelPreview'
import { StatusBadge } from '../components/StatusBadge'
import { toErrorMessage } from '../lib/errors'
import { formatDateTime } from '../lib/format'
import { getStageMeta, isTerminalStage } from '../lib/garmentStage'
import {
  GARMENT_CATEGORIES,
  GARMENT_FIT_OPTIONS,
  GARMENT_OCCLUSION_HINT_OPTIONS,
  GARMENT_SIZE_OPTIONS,
  MEASUREMENT_FIELDS,
  type VariantFormValue,
} from '../types/garment'

const INPUT_CLASS =
  'w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]'

const LABEL_CLASS = 'mb-1 block text-sm font-medium text-[var(--ink)]'

const INITIAL_VARIANT_FORM: VariantFormValue = {
  color: '',
  pattern: 'solid',
  size: 'M',
  fitType: 'regular',
  isDefault: false,
  shoulderWidthCm: '',
  chestCm: '',
  totalLengthCm: '',
  waistCm: '',
  hipCm: '',
  sleeveLengthCm: '',
  inseamCm: '',
  riseCm: '',
}

/** 문자열 측정값을 숫자 또는 null로 변환 */
function parseMeasurement(value: string): number | null {
  const trimmed = value.trim()
  if (trimmed === '') return null
  const num = Number(trimmed)
  return Number.isFinite(num) && num >= 0 ? num : null
}

export function GarmentDetailPage(): React.ReactElement {
  const { id = '' } = useParams()
  const queryClient = useQueryClient()

  const [variantForm, setVariantForm] = useState<VariantFormValue>(INITIAL_VARIANT_FORM)
  const [notice, setNotice] = useState<{ type: 'info' | 'error'; message: string } | null>(null)

  // ── 의류 상세 조회 ──
  const garmentQuery = useQuery({
    queryKey: ['garment', id],
    queryFn: () => garmentsApi.get(id),
    enabled: id.length > 0,
  })

  // ── 파이프라인 상태 폴링 ──
  const statusQuery = useQuery({
    queryKey: ['garment-status', id],
    queryFn: () => garmentsApi.getPipelineStatus(id),
    enabled: id.length > 0,
    refetchInterval: (query) => {
      const stage = query.state.data?.stage
      return stage !== undefined && isTerminalStage(stage) ? false : 3_000
    },
  })

  // ── 리깅 뮤테이션 ──
  const rigMutation = useMutation({
    mutationFn: (useBlender: boolean) => garmentsApi.updateStage(id, useBlender),
    onSuccess: () => {
      void garmentQuery.refetch()
      void statusQuery.refetch()
    },
  })

  // ── 변형 생성 뮤테이션 ──
  const createVariantMutation = useMutation({
    mutationFn: (form: VariantFormValue) =>
      garmentsApi.createVariant(id, {
        color: form.color,
        pattern: form.pattern,
        size: form.size,
        fitType: form.fitType,
        isDefault: form.isDefault,
        shoulderWidthCm: parseMeasurement(form.shoulderWidthCm),
        chestCm: parseMeasurement(form.chestCm),
        totalLengthCm: parseMeasurement(form.totalLengthCm),
        waistCm: parseMeasurement(form.waistCm),
        hipCm: parseMeasurement(form.hipCm),
        sleeveLengthCm: parseMeasurement(form.sleeveLengthCm),
        inseamCm: parseMeasurement(form.inseamCm),
        riseCm: parseMeasurement(form.riseCm),
      }),
    onSuccess: () => {
      setVariantForm(INITIAL_VARIANT_FORM)
      setNotice({ type: 'info', message: '변형이 등록되었습니다.' })
      void queryClient.invalidateQueries({ queryKey: ['garment', id] })
    },
    onError: (error) => {
      setNotice({ type: 'error', message: toErrorMessage(error, '변형 등록에 실패했습니다.') })
    },
  })

  // ── 변형 기본 지정 뮤테이션 ──
  const setDefaultMutation = useMutation({
    mutationFn: (variantId: string) => garmentsApi.updateVariant(id, variantId, { isDefault: true }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['garment', id] })
    },
    onError: (error) => {
      setNotice({ type: 'error', message: toErrorMessage(error, '기본 변형 지정에 실패했습니다.') })
    },
  })

  // ── 변형 삭제 뮤테이션 ──
  const deleteVariantMutation = useMutation({
    mutationFn: (variantId: string) => garmentsApi.deleteVariant(id, variantId),
    onSuccess: () => {
      setNotice({ type: 'info', message: '변형이 삭제되었습니다.' })
      void queryClient.invalidateQueries({ queryKey: ['garment', id] })
    },
    onError: (error) => {
      setNotice({ type: 'error', message: toErrorMessage(error, '변형 삭제에 실패했습니다.') })
    },
  })

  const garment = garmentQuery.data

  const categoryLabel = useMemo(() => {
    if (garment === undefined) return '미분류'
    return GARMENT_CATEGORIES.find((o) => o.value === garment.category)?.label ?? '미분류'
  }, [garment])

  const occlusionHintLabel = useMemo(() => {
    if (garment === undefined || garment.occlusionHint === null) return '자동 판단'
    return GARMENT_OCCLUSION_HINT_OPTIONS.find((o) => o.value === garment.occlusionHint)?.label ?? '자동 판단'
  }, [garment])

  if (garmentQuery.isLoading) {
    return (
      <div className="rounded-[28px] border border-[var(--line)] bg-[var(--surface-strong)] p-8 text-sm text-[var(--muted)]">
        의류 정보를 불러오는 중입니다.
      </div>
    )
  }

  if (garmentQuery.isError || garment === undefined) {
    return (
      <div className="rounded-[28px] border border-red-200 bg-red-50 p-8 text-sm text-red-700">
        {garmentQuery.isError
          ? toErrorMessage(garmentQuery.error, '의류 정보를 불러오지 못했습니다.')
          : '의류 정보를 불러오는 중입니다.'}
      </div>
    )
  }

  const currentStage = statusQuery.data?.stage ?? garment.stage
  const currentMeta = getStageMeta(currentStage)
  const variants = garment.variants

  const handleCreateVariant = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    createVariantMutation.mutate(variantForm)
  }

  const updateFormField = (field: keyof VariantFormValue, value: string | boolean): void => {
    setVariantForm((current) => ({ ...current, [field]: value }))
  }

  return (
    <div className="space-y-6">
      {/* ── 알림 영역 ── */}
      {notice !== null ? (
        <div
          className={`rounded-2xl border px-4 py-3 text-sm ${
            notice.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          {notice.message}
          <button
            className="ml-3 text-xs underline"
            onClick={() => setNotice(null)}
            type="button"
          >
            닫기
          </button>
        </div>
      ) : null}

      {/* ── 상단: 기본 정보 + 파이프라인 ── */}
      <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        {/* 기본 정보 */}
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">의류 상세</p>
              <h3 className="mt-2 text-3xl font-semibold text-[var(--ink)]">{garment.name}</h3>
              {garment.brandName !== null ? (
                <p className="mt-1 text-sm font-medium text-[var(--brand)]">{garment.brandName}</p>
              ) : null}
              <p className="mt-3 max-w-3xl text-sm leading-6 text-[var(--muted)]">
                {garment.description || '설명이 아직 등록되지 않았습니다.'}
              </p>
            </div>
            <StatusBadge stage={currentStage} />
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[
              ['생성일', formatDateTime(garment.createdAt)],
              ['마지막 변경', formatDateTime(garment.updatedAt)],
              ['카테고리', categoryLabel],
              ['전경 복원 힌트', occlusionHintLabel],
              ['변형 수', `${variants.length}개`],
              ['소재', garment.material ?? '-'],
              ['가격', garment.price !== null ? `${Number(garment.price).toLocaleString()}원` : '-'],
              ['외부 링크', garment.externalUrl !== null ? '있음' : '-'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl border border-[var(--line)] bg-white/70 px-4 py-4">
                <p className="text-xs uppercase tracking-[0.22em] text-[var(--muted)]">{label}</p>
                <p className="mt-3 text-base font-semibold text-[var(--ink)]">{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 overflow-hidden rounded-[28px] border border-[var(--line)] bg-white/70">
            {garment.originalImageUrl !== null ? (
              <img alt={garment.name} className="h-[340px] w-full object-cover" src={garment.originalImageUrl} />
            ) : (
              <div className="flex h-[340px] items-center justify-center text-sm text-[var(--muted)]">
                원본 이미지가 아직 없습니다.
              </div>
            )}
          </div>
        </article>

        {/* 파이프라인 상태 */}
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">파이프라인 상태</p>
          <div className="mt-5 space-y-4 rounded-[24px] border border-[var(--line)] bg-white/72 p-5">
            <div className="flex items-center justify-between gap-4">
              <StatusBadge stage={currentStage} />
              <span className="text-lg font-semibold text-[var(--ink)]">{statusQuery.data?.progress ?? 0}%</span>
            </div>
            <p className="text-sm text-[var(--muted)]">{currentMeta.description}</p>
            <div className="h-3 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-[var(--brand)] transition-all"
                style={{ width: `${statusQuery.data?.progress ?? 0}%` }}
              />
            </div>
            <p className="text-sm text-[var(--muted)]">{statusQuery.data?.message ?? '상태를 불러오는 중입니다.'}</p>
            {rigMutation.data?.message ? (
              <div className="rounded-2xl border border-[var(--line)] bg-[#fff6ea] px-4 py-3 text-sm text-[var(--muted)]">
                {rigMutation.data.message}
              </div>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                className="rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-medium text-[var(--ink)] transition hover:border-[var(--brand)] disabled:opacity-60"
                disabled={rigMutation.isPending}
                onClick={() => rigMutation.mutate(true)}
                type="button"
              >
                Blender 리깅 재시도
              </button>
              <button
                className="rounded-2xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b] disabled:opacity-60"
                disabled={rigMutation.isPending}
                onClick={() => rigMutation.mutate(false)}
                type="button"
              >
                폴백 경로 갱신
              </button>
            </div>
          </div>
        </article>
      </section>

      <GarmentModelPreview
        garmentName={garment.name}
        modelUrl={garment.glbUrl}
        stage={currentStage}
        variants={variants}
      />

      {/* ── 중간: 이미지 관리 + 에셋 상태 ── */}
      <GarmentImageManager
        assetStatus={currentStage}
        garmentId={id}
        images={garment.images}
        modelUrl={garment.glbUrl}
      />

      {/* ── 하단: 변형 등록 + 등록된 변형 목록 ── */}
      <section className="grid gap-6 xl:grid-cols-[0.92fr_1.08fr]">
        {/* 변형 등록 폼 */}
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">변형 등록</p>
          <form className="mt-5 space-y-4" onSubmit={handleCreateVariant}>
            {/* 기본 정보 */}
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className={LABEL_CLASS}>
                  색상 <span className="text-red-500">*</span>
                </span>
                <input
                  className={INPUT_CLASS}
                  maxLength={50}
                  onChange={(e) => updateFormField('color', e.target.value)}
                  placeholder="예: 네이비"
                  required
                  value={variantForm.color}
                />
              </label>

              <label className="block">
                <span className={LABEL_CLASS}>패턴</span>
                <input
                  className={INPUT_CLASS}
                  maxLength={50}
                  onChange={(e) => updateFormField('pattern', e.target.value)}
                  placeholder="예: solid, stripe, check"
                  value={variantForm.pattern}
                />
              </label>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className={LABEL_CLASS}>
                  사이즈 <span className="text-red-500">*</span>
                </span>
                <select
                  className={INPUT_CLASS}
                  onChange={(e) => updateFormField('size', e.target.value)}
                  value={variantForm.size}
                >
                  {GARMENT_SIZE_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className={LABEL_CLASS}>핏 타입</span>
                <select
                  className={INPUT_CLASS}
                  onChange={(e) => updateFormField('fitType', e.target.value)}
                  value={variantForm.fitType}
                >
                  {GARMENT_FIT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* 실측 치수 입력 */}
            <fieldset>
              <legend className="mb-3 text-sm font-semibold text-[var(--ink)]">실측 치수 (선택)</legend>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                {MEASUREMENT_FIELDS.map((field) => (
                  <label key={field.key} className="block">
                    <span className="mb-1 block text-xs text-[var(--muted)]">{field.label}</span>
                    <div className="flex items-center gap-1">
                      <input
                        className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none transition focus:border-[var(--brand)]"
                        inputMode="decimal"
                        onChange={(e) => {
                          const value = e.target.value.replace(/[^0-9.]/g, '')
                          updateFormField(field.key as keyof VariantFormValue, value)
                        }}
                        placeholder="-"
                        value={variantForm[field.key as keyof VariantFormValue] as string}
                      />
                      <span className="text-xs text-[var(--muted)]">{field.unit}</span>
                    </div>
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-sm text-[var(--ink)]">
              <input
                checked={variantForm.isDefault}
                onChange={(e) => updateFormField('isDefault', e.target.checked)}
                type="checkbox"
              />
              기본 변형으로 지정
            </label>

            <button
              className="w-full rounded-2xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={createVariantMutation.isPending}
              type="submit"
            >
              {createVariantMutation.isPending ? '등록 중...' : '변형 추가'}
            </button>
          </form>
        </article>

        {/* 등록된 변형 목록 */}
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">
            등록된 변형 ({variants.length}개)
          </p>
          <div className="mt-5 space-y-3">
            {variants.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--muted)]">등록된 변형이 없습니다.</p>
            ) : null}
            {variants.map((variant) => (
              <div key={variant.id} className="rounded-[24px] border border-[var(--line)] bg-white/72 p-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-semibold text-[var(--ink)]">
                        {variant.color} / {variant.size}
                      </p>
                      {variant.pattern !== 'solid' ? (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                          {variant.pattern}
                        </span>
                      ) : null}
                      {variant.isDefault ? (
                        <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-xs font-semibold text-[var(--brand)]">
                          기본
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      핏: {GARMENT_FIT_OPTIONS.find((o) => o.value === variant.fitType)?.label ?? variant.fitType}
                    </p>

                    {/* 실측 치수 표시 */}
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                      {MEASUREMENT_FIELDS.map((field) => {
                        const value = variant[field.key as keyof typeof variant] as number | null
                        if (value === null) return null
                        return (
                          <span key={field.key} className="text-xs text-[var(--muted)]">
                            {field.label}: {value}{field.unit}
                          </span>
                        )
                      })}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {!variant.isDefault ? (
                      <button
                        className="rounded-xl border border-[var(--line)] px-3 py-2 text-sm transition hover:border-[var(--brand)] disabled:opacity-60"
                        disabled={setDefaultMutation.isPending}
                        onClick={() => setDefaultMutation.mutate(variant.id)}
                        type="button"
                      >
                        기본 지정
                      </button>
                    ) : null}
                    <button
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                      disabled={deleteVariantMutation.isPending}
                      onClick={() => deleteVariantMutation.mutate(variant.id)}
                      type="button"
                    >
                      삭제
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>
    </div>
  )
}
