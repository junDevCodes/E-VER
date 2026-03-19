import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'

import * as garmentsApi from '../api/garments'
import * as sessionsApi from '../api/sessions'
import { StatusBadge } from '../components/StatusBadge'
import { buildDashboardStats } from '../lib/dashboard'

export function DashboardPage() {
  const garmentsQuery = useQuery({
    queryKey: ['garments'],
    queryFn: garmentsApi.list,
  })
  const sessionsQuery = useQuery({
    queryKey: ['sessions'],
    queryFn: sessionsApi.list,
  })

  const stats = useMemo(() => {
    return buildDashboardStats(garmentsQuery.data?.items ?? [], sessionsQuery.data?.items ?? [])
  }, [garmentsQuery.data?.items, sessionsQuery.data?.items])

  return (
    <div className="space-y-8">
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          ['총 의류 수', `${stats.totalGarments}개`, '현재 운영 대상 카탈로그'],
          ['오늘 시착 수', `${stats.todaySessions}건`, '오늘 시작된 세션 기준'],
          ['서비스 준비', `${stats.readyGarments}개`, 'ready + fallback 포함'],
          ['처리 중 자산', `${stats.inProgressGarments}개`, '업로드부터 리깅 진행 단계'],
        ].map(([label, value, description]) => (
          <article
            key={label}
            className="rounded-[28px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_18px_44px_rgba(24,49,65,0.08)]"
          >
            <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">{label}</p>
            <p className="mt-4 text-4xl font-semibold text-[var(--ink)]">{value}</p>
            <p className="mt-3 text-sm text-[var(--muted)]">{description}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_18px_44px_rgba(24,49,65,0.08)]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">파이프라인 현황</p>
              <h3 className="mt-2 text-2xl font-semibold text-[var(--ink)]">상태별 의류 분포</h3>
            </div>
            <Link className="text-sm font-medium text-[var(--brand)]" to="/garments">
              의류 관리로 이동
            </Link>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Object.entries(stats.stageCounts).map(([stage, count]) => (
              <div key={stage} className="rounded-2xl border border-[var(--line)] bg-white/70 px-4 py-4">
                <div className="flex items-center justify-between gap-4">
                  <StatusBadge stage={stage as keyof typeof stats.stageCounts} />
                  <span className="text-lg font-semibold text-[var(--ink)]">{count}</span>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-[30px] border border-[var(--line)] bg-[linear-gradient(180deg,rgba(255,247,236,0.9),rgba(247,242,234,0.94))] p-6 shadow-[0_18px_44px_rgba(24,49,65,0.08)]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">최근 등록 의류</p>
              <h3 className="mt-2 text-2xl font-semibold text-[var(--ink)]">작업 우선순위 후보</h3>
            </div>
            <Link className="text-sm font-medium text-[var(--brand)]" to="/garments/new">
              새 의류 등록
            </Link>
          </div>

          <div className="mt-6 space-y-3">
            {stats.recentGarments.map((garment) => (
              <Link
                key={garment.id}
                className="block rounded-2xl border border-[var(--line)] bg-white/72 p-4 transition hover:-translate-y-0.5 hover:shadow-[0_18px_32px_rgba(21,49,66,0.08)]"
                to={`/garments/${garment.id}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-base font-semibold text-[var(--ink)]">{garment.name}</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">{garment.description || '설명이 아직 등록되지 않았습니다.'}</p>
                  </div>
                  <StatusBadge stage={garment.stage} />
                </div>
              </Link>
            ))}
          </div>

          {sessionsQuery.data?.source === 'fallback' ? (
            <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              세션 API가 아직 없어 예시 로그를 기반으로 운영 화면을 구성했습니다.
            </div>
          ) : null}
        </article>
      </section>
    </div>
  )
}
