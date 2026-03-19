import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import * as brandsApi from '../api/brands'
import { DataTable } from '../components/DataTable'
import { toErrorMessage } from '../lib/errors'
import { formatDateTime } from '../lib/format'
import type { Brand, BrandCreatePayload, BrandUpdatePayload } from '../types/brand'

const PAGE_SIZE = 8

// 활성 상태 배지를 렌더링한다
function ActiveBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
        isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-emerald-500' : 'bg-red-400'}`} />
      {isActive ? '활성' : '비활성'}
    </span>
  )
}

// 브랜드 생성/수정 모달 컴포넌트
function BrandFormModal({
  editingBrand,
  onClose,
  onSubmit,
  submitError,
  isSubmitting,
}: {
  editingBrand: Brand | null
  onClose: () => void
  onSubmit: (data: BrandCreatePayload | (BrandUpdatePayload & { _brandId: string })) => void
  submitError: string | null
  isSubmitting: boolean
}) {
  const isEditing = editingBrand !== null
  const [name, setName] = useState(editingBrand?.name ?? '')
  const [logoUrl, setLogoUrl] = useState(editingBrand?.logo_url ?? '')
  const [websiteUrl, setWebsiteUrl] = useState(editingBrand?.website_url ?? '')
  const [contactEmail, setContactEmail] = useState(editingBrand?.contact_email ?? '')
  const [isActive, setIsActive] = useState(editingBrand?.is_active ?? true)

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    if (isEditing && editingBrand) {
      const payload: BrandUpdatePayload & { _brandId: string } = { _brandId: editingBrand.id }
      if (name !== editingBrand.name) payload.name = name
      if (logoUrl !== (editingBrand.logo_url ?? '')) payload.logo_url = logoUrl || null
      if (websiteUrl !== (editingBrand.website_url ?? '')) payload.website_url = websiteUrl || null
      if (contactEmail !== (editingBrand.contact_email ?? '')) payload.contact_email = contactEmail || null
      if (isActive !== editingBrand.is_active) payload.is_active = isActive
      onSubmit(payload)
    } else {
      onSubmit({
        name,
        logo_url: logoUrl || null,
        website_url: websiteUrl || null,
        contact_email: contactEmail || null,
      })
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-[28px] border border-[var(--line)] bg-[var(--surface)] p-8 shadow-2xl">
        <h3 className="text-xl font-semibold text-[var(--ink)]">{isEditing ? '브랜드 수정' : '브랜드 생성'}</h3>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <div>
            <label className="mb-1 block text-sm font-medium text-[var(--ink)]" htmlFor="brand-name">
              브랜드명
            </label>
            <input
              className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
              id="brand-name"
              onChange={(event) => setName(event.target.value)}
              placeholder="브랜드명을 입력하세요"
              required
              value={name}
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-[var(--ink)]" htmlFor="brand-logo">
              로고 URL
            </label>
            <input
              className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
              id="brand-logo"
              onChange={(event) => setLogoUrl(event.target.value)}
              placeholder="https://example.com/logo.png"
              type="url"
              value={logoUrl}
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-[var(--ink)]" htmlFor="brand-website">
              웹사이트 URL
            </label>
            <input
              className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
              id="brand-website"
              onChange={(event) => setWebsiteUrl(event.target.value)}
              placeholder="https://example.com"
              type="url"
              value={websiteUrl}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-[var(--ink)]" htmlFor="brand-email">
                담당자 이메일
              </label>
              <input
                className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                id="brand-email"
                onChange={(event) => setContactEmail(event.target.value)}
                placeholder="contact@example.com"
                type="email"
                value={contactEmail}
              />
            </div>

            {isEditing && (
              <div>
                <label className="mb-1 block text-sm font-medium text-[var(--ink)]" htmlFor="brand-active">
                  상태
                </label>
                <select
                  className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                  id="brand-active"
                  onChange={(event) => setIsActive(event.target.value === 'true')}
                  value={String(isActive)}
                >
                  <option value="true">활성</option>
                  <option value="false">비활성</option>
                </select>
              </div>
            )}
          </div>

          {submitError !== null && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{submitError}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <button
              className="rounded-2xl border border-[var(--line)] px-5 py-3 text-sm font-medium text-[var(--muted)] transition hover:bg-gray-50"
              disabled={isSubmitting}
              onClick={onClose}
              type="button"
            >
              취소
            </button>
            <button
              className="rounded-2xl bg-[var(--brand)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b] disabled:opacity-50"
              disabled={isSubmitting}
              type="submit"
            >
              {isSubmitting ? '처리 중...' : isEditing ? '수정' : '생성'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function BrandListPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [showModal, setShowModal] = useState(false)
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const brandsQuery = useQuery({
    queryKey: ['brands'],
    queryFn: () => brandsApi.list({ per_page: 200 }),
  })

  const createMutation = useMutation({
    mutationFn: (payload: BrandCreatePayload) => brandsApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['brands'] })
      setShowModal(false)
      setSubmitError(null)
    },
    onError: (error: unknown) => setSubmitError(toErrorMessage(error)),
  })

  const updateMutation = useMutation({
    mutationFn: ({ brandId, payload }: { brandId: string; payload: BrandUpdatePayload }) => brandsApi.update(brandId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['brands'] })
      setShowModal(false)
      setEditingBrand(null)
      setSubmitError(null)
    },
    onError: (error: unknown) => setSubmitError(toErrorMessage(error)),
  })

  const deleteMutation = useMutation({
    mutationFn: (brandId: string) => brandsApi.remove(brandId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['brands'] }),
  })

  const filteredItems = useMemo(() => {
    const items = brandsQuery.data?.items ?? []
    return items.filter((item) => item.name.toLowerCase().includes(search.toLowerCase()))
  }, [brandsQuery.data?.items, search])

  const pagedItems = filteredItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE))

  function handleOpenCreate() {
    setEditingBrand(null)
    setSubmitError(null)
    setShowModal(true)
  }

  function handleOpenEdit(brand: Brand) {
    setEditingBrand(brand)
    setSubmitError(null)
    setShowModal(true)
  }

  function handleDelete(brand: Brand) {
    if (window.confirm(`"${brand.name}" 브랜드를 비활성화하시겠습니까?`)) {
      deleteMutation.mutate(brand.id)
    }
  }

  function handleSubmit(data: BrandCreatePayload | (BrandUpdatePayload & { _brandId: string })) {
    if ('_brandId' in data) {
      const { _brandId, ...payload } = data
      updateMutation.mutate({ brandId: _brandId, payload })
    } else {
      createMutation.mutate(data)
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 rounded-[28px] border border-[var(--line)] bg-[var(--surface-strong)] p-5 shadow-[0_16px_40px_rgba(24,49,65,0.08)] xl:flex-row xl:items-center xl:justify-between">
        <div className="flex-1">
          <input
            className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)] md:max-w-md"
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder="브랜드명을 검색하세요"
            value={search}
          />
        </div>

        <button
          className="rounded-2xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b]"
          onClick={handleOpenCreate}
          type="button"
        >
          브랜드 생성
        </button>
      </section>

      <DataTable
        columns={[
          { key: 'name', header: '브랜드명', render: (item: Brand) => <span className="font-semibold">{item.name}</span> },
          {
            key: 'contactEmail',
            header: '담당자 이메일',
            render: (item: Brand) => item.contact_email ?? '-',
          },
          {
            key: 'website',
            header: '웹사이트',
            render: (item: Brand) =>
              item.website_url ? (
                <a
                  className="text-[var(--brand)] underline"
                  href={item.website_url}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {item.website_url}
                </a>
              ) : (
                '-'
              ),
          },
          { key: 'active', header: '상태', render: (item: Brand) => <ActiveBadge isActive={item.is_active} /> },
          { key: 'created', header: '생성일', render: (item: Brand) => formatDateTime(item.created_at) },
          {
            key: 'actions',
            header: '',
            render: (item: Brand) => (
              <div className="flex gap-2">
                <button
                  className="rounded-xl border border-[var(--line)] px-3 py-1.5 text-xs text-[var(--muted)] transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
                  onClick={() => handleOpenEdit(item)}
                  type="button"
                >
                  수정
                </button>
                {item.is_active && (
                  <button
                    className="rounded-xl border border-red-200 px-3 py-1.5 text-xs text-red-400 transition hover:border-red-400 hover:text-red-600"
                    onClick={() => handleDelete(item)}
                    type="button"
                  >
                    비활성화
                  </button>
                )}
              </div>
            ),
          },
        ]}
        data={pagedItems}
        emptyDescription="등록된 브랜드가 없습니다. 새 브랜드를 생성해 보세요."
        emptyTitle="표시할 브랜드가 없습니다"
        getRowKey={(item: Brand) => item.id}
      />

      <section className="flex items-center justify-between rounded-[24px] border border-[var(--line)] bg-[var(--surface-strong)] px-5 py-4 text-sm text-[var(--muted)]">
        <p>
          총 <strong className="text-[var(--ink)]">{filteredItems.length}</strong>개 중 {pagedItems.length}개를 보고 있습니다.
        </p>
        <div className="flex items-center gap-2">
          <button
            className="rounded-xl border border-[var(--line)] px-3 py-2 disabled:opacity-40"
            disabled={page === 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            type="button"
          >
            이전
          </button>
          <span className="min-w-20 text-center">
            {page} / {totalPages}
          </span>
          <button
            className="rounded-xl border border-[var(--line)] px-3 py-2 disabled:opacity-40"
            disabled={page >= totalPages}
            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            type="button"
          >
            다음
          </button>
        </div>
      </section>

      {showModal && (
        <BrandFormModal
          editingBrand={editingBrand}
          isSubmitting={createMutation.isPending || updateMutation.isPending}
          onClose={() => {
            setShowModal(false)
            setEditingBrand(null)
            setSubmitError(null)
          }}
          onSubmit={handleSubmit}
          submitError={submitError}
        />
      )}
    </div>
  )
}
