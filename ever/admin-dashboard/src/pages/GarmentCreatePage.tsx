import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import * as brandsApi from '../api/brands'
import * as garmentsApi from '../api/garments'
import { StatusBadge } from '../components/StatusBadge'
import { toErrorMessage } from '../lib/errors'
import { getStageMeta, isTerminalStage } from '../lib/garmentStage'
import { useAuthStore } from '../stores/authStore'
import {
  GARMENT_CATEGORIES,
  GARMENT_OCCLUSION_HINT_OPTIONS,
  type GarmentCategory,
  type GarmentOcclusionHint,
} from '../types/garment'

/** 공통 입력 필드 스타일 */
const INPUT_CLASS =
  'w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]'

/** 공통 라벨 스타일 */
const LABEL_CLASS = 'mb-2 block text-sm font-medium text-[var(--ink)]'

export function GarmentCreatePage(): React.ReactElement {
  const queryClient = useQueryClient()
  const currentUser = useAuthStore((state) => state.user)

  // ── 폼 상태 ──
  const [brandId, setBrandId] = useState(currentUser?.brand_id ?? '')
  const [name, setName] = useState('')
  const [category, setCategory] = useState<Exclude<GarmentCategory, 'uncategorized'>>('top')
  const [occlusionHint, setOcclusionHint] = useState<GarmentOcclusionHint>('auto')
  const [description, setDescription] = useState('')
  const [material, setMaterial] = useState('')
  const [price, setPrice] = useState('')
  const [externalUrl, setExternalUrl] = useState('')
  const [image, setImage] = useState<File | null>(null)

  // ── 생성 결과 상태 ──
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ type: 'info' | 'error'; message: string } | null>(null)

  // ── 브랜드 목록 조회 ──
  const brandsQuery = useQuery({
    queryKey: ['brands', 'garment-create'],
    queryFn: () => brandsApi.list({ per_page: 200 }),
  })

  // vendor 사용자의 브랜드 자동 설정
  useEffect(() => {
    if (currentUser?.brand_id !== null && currentUser?.brand_id !== undefined) {
      setBrandId(currentUser.brand_id)
    }
  }, [currentUser?.brand_id])

  // ── 생성 뮤테이션 ──
  const createMutation = useMutation({
    mutationFn: garmentsApi.create,
    onSuccess: async (response) => {
      setCreatedId(response.id)
      setNotice({
        type: 'info',
        message: '의류 등록이 접수되었습니다. 파이프라인 상태를 계속 추적합니다.',
      })
      await queryClient.invalidateQueries({ queryKey: ['garments'] })
    },
    onError: (error) => {
      setNotice({ type: 'error', message: toErrorMessage(error, '의류 등록에 실패했습니다.') })
    },
  })

  // ── 파이프라인 상태 폴링 ──
  const statusQuery = useQuery({
    queryKey: ['garment-status', createdId],
    queryFn: () => garmentsApi.getPipelineStatus(createdId ?? ''),
    enabled: createdId !== null,
    refetchInterval: (query) => {
      const stage = query.state.data?.stage
      return stage !== undefined && isTerminalStage(stage) ? false : 3_000
    },
  })

  // ── 이미지 미리보기 URL 관리 ──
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

  // ── 폼 제출 ──
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()

    if (brandId === '') {
      setNotice({ type: 'error', message: '의류를 등록할 브랜드를 선택해야 합니다.' })
      return
    }

    await createMutation.mutateAsync({
      brandId,
      name,
      category,
      occlusionHint: occlusionHint === 'auto' ? null : occlusionHint,
      description,
      material,
      price,
      externalUrl,
      image,
    })
  }

  const isSubmitting = createMutation.isPending

  return (
    <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
      {/* ── 왼쪽: 입력 폼 ── */}
      <section className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">새 의류 등록</p>
          <h3 className="mt-2 text-2xl font-semibold text-[var(--ink)]">상품 정보 입력</h3>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
            기본 정보와 대표 이미지를 등록합니다.
            등록 후 상세 페이지에서 추가 이미지와 사이즈/변형을 관리할 수 있습니다.
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {/* ── 기본 정보 섹션 ── */}
          <fieldset className="space-y-5">
            <legend className="mb-3 text-sm font-semibold text-[var(--ink)]">기본 정보</legend>

            <div className="grid gap-5 md:grid-cols-2">
              {/* 브랜드 */}
              <label className="block">
                <span className={LABEL_CLASS}>
                  브랜드 <span className="text-red-500">*</span>
                </span>
                <select
                  className={INPUT_CLASS}
                  onChange={(e) => setBrandId(e.target.value)}
                  required
                  value={brandId}
                >
                  <option value="">브랜드를 선택하세요</option>
                  {(brandsQuery.data?.items ?? []).map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </select>
                {brandsQuery.isError ? (
                  <p className="mt-2 text-xs leading-5 text-red-600">
                    {toErrorMessage(brandsQuery.error, '브랜드 목록을 불러오지 못했습니다.')}
                  </p>
                ) : null}
              </label>

              {/* 이름 */}
              <label className="block">
                <span className={LABEL_CLASS}>
                  이름 <span className="text-red-500">*</span>
                </span>
                <input
                  className={INPUT_CLASS}
                  maxLength={200}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="예: 프리미엄 코튼 셔츠"
                  required
                  value={name}
                />
              </label>

              {/* 카테고리 */}
              <label className="block">
                <span className={LABEL_CLASS}>
                  카테고리 <span className="text-red-500">*</span>
                </span>
                <select
                  className={INPUT_CLASS}
                  onChange={(e) => setCategory(e.target.value as Exclude<GarmentCategory, 'uncategorized'>)}
                  value={category}
                >
                  {GARMENT_CATEGORIES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              {/* 소재 */}
              <label className="block">
                <span className={LABEL_CLASS}>소재</span>
                <input
                  className={INPUT_CLASS}
                  maxLength={100}
                  onChange={(e) => setMaterial(e.target.value)}
                  placeholder="예: 면 100%, 울 80% 폴리 20%"
                  value={material}
                />
              </label>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {/* 가격 */}
              <label className="block">
                <span className={LABEL_CLASS}>가격 (원)</span>
                <input
                  className={INPUT_CLASS}
                  inputMode="numeric"
                  onChange={(e) => {
                    // 숫자만 허용
                    const value = e.target.value.replace(/[^0-9]/g, '')
                    setPrice(value)
                  }}
                  placeholder="예: 59000"
                  value={price}
                />
              </label>

              {/* 외부 구매 링크 */}
              <label className="block">
                <span className={LABEL_CLASS}>외부 구매 링크</span>
                <input
                  className={INPUT_CLASS}
                  maxLength={500}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://shop.example.com/product/..."
                  type="url"
                  value={externalUrl}
                />
              </label>
            </div>
          </fieldset>

          {/* ── 상세 정보 섹션 ── */}
          <fieldset className="space-y-5">
            <legend className="mb-3 text-sm font-semibold text-[var(--ink)]">상세 정보</legend>

            {/* 전경 복원 힌트 */}
            <label className="block">
              <span className={LABEL_CLASS}>전경 복원 힌트</span>
              <select
                className={INPUT_CLASS}
                onChange={(e) => setOcclusionHint(e.target.value as GarmentOcclusionHint)}
                value={occlusionHint}
              >
                {GARMENT_OCCLUSION_HINT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
                {GARMENT_OCCLUSION_HINT_OPTIONS.find((o) => o.value === occlusionHint)?.description}
              </p>
            </label>

            {/* 설명 */}
            <label className="block">
              <span className={LABEL_CLASS}>설명</span>
              <textarea
                className={`min-h-28 ${INPUT_CLASS}`}
                maxLength={2000}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="원단 특징, 용도, 운영 메모를 입력하세요"
                value={description}
              />
            </label>
          </fieldset>

          {/* ── 대표 이미지 업로드 섹션 ── */}
          <fieldset>
            <legend className="mb-3 text-sm font-semibold text-[var(--ink)]">대표 이미지</legend>
            <label className="flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-[28px] border border-dashed border-[var(--line)] bg-white/75 px-6 py-8 text-center transition hover:border-[var(--brand)]">
              <span className="text-base font-semibold text-[var(--ink)]">
                이미지 드래그 앤 드롭 또는 클릭 업로드
              </span>
              <span className="mt-3 text-sm leading-6 text-[var(--muted)]">
                PNG, JPG, WEBP 형식 (최대 10MB)
              </span>
              <input
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => setImage(e.target.files?.[0] ?? null)}
                type="file"
              />
              {image !== null ? (
                <span className="mt-4 rounded-full bg-[var(--brand-soft)] px-4 py-2 text-sm text-[var(--brand)]">
                  {image.name}
                </span>
              ) : null}
            </label>
            <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
              추가 이미지(정면, 후면, 디테일 등)는 등록 후 상세 페이지에서 업로드할 수 있습니다.
            </p>
          </fieldset>

          {/* ── 알림 영역 ── */}
          {notice !== null ? (
            <div
              className={`rounded-2xl border px-4 py-3 text-sm ${
                notice.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-[var(--line)] bg-[#fff6ea] text-[var(--muted)]'
              }`}
            >
              {notice.message}
            </div>
          ) : null}

          {/* ── 제출 버튼 ── */}
          <button
            className="w-full rounded-2xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isSubmitting || brandId === ''}
            type="submit"
          >
            {isSubmitting ? '등록 요청 중...' : '의류 등록 시작'}
          </button>
        </form>
      </section>

      {/* ── 오른쪽: 미리보기 + 파이프라인 상태 ── */}
      <section className="space-y-6">
        {/* 이미지 미리보기 */}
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

        {/* 파이프라인 상태 */}
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">파이프라인 상태</p>
          {statusQuery.data !== undefined ? (
            <div className="mt-4 space-y-4 rounded-[24px] border border-[var(--line)] bg-white/70 p-5">
              <div className="flex items-center justify-between gap-4">
                <StatusBadge stage={statusQuery.data.stage} />
                <span className="text-lg font-semibold text-[var(--ink)]">
                  {statusQuery.data.progress}%
                </span>
              </div>
              <p className="text-sm text-[var(--muted)]">
                {getStageMeta(statusQuery.data.stage).description}
              </p>
              <div className="h-3 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-[var(--brand)] transition-all"
                  style={{ width: `${statusQuery.data.progress}%` }}
                />
              </div>
              <p className="text-sm text-[var(--muted)]">{statusQuery.data.message}</p>
              <Link
                className="inline-flex text-sm font-medium text-[var(--brand)]"
                to={`/garments/${createdId}`}
              >
                상세 페이지로 이동 (이미지 추가, 사이즈/변형 관리)
              </Link>
            </div>
          ) : (
            <p className="mt-4 text-sm text-[var(--muted)]">
              등록 후 상태 카드가 자동으로 활성화됩니다.
            </p>
          )}
        </article>

        {/* 다음 단계 안내 */}
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">등록 후 다음 단계</p>
          <ol className="mt-4 space-y-3 text-sm leading-6 text-[var(--muted)]">
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-xs font-semibold text-[var(--brand)]">
                1
              </span>
              <span>상세 페이지에서 다중 이미지(정면, 후면, 사이드, 디테일)를 업로드합니다.</span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-xs font-semibold text-[var(--brand)]">
                2
              </span>
              <span>사이즈별 실측 치수를 입력하고 변형(색상, 패턴)을 등록합니다.</span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-xs font-semibold text-[var(--brand)]">
                3
              </span>
              <span>3D 에셋(GLB)을 업로드하거나 파이프라인 완료를 확인합니다.</span>
            </li>
          </ol>
        </article>
      </section>
    </div>
  )
}
