import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'

import * as garmentsApi from '../api/garments'
import { DataTable } from '../components/DataTable'
import { StatusBadge } from '../components/StatusBadge'
import { formatDateTime } from '../lib/format'
import { GARMENT_CATEGORIES, GARMENT_OCCLUSION_HINT_OPTIONS } from '../types/garment'

const PAGE_SIZE = 8

export function GarmentListPage() {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [page, setPage] = useState(1)
  const garmentsQuery = useQuery({
    queryKey: ['garments'],
    queryFn: garmentsApi.list,
  })

  const filteredItems = useMemo(() => {
    const items = garmentsQuery.data?.items ?? []
    return items.filter((item) => {
      const matchesSearch = item.name.toLowerCase().includes(search.toLowerCase())
      const matchesCategory = category === 'all' || item.category === category
      return matchesSearch && matchesCategory
    })
  }, [category, garmentsQuery.data?.items, search])

  const pagedItems = filteredItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE))

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 rounded-[28px] border border-[var(--line)] bg-[var(--surface-strong)] p-5 shadow-[0_16px_40px_rgba(24,49,65,0.08)] xl:flex-row xl:items-center xl:justify-between">
        <div className="grid flex-1 gap-4 md:grid-cols-[1fr_180px]">
          <input
            className="rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder="의류명을 검색하세요"
            value={search}
          />
          <select
            className="rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
            onChange={(event) => {
              setCategory(event.target.value)
              setPage(1)
            }}
            value={category}
          >
            <option value="all">전체 카테고리</option>
            {GARMENT_CATEGORIES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <Link className="rounded-2xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b]" to="/garments/new">
          의류 등록
        </Link>
      </section>

      <DataTable
        columns={[
          {
            key: 'name',
            header: '이름',
            render: (item) => (
              <Link className="font-semibold text-[var(--brand)]" to={`/garments/${item.id}`}>
                {item.name}
              </Link>
            ),
          },
          { key: 'category', header: '카테고리', render: (item) => item.categoryLabel },
          { key: 'occlusion', header: '전경 힌트', render: (item) => item.occlusionHintLabel },
          { key: 'stage', header: '상태', render: (item) => <StatusBadge stage={item.stage} /> },
          { key: 'variants', header: '변형 수', render: (item) => `${item.variantCount}개` },
          { key: 'created', header: '생성일', render: (item) => formatDateTime(item.createdAt) },
        ]}
        data={pagedItems.map((item) => ({
          ...item,
          categoryLabel: GARMENT_CATEGORIES.find((option) => option.value === item.category)?.label ?? '미분류',
          occlusionHintLabel:
            GARMENT_OCCLUSION_HINT_OPTIONS.find((option) => option.value === (item.occlusionHint ?? 'auto'))
              ?.label ?? '자동 판단',
        }))}
        emptyDescription="조건에 맞는 의류가 없습니다. 다른 검색어를 입력하거나 새 의류를 등록해 보세요."
        emptyTitle="표시할 의류가 없습니다"
        getRowKey={(item) => item.id}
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
    </div>
  )
}
