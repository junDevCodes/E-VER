import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'

import * as garmentsApi from '../api/garments'
import { StatusBadge } from '../components/StatusBadge'
import { formatDateTime } from '../lib/format'
import { getStageMeta, isTerminalStage } from '../lib/garmentStage'
import { GARMENT_CATEGORIES, GARMENT_FIT_OPTIONS, GARMENT_SIZE_OPTIONS, type VariantFormValue } from '../types/garment'

const initialVariantForm: VariantFormValue = {
  color: '',
  size: 'M',
  fitType: 'regular',
  isDefault: false,
  memo: '',
}

export function GarmentDetailPage() {
  const { id = '' } = useParams()
  const [variants, setVariants] = useState(garmentsApi.variantRepository.list(id))
  const [variantForm, setVariantForm] = useState<VariantFormValue>(initialVariantForm)
  const garmentQuery = useQuery({
    queryKey: ['garment', id],
    queryFn: () => garmentsApi.get(id),
  })
  const statusQuery = useQuery({
    queryKey: ['garment-status', id],
    queryFn: () => garmentsApi.getPipelineStatus(id),
    enabled: id.length > 0,
    refetchInterval: (query) => {
      const stage = query.state.data?.stage
      return stage !== undefined && isTerminalStage(stage) ? false : 3_000
    },
  })
  const rigMutation = useMutation({
    mutationFn: (useBlender: boolean) => garmentsApi.updateStage(id, useBlender),
    onSuccess: () => {
      void garmentQuery.refetch()
      void statusQuery.refetch()
    },
  })

  useEffect(() => {
    setVariants(garmentsApi.variantRepository.list(id))
  }, [id])

  const garment = garmentQuery.data

  const categoryLabel = useMemo(() => {
    if (garment === undefined) {
      return '미분류'
    }

    return GARMENT_CATEGORIES.find((option) => option.value === garment.category)?.label ?? '미분류'
  }, [garment])

  if (garment === undefined) {
    return <div className="rounded-[28px] border border-[var(--line)] bg-[var(--surface-strong)] p-8 text-sm text-[var(--muted)]">의류 정보를 불러오는 중입니다.</div>
  }

  const currentStage = statusQuery.data?.stage ?? garment.stage
  const currentMeta = getStageMeta(currentStage)

  const handleCreateVariant = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setVariants(garmentsApi.variantRepository.create(id, variantForm))
    setVariantForm(initialVariantForm)
  }

  return (
    <div className="space-y-6">
      <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">의류 상세</p>
              <h3 className="mt-2 text-3xl font-semibold text-[var(--ink)]">{garment.name}</h3>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-[var(--muted)]">{garment.description || '설명이 아직 등록되지 않았습니다.'}</p>
            </div>
            <StatusBadge stage={currentStage} />
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[
              ['생성일', formatDateTime(garment.createdAt)],
              ['마지막 변경', formatDateTime(garment.updatedAt)],
              ['카테고리', categoryLabel],
              ['변형 수', `${variants.length}개`],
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
              <div className="flex h-[340px] items-center justify-center text-sm text-[var(--muted)]">원본 이미지가 아직 없습니다.</div>
            )}
          </div>
        </article>

        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">파이프라인 상태</p>
          <div className="mt-5 space-y-4 rounded-[24px] border border-[var(--line)] bg-white/72 p-5">
            <div className="flex items-center justify-between gap-4">
              <StatusBadge stage={currentStage} />
              <span className="text-lg font-semibold text-[var(--ink)]">{statusQuery.data?.progress ?? 0}%</span>
            </div>
            <p className="text-sm text-[var(--muted)]">{currentMeta.description}</p>
            <div className="h-3 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-[var(--brand)] transition-all" style={{ width: `${statusQuery.data?.progress ?? 0}%` }} />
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

      <section className="grid gap-6 xl:grid-cols-[0.92fr_1.08fr]">
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">변형 등록</p>
          <form className="mt-5 space-y-4" onSubmit={handleCreateVariant}>
            <label className="block">
              <span className="mb-2 block text-sm font-medium text-[var(--ink)]">색상</span>
              <input
                className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                onChange={(event) => setVariantForm((current) => ({ ...current, color: event.target.value }))}
                placeholder="예: 네이비"
                required
                value={variantForm.color}
              />
            </label>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-[var(--ink)]">사이즈</span>
                <select
                  className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                  onChange={(event) => setVariantForm((current) => ({ ...current, size: event.target.value }))}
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
                <span className="mb-2 block text-sm font-medium text-[var(--ink)]">핏 타입</span>
                <select
                  className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                  onChange={(event) => setVariantForm((current) => ({ ...current, fitType: event.target.value as VariantFormValue['fitType'] }))}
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

            <label className="block">
              <span className="mb-2 block text-sm font-medium text-[var(--ink)]">운영 메모</span>
              <textarea
                className="min-h-28 w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                onChange={(event) => setVariantForm((current) => ({ ...current, memo: event.target.value }))}
                placeholder="재입고 예정, 대표 촬영본 여부 등을 기록하세요"
                value={variantForm.memo}
              />
            </label>

            <label className="flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-sm text-[var(--ink)]">
              <input
                checked={variantForm.isDefault}
                onChange={(event) => setVariantForm((current) => ({ ...current, isDefault: event.target.checked }))}
                type="checkbox"
              />
              기본 변형으로 지정
            </label>

            <button className="w-full rounded-2xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b]" type="submit">
              변형 추가
            </button>
          </form>
        </article>

        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">등록된 변형</p>
          <div className="mt-5 space-y-3">
            {variants.map((variant) => (
              <div key={variant.id} className="rounded-[24px] border border-[var(--line)] bg-white/72 p-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-semibold text-[var(--ink)]">
                        {variant.color} / {variant.size}
                      </p>
                      {variant.isDefault ? <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-xs font-semibold text-[var(--brand)]">기본</span> : null}
                    </div>
                    <p className="mt-2 text-sm text-[var(--muted)]">핏 타입: {GARMENT_FIT_OPTIONS.find((option) => option.value === variant.fitType)?.label}</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">{variant.memo || '운영 메모가 없습니다.'}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      className="rounded-xl border border-[var(--line)] px-3 py-2 text-sm"
                      onClick={() => setVariants(garmentsApi.variantRepository.update(id, variant.id))}
                      type="button"
                    >
                      기본 지정
                    </button>
                    <button
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
                      onClick={() => setVariants(garmentsApi.variantRepository.delete(id, variant.id))}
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
