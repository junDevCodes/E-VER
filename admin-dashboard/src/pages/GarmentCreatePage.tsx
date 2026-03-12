import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import * as garmentsApi from '../api/garments'
import { StatusBadge } from '../components/StatusBadge'
import { toErrorMessage } from '../lib/errors'
import { getStageMeta, isTerminalStage } from '../lib/garmentStage'
import { GARMENT_CATEGORIES, type GarmentCategory } from '../types/garment'

export function GarmentCreatePage() {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [category, setCategory] = useState<GarmentCategory>('top')
  const [description, setDescription] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const createMutation = useMutation({
    mutationFn: garmentsApi.create,
    onSuccess: async (response) => {
      setCreatedId(response.id)
      setNotice('의류 등록이 접수되었습니다. 파이프라인 상태를 계속 추적합니다.')
      await queryClient.invalidateQueries({ queryKey: ['garments'] })
    },
    onError: (error) => {
      setNotice(toErrorMessage(error, '의류 등록에 실패했습니다.'))
    },
  })

  const statusQuery = useQuery({
    queryKey: ['garment-status', createdId],
    queryFn: () => garmentsApi.getPipelineStatus(createdId ?? ''),
    enabled: createdId !== null,
    refetchInterval: (query) => {
      const stage = query.state.data?.stage
      return stage !== undefined && isTerminalStage(stage) ? false : 3_000
    },
  })

  const previewUrl = useMemo(() => {
    if (image === null) {
      return null
    }

    return URL.createObjectURL(image)
  }, [image])

  useEffect(() => {
    return () => {
      if (previewUrl !== null) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    await createMutation.mutateAsync({
      name,
      category,
      description,
      image,
    })
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
      <section className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">새 의류 등록</p>
          <h3 className="mt-2 text-2xl font-semibold text-[var(--ink)]">이미지와 메타데이터 업로드</h3>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
            카테고리는 현재 프론트에서 관리하며, 업로드 이후 파이프라인 상태는 실시간 폴링으로 갱신됩니다.
          </p>
        </div>

        <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
          <div className="grid gap-5 md:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-sm font-medium text-[var(--ink)]">이름</span>
              <input
                className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                onChange={(event) => setName(event.target.value)}
                placeholder="예: 프리미엄 코튼 셔츠"
                required
                value={name}
              />
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-medium text-[var(--ink)]">카테고리</span>
              <select
                className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                onChange={(event) => setCategory(event.target.value as GarmentCategory)}
                value={category}
              >
                {GARMENT_CATEGORIES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-[var(--ink)]">설명</span>
            <textarea
              className="min-h-36 w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
              onChange={(event) => setDescription(event.target.value)}
              placeholder="원단 특징, 용도, 운영 메모를 입력하세요"
              value={description}
            />
          </label>

          <label className="flex min-h-52 cursor-pointer flex-col items-center justify-center rounded-[28px] border border-dashed border-[var(--line)] bg-white/75 px-6 py-8 text-center transition hover:border-[var(--brand)]">
            <span className="text-base font-semibold text-[var(--ink)]">이미지 드래그 앤 드롭 또는 클릭 업로드</span>
            <span className="mt-3 text-sm leading-6 text-[var(--muted)]">PNG, JPG, WEBP 형식을 권장합니다.</span>
            <input
              className="sr-only"
              onChange={(event) => setImage(event.target.files?.[0] ?? null)}
              type="file"
            />
            {image !== null ? <span className="mt-4 rounded-full bg-[var(--brand-soft)] px-4 py-2 text-sm text-[var(--brand)]">{image.name}</span> : null}
          </label>

          {notice !== null ? (
            <div className="rounded-2xl border border-[var(--line)] bg-[#fff6ea] px-4 py-3 text-sm text-[var(--muted)]">{notice}</div>
          ) : null}

          <button
            className="w-full rounded-2xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={createMutation.isPending}
            type="submit"
          >
            {createMutation.isPending ? '등록 요청 중...' : '의류 등록 시작'}
          </button>
        </form>
      </section>

      <section className="space-y-6">
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">미리보기</p>
          <div className="mt-5 overflow-hidden rounded-[28px] border border-[var(--line)] bg-white/70">
            {previewUrl !== null ? (
              <img alt="업로드 미리보기" className="h-[320px] w-full object-cover" src={previewUrl} />
            ) : (
              <div className="flex h-[320px] items-center justify-center px-6 text-center text-sm text-[var(--muted)]">
                선택한 이미지가 여기에 표시됩니다.
              </div>
            )}
          </div>
        </article>

        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">파이프라인 상태</p>
          {statusQuery.data !== undefined ? (
            <div className="mt-4 space-y-4 rounded-[24px] border border-[var(--line)] bg-white/70 p-5">
              <div className="flex items-center justify-between gap-4">
                <StatusBadge stage={statusQuery.data.stage} />
                <span className="text-lg font-semibold text-[var(--ink)]">{statusQuery.data.progress}%</span>
              </div>
              <p className="text-sm text-[var(--muted)]">{getStageMeta(statusQuery.data.stage).description}</p>
              <div className="h-3 overflow-hidden rounded-full bg-slate-200">
                <div className="h-full rounded-full bg-[var(--brand)] transition-all" style={{ width: `${statusQuery.data.progress}%` }} />
              </div>
              <p className="text-sm text-[var(--muted)]">{statusQuery.data.message}</p>
              <Link className="inline-flex text-sm font-medium text-[var(--brand)]" to={`/garments/${createdId}`}>
                상세 페이지로 이동
              </Link>
            </div>
          ) : (
            <p className="mt-4 text-sm text-[var(--muted)]">등록 후 상태 카드가 자동으로 활성화됩니다.</p>
          )}
        </article>
      </section>
    </div>
  )
}
