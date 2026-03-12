import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import * as sessionsApi from '../api/sessions'
import { DataTable } from '../components/DataTable'
import { StatusBadge } from '../components/StatusBadge'
import { formatDuration } from '../lib/format'

export function SessionsPage() {
  const [search, setSearch] = useState('')
  const sessionsQuery = useQuery({
    queryKey: ['sessions'],
    queryFn: sessionsApi.list,
  })

  const filteredItems = useMemo(() => {
    const items = sessionsQuery.data?.items ?? []
    return items.filter((item) => item.garmentName.toLowerCase().includes(search.toLowerCase()))
  }, [search, sessionsQuery.data?.items])

  return (
    <div className="space-y-6">
      <section className="rounded-[28px] border border-[var(--line)] bg-[var(--surface-strong)] p-5 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
        <input
          className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="의류명으로 세션 검색"
          value={search}
        />
        {sessionsQuery.data?.source === 'fallback' ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            백엔드 세션 목록 API가 아직 구현되지 않아 운영 화면 검증용 예시 데이터를 보여주고 있습니다.
          </div>
        ) : null}
      </section>

      <DataTable
        columns={[
          { key: 'garment', header: '의류명', render: (item) => item.garmentName },
          { key: 'startedAt', header: '시작 시각', render: (item) => item.startedAtLabel },
          { key: 'duration', header: '지속 시간', render: (item) => formatDuration(item.durationSeconds) },
          { key: 'status', header: '세션 상태', render: (item) => item.status },
          { key: 'stage', header: '의류 상태', render: (item) => <StatusBadge stage={item.stage} /> },
        ]}
        data={filteredItems}
        emptyDescription="세션 로그가 아직 없습니다. 시착 앱과 세션 API가 연결되면 이 테이블에 실데이터가 쌓입니다."
        emptyTitle="표시할 세션이 없습니다"
        getRowKey={(item) => item.id}
      />
    </div>
  )
}
