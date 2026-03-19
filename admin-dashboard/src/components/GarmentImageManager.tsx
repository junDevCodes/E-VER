import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import * as garmentsApi from '../api/garments'
import { toErrorMessage } from '../lib/errors'
import { IMAGE_TYPE_OPTIONS, type GarmentImage } from '../types/garment'

const INPUT_CLASS =
  'w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]'

interface Props {
  garmentId: string
  images: GarmentImage[]
  assetStatus: string
  modelUrl: string | null
}

export function GarmentImageManager({ garmentId, images, assetStatus, modelUrl }: Props): React.ReactElement {
  const queryClient = useQueryClient()
  const [imageType, setImageType] = useState('front')
  const [files, setFiles] = useState<File[]>([])
  const [notice, setNotice] = useState<{ type: 'info' | 'error'; message: string } | null>(null)

  const invalidateGarment = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['garment', garmentId] })
  }

  // ── 이미지 업로드 ──
  const uploadMutation = useMutation({
    mutationFn: () => garmentsApi.uploadImages(garmentId, files, imageType),
    onSuccess: (uploaded) => {
      setFiles([])
      setNotice({ type: 'info', message: `${uploaded.length}장의 이미지가 업로드되었습니다.` })
      invalidateGarment()
    },
    onError: (error) => {
      setNotice({ type: 'error', message: toErrorMessage(error, '이미지 업로드에 실패했습니다.') })
    },
  })

  // ── 대표 이미지 지정 ──
  const setPrimaryMutation = useMutation({
    mutationFn: (imageId: string) => garmentsApi.updateImage(garmentId, imageId, { isPrimary: true }),
    onSuccess: () => invalidateGarment(),
    onError: (error) => {
      setNotice({ type: 'error', message: toErrorMessage(error, '대표 이미지 지정에 실패했습니다.') })
    },
  })

  // ── 정렬 순서 변경 ──
  const updateSortMutation = useMutation({
    mutationFn: ({ imageId, sortOrder }: { imageId: string; sortOrder: number }) =>
      garmentsApi.updateImage(garmentId, imageId, { sortOrder }),
    onSuccess: () => invalidateGarment(),
    onError: (error) => {
      setNotice({ type: 'error', message: toErrorMessage(error, '정렬 순서 변경에 실패했습니다.') })
    },
  })

  // ── 이미지 삭제 ──
  const deleteMutation = useMutation({
    mutationFn: (imageId: string) => garmentsApi.deleteImage(garmentId, imageId),
    onSuccess: () => {
      setNotice({ type: 'info', message: '이미지가 삭제되었습니다.' })
      invalidateGarment()
    },
    onError: (error) => {
      setNotice({ type: 'error', message: toErrorMessage(error, '이미지 삭제에 실패했습니다.') })
    },
  })

  const sortedImages = [...images].sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1
    return a.sortOrder - b.sortOrder
  })

  const handleUpload = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (files.length === 0) return
    uploadMutation.mutate()
  }

  const imageTypeLabel = (type: string): string =>
    IMAGE_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type

  const isMutating =
    uploadMutation.isPending ||
    setPrimaryMutation.isPending ||
    updateSortMutation.isPending ||
    deleteMutation.isPending

  return (
    <section className="grid gap-6 xl:grid-cols-[0.92fr_1.08fr]">
      {/* 이미지 업로드 + 에셋 상태 */}
      <div className="space-y-6">
        {/* 이미지 업로드 */}
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">이미지 업로드</p>
          <form className="mt-5 space-y-4" onSubmit={handleUpload}>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-[var(--ink)]">이미지 유형</span>
              <select
                className={INPUT_CLASS}
                onChange={(e) => setImageType(e.target.value)}
                value={imageType}
              >
                {IMAGE_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-[28px] border border-dashed border-[var(--line)] bg-white/75 px-6 py-6 text-center transition hover:border-[var(--brand)]">
              <span className="text-sm font-semibold text-[var(--ink)]">클릭하여 이미지 선택 (다중 선택 가능)</span>
              <span className="mt-2 text-xs text-[var(--muted)]">PNG, JPG, WEBP / 파일당 10MB / 최대 10장</span>
              <input
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                multiple
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                type="file"
              />
              {files.length > 0 ? (
                <span className="mt-3 rounded-full bg-[var(--brand-soft)] px-4 py-1.5 text-xs text-[var(--brand)]">
                  {files.length}개 파일 선택됨
                </span>
              ) : null}
            </label>

            <button
              className="w-full rounded-2xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={files.length === 0 || uploadMutation.isPending}
              type="submit"
            >
              {uploadMutation.isPending ? '업로드 중...' : '이미지 업로드'}
            </button>
          </form>
        </article>

        {/* 에셋(GLB) 상태 */}
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">3D 에셋 상태</p>
          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-3">
              <div
                className={`h-3 w-3 rounded-full ${
                  modelUrl !== null ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              />
              <span className="text-sm font-medium text-[var(--ink)]">
                {modelUrl !== null ? 'GLB 에셋 연결됨' : 'GLB 에셋 없음'}
              </span>
            </div>
            {modelUrl !== null ? (
              <p className="truncate rounded-xl bg-white/70 px-3 py-2 text-xs text-[var(--muted)]">
                {modelUrl}
              </p>
            ) : null}
            <div className="flex items-center gap-3">
              <span className="text-xs text-[var(--muted)]">파이프라인:</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                assetStatus === 'ready'
                  ? 'bg-emerald-100 text-emerald-700'
                  : assetStatus.includes('failed')
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-700'
              }`}>
                {assetStatus}
              </span>
            </div>
          </div>
        </article>
      </div>

      {/* 등록된 이미지 목록 */}
      <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
        <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">
          등록된 이미지 ({images.length}장)
        </p>

        {notice !== null ? (
          <div
            className={`mt-3 rounded-2xl border px-4 py-3 text-sm ${
              notice.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
            }`}
          >
            {notice.message}
            <button className="ml-3 text-xs underline" onClick={() => setNotice(null)} type="button">
              닫기
            </button>
          </div>
        ) : null}

        <div className="mt-5 space-y-3">
          {sortedImages.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--muted)]">등록된 이미지가 없습니다.</p>
          ) : null}

          {sortedImages.map((img, index) => (
            <div key={img.id} className="rounded-[24px] border border-[var(--line)] bg-white/72 p-3">
              <div className="flex gap-4">
                {/* 썸네일 */}
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[var(--line)] bg-slate-50">
                  <img
                    alt={`${img.imageType} 이미지`}
                    className="h-full w-full object-cover"
                    src={img.imageUrl}
                  />
                </div>

                {/* 정보 */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                      {imageTypeLabel(img.imageType)}
                    </span>
                    {img.isPrimary ? (
                      <span className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--brand)]">
                        대표
                      </span>
                    ) : null}
                    <span className="text-xs text-[var(--muted)]">순서: {img.sortOrder}</span>
                  </div>

                  {/* 액션 버튼 */}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!img.isPrimary ? (
                      <button
                        className="rounded-lg border border-[var(--line)] px-2 py-1 text-xs transition hover:border-[var(--brand)] disabled:opacity-60"
                        disabled={isMutating}
                        onClick={() => setPrimaryMutation.mutate(img.id)}
                        type="button"
                      >
                        대표 지정
                      </button>
                    ) : null}

                    {/* 순서 올리기/내리기 */}
                    {index > 0 ? (
                      <button
                        className="rounded-lg border border-[var(--line)] px-2 py-1 text-xs transition hover:border-[var(--brand)] disabled:opacity-60"
                        disabled={isMutating}
                        onClick={() =>
                          updateSortMutation.mutate({
                            imageId: img.id,
                            sortOrder: Math.max(0, img.sortOrder - 1),
                          })
                        }
                        type="button"
                      >
                        위로
                      </button>
                    ) : null}

                    {index < sortedImages.length - 1 ? (
                      <button
                        className="rounded-lg border border-[var(--line)] px-2 py-1 text-xs transition hover:border-[var(--brand)] disabled:opacity-60"
                        disabled={isMutating}
                        onClick={() =>
                          updateSortMutation.mutate({
                            imageId: img.id,
                            sortOrder: img.sortOrder + 1,
                          })
                        }
                        type="button"
                      >
                        아래로
                      </button>
                    ) : null}

                    <button
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                      disabled={isMutating}
                      onClick={() => deleteMutation.mutate(img.id)}
                      type="button"
                    >
                      삭제
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </article>
    </section>
  )
}
